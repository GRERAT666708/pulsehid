use hidapi::{HidApi, HidDevice};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::ffi::CString;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize)]
pub struct HidDeviceInfoDto {
    pub path: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub product_string: String,
    pub manufacturer_string: String,
    pub usage_page: u16,
    pub usage: u16,
    pub interface_number: i32,
}

#[derive(Debug, Clone, Serialize)]
pub struct TravelSampleDto {
    pub entry: [u8; 3],
    pub raw_travel: u16,
    pub detail_byte: u8,
    pub direction: u8,
    pub state: u8,
}

#[derive(Debug, Clone, Serialize)]
pub struct InputReportEventDto {
    pub path: String,
    pub report_id: u8,
    pub data: Vec<u8>,
}

/// Exclusive state owned solely by the permanent `"pulsehid-hid-worker"` OS thread.
///
/// Why a single permanent worker thread?
/// On macOS, `libhidapi` binds its process-global `IOHIDManagerRef` to the `CFRunLoopRef`
/// of whichever thread first initializes `HidApi`:
/// - Running `HidApi` on the macOS main thread causes re-entrant `CFRunLoop` IPC deadlocks.
/// - Running `HidApi` on ephemeral Tokio `spawn_blocking` threads causes a dangling
///   `CFRunLoopRef` (`__CFCheckCFInfoPACSignature` SIGTRAP) once the original pool thread exits.
/// Pinning ALL `HidApi` and `HidDevice` operations to one permanent dedicated thread
/// eliminates both classes of macOS IOKit bugs permanently.
pub struct HidWorkerContext {
    api: Option<HidApi>,
    devices: HashMap<String, HidDevice>,
    cmd_reply_queue: VecDeque<Vec<u8>>,
    travel_stream: Option<(AppHandle, String, u8)>,
    input_streams: HashMap<String, (AppHandle, bool, u8)>,
}

impl HidWorkerContext {
    fn new() -> Self {
        Self {
            api: None,
            devices: HashMap::new(),
            cmd_reply_queue: VecDeque::new(),
            travel_stream: None,
            input_streams: HashMap::new(),
        }
    }

    fn ensure_api(&mut self) -> Result<&mut HidApi, String> {
        if self.api.is_none() {
            let api = HidApi::new().map_err(|e| format!("Failed to initialize HidApi: {e}"))?;
            self.api = Some(api);
        }
        Ok(self.api.as_mut().expect("HidApi initialized"))
    }

    pub fn list_devices(&mut self) -> Result<Vec<HidDeviceInfoDto>, String> {
        let api = self.ensure_api()?;
        api.refresh_devices()
            .map_err(|e| format!("Failed to refresh HID devices: {e}"))?;
        let mut list = Vec::new();
        for dev in api.device_list() {
            list.push(HidDeviceInfoDto {
                path: dev.path().to_string_lossy().into_owned(),
                vendor_id: dev.vendor_id(),
                product_id: dev.product_id(),
                product_string: dev.product_string().unwrap_or_default().to_string(),
                manufacturer_string: dev.manufacturer_string().unwrap_or_default().to_string(),
                usage_page: dev.usage_page(),
                usage: dev.usage(),
                interface_number: dev.interface_number(),
            });
        }
        Ok(list)
    }

    pub fn with_device<F, R>(&mut self, path: &str, f: F) -> Result<R, String>
    where
        F: FnOnce(&HidDevice) -> Result<R, String>,
    {
        if !self.devices.contains_key(path) {
            let api = self.ensure_api()?;
            let cpath = CString::new(path).map_err(|e| format!("Invalid HID path: {e}"))?;
            let device = api
                .open_path(cpath.as_c_str())
                .map_err(|e| format!("Failed to open HID device ({path}): {e}"))?;
            self.devices.insert(path.to_string(), device);
        }
        let dev = self
            .devices
            .get(path)
            .ok_or_else(|| format!("HID device missing after open: {path}"))?;
        let res = f(dev);
        // Drop stale handle if device errored out (e.g. unplugged) so next call re-opens cleanly
        if res.is_err() {
            self.devices.remove(path);
        }
        res
    }

    pub fn close_device(&mut self, path: &str) {
        self.input_streams.remove(path);
        if self
            .travel_stream
            .as_ref()
            .map(|(_, p, _)| p == path)
            .unwrap_or(false)
        {
            self.travel_stream = None;
            self.cmd_reply_queue.clear();
        }
        self.devices.remove(path);
    }

    fn push_cmd_reply(&mut self, packet: Vec<u8>) {
        if self.cmd_reply_queue.len() >= 32 {
            self.cmd_reply_queue.pop_front();
        }
        self.cmd_reply_queue.push_back(packet);
    }

    fn pop_cmd_reply(&mut self) -> Option<Vec<u8>> {
        self.cmd_reply_queue.pop_front()
    }

    fn has_active_streams(&self) -> bool {
        self.travel_stream.is_some() || !self.input_streams.is_empty()
    }

    fn poll_streams_once(&mut self) {
        // 1. Poll 0xA0 Hall-Effect live key-travel stream if active
        if let Some((app, path, mut errs)) = self.travel_stream.take() {
            let mut batch: Vec<TravelSampleDto> = Vec::new();
            let mut queued_replies: Vec<Vec<u8>> = Vec::new();
            let res = self.with_device(&path, |device| {
                let mut buf = [0u8; 65];
                for i in 0..32 {
                    let timeout = if i == 0 { 6 } else { 0 };
                    let n = device
                        .read_timeout(&mut buf, timeout)
                        .map_err(|e| format!("travel read failed: {e}"))?;
                    if n == 0 {
                        break;
                    }
                    if let Some(sample) = parse_live_travel_packet(&buf[..n]) {
                        batch.push(sample);
                    } else {
                        let normalized = if n == 65 && buf[0] == 0 {
                            buf[1..n].to_vec()
                        } else {
                            buf[..n].to_vec()
                        };
                        if normalized.first().copied() == Some(0xaa) {
                            queued_replies.push(normalized);
                        }
                    }
                }
                Ok(())
            });
            for pkt in queued_replies {
                self.push_cmd_reply(pkt);
            }
            match res {
                Ok(()) => {
                    errs = 0;
                    if !batch.is_empty() {
                        let _ = app.emit("kb-travel-batch", &batch);
                    }
                    self.travel_stream = Some((app, path, errs));
                }
                Err(_) => {
                    errs = errs.saturating_add(1);
                    if errs < 5 {
                        self.travel_stream = Some((app, path, errs));
                    }
                }
            }
        }

        // 2. Poll any active generic WebHID-bridged input streams
        if !self.input_streams.is_empty() {
            let keys: Vec<String> = self.input_streams.keys().cloned().collect();
            for path in keys {
                let Some((app, has_numbered, mut errs)) = self.input_streams.remove(&path) else {
                    continue;
                };
                let res = self.with_device(&path, |device| {
                    let mut out = Vec::new();
                    let mut buf = [0u8; 256];
                    for i in 0..8 {
                        let timeout = if i == 0 { 6 } else { 0 };
                        let n = device
                            .read_timeout(&mut buf, timeout)
                            .map_err(|e| format!("input stream read failed: {e}"))?;
                        if n == 0 {
                            break;
                        }
                        let (report_id, data) =
                            normalize_input_report_frame(&buf[..n], has_numbered);
                        out.push(InputReportEventDto {
                            path: path.clone(),
                            report_id,
                            data,
                        });
                    }
                    Ok(out)
                });
                match res {
                    Ok(packets) => {
                        errs = 0;
                        for pkt in packets {
                            let _ = app.emit("hid-input-report", &pkt);
                        }
                        self.input_streams.insert(path, (app, has_numbered, errs));
                    }
                    Err(_) => {
                        errs = errs.saturating_add(1);
                        if errs < 8 {
                            self.input_streams.insert(path, (app, has_numbered, errs));
                        }
                    }
                }
            }
        }
    }
}

type HidJob = Box<dyn FnOnce(&mut HidWorkerContext) + Send + 'static>;

pub struct HidBridgeState {
    tx: mpsc::Sender<HidJob>,
}

impl Default for HidBridgeState {
    fn default() -> Self {
        let (tx, rx) = mpsc::channel::<HidJob>();
        thread::Builder::new()
            .name("pulsehid-hid-worker".to_string())
            .spawn(move || {
                let mut ctx = HidWorkerContext::new();
                loop {
                    let job = if ctx.has_active_streams() {
                        match rx.recv_timeout(Duration::from_millis(6)) {
                            Ok(j) => Some(j),
                            Err(mpsc::RecvTimeoutError::Timeout) => None,
                            Err(mpsc::RecvTimeoutError::Disconnected) => break,
                        }
                    } else {
                        match rx.recv() {
                            Ok(j) => Some(j),
                            Err(_) => break,
                        }
                    };

                    if let Some(j) = job {
                        j(&mut ctx);
                        // Drain any additional queued commands immediately before polling streams
                        while let Ok(next) = rx.try_recv() {
                            next(&mut ctx);
                        }
                    }

                    if ctx.has_active_streams() {
                        ctx.poll_streams_once();
                    }
                }
            })
            .expect("failed to spawn pulsehid-hid-worker thread");
        Self { tx }
    }
}

impl HidBridgeState {
    /// Executes a closure synchronously on the dedicated permanent HID worker thread.
    pub fn run_sync<F, R>(&self, f: F) -> Result<R, String>
    where
        F: FnOnce(&mut HidWorkerContext) -> Result<R, String> + Send + 'static,
        R: Send + 'static,
    {
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        self.tx
            .send(Box::new(move |ctx| {
                let res = f(ctx);
                let _ = reply_tx.send(res);
            }))
            .map_err(|_| "HID worker thread is not available".to_string())?;
        reply_rx
            .recv()
            .map_err(|_| "HID worker thread dropped reply".to_string())?
    }

    /// Executes a closure asynchronously on the dedicated permanent HID worker thread
    /// without blocking either the macOS main thread or Tokio async workers.
    pub async fn run_async<F, R>(app: AppHandle, f: F) -> Result<R, String>
    where
        F: FnOnce(&mut HidWorkerContext) -> Result<R, String> + Send + 'static,
        R: Send + 'static,
    {
        tauri::async_runtime::spawn_blocking(move || {
            let state = app.state::<HidBridgeState>();
            state.run_sync(f)
        })
        .await
        .map_err(|e| format!("HID worker task join error: {e}"))?
    }

    /// Non-blocking signal to stop live key-travel stream (safe to call from main thread).
    pub fn stop_travel_stream(&self) {
        let _ = self.tx.send(Box::new(|ctx| {
            ctx.travel_stream = None;
            ctx.cmd_reply_queue.clear();
        }));
    }

    /// Non-blocking signal to stop all generic input streams (safe to call from main thread).
    pub fn stop_all_input_streams(&self) {
        let _ = self.tx.send(Box::new(|ctx| {
            ctx.input_streams.clear();
        }));
    }
}

pub fn build_wire_report(report_id: u8, payload: &[u8]) -> Vec<u8> {
    let mut buf = Vec::with_capacity(payload.len() + 1);
    buf.push(report_id);
    buf.extend_from_slice(payload);
    buf
}

pub fn strip_report_id(raw: &[u8], expected_report_id: u8) -> Vec<u8> {
    if raw.first().copied() == Some(expected_report_id) {
        raw[1..].to_vec()
    } else {
        raw.to_vec()
    }
}

pub fn normalize_input_report_frame(raw: &[u8], has_numbered_reports: bool) -> (u8, Vec<u8>) {
    if raw.is_empty() {
        return (0, Vec::new());
    }
    if has_numbered_reports {
        (raw[0], raw[1..].to_vec())
    } else if raw.len() == 65 && raw[0] == 0x00 {
        (0, raw[1..].to_vec())
    } else {
        (0, raw.to_vec())
    }
}

pub fn parse_live_travel_packet(raw: &[u8]) -> Option<TravelSampleDto> {
    let slice = if raw.len() == 65 && raw[0] == 0x00 {
        &raw[1..]
    } else {
        raw
    };
    if slice.len() < 11 || slice[0] != 0xa0 {
        return None;
    }
    // Verified on physical Ace 68 Air-III (0x41E4:0x2132):
    // bytes[6..7] is big-endian u16 in 0.10mm units (0..40 => 0.0..4.0mm).
    let raw_travel = u16::from_be_bytes([slice[6], slice[7]]);
    if raw_travel > 42 {
        return None;
    }
    Some(TravelSampleDto {
        entry: [slice[1], slice[2], slice[3]],
        raw_travel,
        detail_byte: slice[8],
        direction: slice[9],
        state: slice[10],
    })
}

#[tauri::command]
pub async fn hid_list_devices(app: AppHandle) -> Result<Vec<HidDeviceInfoDto>, String> {
    HidBridgeState::run_async(app, |ctx| ctx.list_devices()).await
}

#[tauri::command]
pub async fn hid_open_device(app: AppHandle, path: String) -> Result<(), String> {
    HidBridgeState::run_async(app, move |ctx| ctx.with_device(&path, |_| Ok(()))).await
}

#[tauri::command]
pub async fn hid_close_device(app: AppHandle, path: String) -> Result<(), String> {
    HidBridgeState::run_async(app, move |ctx| {
        ctx.close_device(&path);
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn hid_get_report_descriptor(app: AppHandle, path: String) -> Result<Vec<u8>, String> {
    HidBridgeState::run_async(app, move |ctx| {
        ctx.with_device(&path, |device| {
            let mut buf = [0u8; 4096];
            let n = device
                .get_report_descriptor(&mut buf)
                .map_err(|e| format!("get_report_descriptor failed: {e}"))?;
            Ok(buf[..n].to_vec())
        })
    })
    .await
}

#[tauri::command]
pub async fn hid_send_feature_report(
    app: AppHandle,
    path: String,
    report_id: u8,
    data: Vec<u8>,
) -> Result<(), String> {
    HidBridgeState::run_async(app, move |ctx| {
        let wire = build_wire_report(report_id, &data);
        ctx.with_device(&path, |device| {
            device
                .send_feature_report(&wire)
                .map_err(|e| format!("send_feature_report failed: {e}"))
        })
    })
    .await
}

#[tauri::command]
pub async fn hid_get_feature_report(
    app: AppHandle,
    path: String,
    report_id: u8,
    length: usize,
) -> Result<Vec<u8>, String> {
    HidBridgeState::run_async(app, move |ctx| {
        ctx.with_device(&path, |device| {
            let mut buf = vec![0u8; length + 1];
            buf[0] = report_id;
            let read = device
                .get_feature_report(&mut buf)
                .map_err(|e| format!("get_feature_report failed: {e}"))?;
            Ok(strip_report_id(&buf[..read], report_id))
        })
    })
    .await
}

/// Atomic send+read feature report transaction executed sequentially on the HID worker thread.
#[tauri::command]
pub async fn hid_feature_transact(
    app: AppHandle,
    path: String,
    report_id: u8,
    data: Vec<u8>,
    length: usize,
    retries: Option<u8>,
) -> Result<Vec<u8>, String> {
    HidBridgeState::run_async(app, move |ctx| {
        let wire = build_wire_report(report_id, &data);
        let expected_echo = data.first().copied();
        let max_tries = retries.unwrap_or(6).clamp(1, 10);

        ctx.with_device(&path, |device| {
            device
                .send_feature_report(&wire)
                .map_err(|e| format!("send_feature_report failed: {e}"))?;
            for attempt in 0..max_tries {
                thread::sleep(Duration::from_millis(20));
                let mut buf = vec![0u8; length + 1];
                buf[0] = report_id;
                let read = device
                    .get_feature_report(&mut buf)
                    .map_err(|e| format!("get_feature_report failed: {e}"))?;
                let payload = strip_report_id(&buf[..read], report_id);
                if expected_echo.is_none()
                    || payload.first().copied() == expected_echo
                    || attempt + 1 == max_tries
                {
                    return Ok(payload);
                }
            }
            Err("feature report transact retry exhausted".to_string())
        })
    })
    .await
}

#[tauri::command]
pub async fn hid_send_output_report(
    app: AppHandle,
    path: String,
    report_id: u8,
    data: Vec<u8>,
) -> Result<(), String> {
    HidBridgeState::run_async(app, move |ctx| {
        // Clear any stale/unconsumed 0xAA replies queued before this new 0x55 command frame
        if data.first().copied() == Some(0x55) {
            ctx.cmd_reply_queue.clear();
        }
        let wire = build_wire_report(report_id, &data);
        ctx.with_device(&path, |device| {
            device
                .write(&wire)
                .map_err(|e| format!("write output report failed: {e}"))?;
            Ok(())
        })
    })
    .await
}

#[tauri::command]
pub async fn hid_read_input_report(
    app: AppHandle,
    path: String,
    timeout_ms: i32,
    length: usize,
) -> Result<Option<Vec<u8>>, String> {
    HidBridgeState::run_async(app, move |ctx| {
        if let Some(queued) = ctx.pop_cmd_reply() {
            return Ok(Some(queued));
        }
        let deadline = Instant::now() + Duration::from_millis(timeout_ms.clamp(10, 5000) as u64);
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Ok(None);
            }
            let slice_ms = remaining.as_millis().min(40) as i32;
            let pkt = ctx.with_device(&path, |device| {
                let mut buf = vec![0u8; length + 1];
                let n = device
                    .read_timeout(&mut buf, slice_ms.max(5))
                    .map_err(|e| format!("read_timeout failed: {e}"))?;
                if n == 0 {
                    return Ok(None);
                }
                let normalized = if n == length + 1 && buf[0] == 0 {
                    buf[1..n].to_vec()
                } else {
                    buf[..n].to_vec()
                };
                Ok(Some(normalized))
            })?;
            if let Some(pkt) = pkt {
                if pkt.first().copied() == Some(0xa0) {
                    continue;
                }
                return Ok(Some(pkt));
            }
        }
    })
    .await
}

#[tauri::command]
pub async fn hid_start_input_stream(
    app: AppHandle,
    path: String,
    has_numbered_reports: bool,
) -> Result<(), String> {
    let app_for_stream = app.clone();
    HidBridgeState::run_async(app, move |ctx| {
        ctx.input_streams
            .insert(path, (app_for_stream, has_numbered_reports, 0));
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn hid_stop_input_stream(app: AppHandle, path: String) -> Result<(), String> {
    HidBridgeState::run_async(app, move |ctx| {
        ctx.input_streams.remove(&path);
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn hid_start_kb_travel_stream(app: AppHandle, path: String) -> Result<(), String> {
    let app_for_stream = app.clone();
    HidBridgeState::run_async(app, move |ctx| {
        ctx.travel_stream = Some((app_for_stream, path, 0));
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn hid_stop_kb_travel_stream(app: AppHandle) -> Result<(), String> {
    HidBridgeState::run_async(app, move |ctx| {
        ctx.travel_stream = None;
        ctx.cmd_reply_queue.clear();
        Ok(())
    })
    .await
}

/// Computes a deterministic fingerprint of all non-Apple USB/HID interfaces.
/// Pure read-only comparison of enumeration metadata — never opens a handle or wakes sleeping mice.
pub fn compute_topology_fingerprint(devices: &[HidDeviceInfoDto]) -> String {
    let mut keys: Vec<String> = devices
        .iter()
        .filter(|d| d.vendor_id != 0x05ac)
        .map(|d| {
            format!(
                "{:04x}:{:04x}:{:04x}:{:04x}:{}:{}",
                d.vendor_id,
                d.product_id,
                d.usage_page,
                d.usage,
                d.interface_number,
                d.path
            )
        })
        .collect();
    keys.sort();
    keys.join("|")
}

/// Zero-write hot-plug watcher: polls IOKit HID enumeration every 2.5s on the single permanent
/// HID worker thread and emits `hid-topology-changed` ONLY when devices are plugged or unplugged.
pub fn spawn_topology_watcher(app: AppHandle) {
    thread::Builder::new()
        .name("pulsehid-topology-watcher".to_string())
        .spawn(move || {
            // Let initial startup discovery complete first
            thread::sleep(Duration::from_secs(3));
            let mut last_fp: Option<String> = None;
            loop {
                let fp_res = {
                    let hid_state = app.state::<HidBridgeState>();
                    hid_state.run_sync(|ctx| {
                        let list = ctx.list_devices()?;
                        Ok(compute_topology_fingerprint(&list))
                    })
                };
                if let Ok(fp) = fp_res {
                    match &last_fp {
                        None => last_fp = Some(fp),
                        Some(prev) if *prev != fp => {
                            last_fp = Some(fp);
                            let _ = app.emit("hid-topology-changed", ());
                        }
                        _ => {}
                    }
                }
                thread::sleep(Duration::from_millis(2500));
            }
        })
        .ok();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wire_report_prefixes_report_id() {
        let out = build_wire_report(0x11, &[0xfe, 0xff]);
        assert_eq!(out, vec![0x11, 0xfe, 0xff]);
    }

    #[test]
    fn strip_report_id_removes_leading_id_byte() {
        let stripped = strip_report_id(&[0x11, 0xaa, 0xbb], 0x11);
        assert_eq!(stripped, vec![0xaa, 0xbb]);
    }

    #[test]
    fn parses_live_travel_0xa0_report() {
        let mut raw = [0u8; 64];
        raw[0] = 0xa0;
        raw[1] = 0x10;
        raw[2] = 0x00;
        raw[3] = 0x1a; // W
        raw[6] = 0x00;
        raw[7] = 0x1a; // 26 => 2.60mm (big-endian 0.10mm units)
        raw[8] = 0xfa;
        raw[9] = 0x01; // pressing
        raw[10] = 0xff;
        let parsed = parse_live_travel_packet(&raw).expect("should parse 0xA0 travel report");
        assert_eq!(parsed.entry, [0x10, 0x00, 0x1a]);
        assert_eq!(parsed.raw_travel, 26);
        assert_eq!(parsed.detail_byte, 0xfa);
        assert_eq!(parsed.direction, 0x01);
        assert_eq!(parsed.state, 0xff);

        // Idle drift packet (raw_travel > 42) must be rejected
        raw[7] = 0x86;
        assert!(parse_live_travel_packet(&raw).is_none());

        // Non-0xA0 reply must be ignored
        raw[0] = 0xaa;
        raw[7] = 0x10;
        assert!(parse_live_travel_packet(&raw).is_none());
    }

    #[test]
    fn normalizes_numbered_and_unnumbered_input_frames() {
        let (id1, payload1) = normalize_input_report_frame(&[0x11, 0x01, 0x02, 0x03], true);
        assert_eq!(id1, 0x11);
        assert_eq!(payload1, vec![0x01, 0x02, 0x03]);

        let (id2, payload2) = normalize_input_report_frame(&[0xaa, 0x05, 0x06], false);
        assert_eq!(id2, 0x00);
        assert_eq!(payload2, vec![0xaa, 0x05, 0x06]);
    }

    #[test]
    fn topology_fingerprint_is_order_independent_and_detects_hotplug() {
        let make = |vid, pid, path: &str| HidDeviceInfoDto {
            path: path.to_string(),
            vendor_id: vid,
            product_id: pid,
            product_string: String::new(),
            manufacturer_string: String::new(),
            usage_page: 0xFF01,
            usage: 0x0001,
            interface_number: 2,
        };
        let a = make(0x3837, 0x1018, "/dev/a7v3");
        let b = make(0x41E4, 0x2132, "/dev/ace68");
        let apple = make(0x05AC, 0x0342, "/dev/trackpad");

        let fp1 = compute_topology_fingerprint(&[a.clone(), b.clone(), apple.clone()]);
        let fp2 = compute_topology_fingerprint(&[b.clone(), a.clone()]);
        assert_eq!(fp1, fp2, "order and Apple built-in devices should not change fingerprint");

        let fp3 = compute_topology_fingerprint(&[a]);
        assert_ne!(fp1, fp3, "unplugging a device must change fingerprint");
    }

    #[test]
    fn hid_worker_repeated_refresh_across_ephemeral_caller_threads_never_crashes() {
        use std::sync::Arc;
        let state = Arc::new(HidBridgeState::default());
        // Spawn 8 separate short-lived caller threads (simulating Tokio blocking pool turnover)
        // and verify HidApi enumeration stays pinned safely to the single permanent worker thread.
        for _ in 0..8 {
            let st = Arc::clone(&state);
            let h = thread::spawn(move || st.run_sync(|ctx| ctx.list_devices()));
            let res = h.join().expect("caller thread should not panic");
            assert!(res.is_ok(), "list_devices should succeed: {:?}", res);
        }
    }
}
