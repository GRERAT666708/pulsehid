use hidapi::{HidApi, HidDevice};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::ffi::CString;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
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

pub struct HidBridgeState {
    devices: Mutex<HashMap<String, HidDevice>>,
    io_lock: Mutex<()>,
    travel_stream_active: Arc<AtomicBool>,
    travel_stream_path: Mutex<Option<String>>,
    /// Queues non-0xA0 command replies (0xAA) encountered while live travel pump is draining,
    /// ensuring normal HID transactions are never starved or stolen by the background pump.
    cmd_reply_queue: Mutex<VecDeque<Vec<u8>>>,
}

impl Default for HidBridgeState {
    fn default() -> Self {
        Self {
            devices: Mutex::new(HashMap::new()),
            io_lock: Mutex::new(()),
            travel_stream_active: Arc::new(AtomicBool::new(false)),
            travel_stream_path: Mutex::new(None),
            cmd_reply_queue: Mutex::new(VecDeque::new()),
        }
    }
}

impl HidBridgeState {
    pub fn stop_travel_stream(&self) {
        self.travel_stream_active.store(false, Ordering::SeqCst);
        if let Ok(mut guard) = self.travel_stream_path.lock() {
            *guard = None;
        }
        if let Ok(mut q) = self.cmd_reply_queue.lock() {
            q.clear();
        }
    }

    pub fn push_cmd_reply(&self, packet: Vec<u8>) {
        if let Ok(mut q) = self.cmd_reply_queue.lock() {
            if q.len() >= 32 {
                q.pop_front();
            }
            q.push_back(packet);
        }
    }

    pub fn pop_cmd_reply(&self) -> Option<Vec<u8>> {
        self.cmd_reply_queue.lock().ok().and_then(|mut q| q.pop_front())
    }
    /// Serializes HID I/O across frontend IPC and the background battery monitor thread.
    pub fn lock_io(&self) -> Result<MutexGuard<'_, ()>, String> {
        self.io_lock.lock().map_err(|e| e.to_string())
    }

    /// Reuses an already-open HidDevice handle for `path`, or opens and caches it cleanly.
    /// Prevents macOS IOKit duplicate-handle contention between frontend and background monitor.
    pub fn with_device<F, R>(&self, path: &str, f: F) -> Result<R, String>
    where
        F: FnOnce(&HidDevice) -> Result<R, String>,
    {
        let mut map = self.devices.lock().map_err(|e| e.to_string())?;
        if !map.contains_key(path) {
            let api = HidApi::new().map_err(|e| format!("HidApi init error: {e}"))?;
            let cpath = CString::new(path).map_err(|e| format!("Invalid HID path: {e}"))?;
            let device = api
                .open_path(cpath.as_c_str())
                .map_err(|e| format!("Failed to open HID device ({path}): {e}"))?;
            map.insert(path.to_string(), device);
        }
        let dev = map
            .get(path)
            .ok_or_else(|| format!("HID device missing after open: {path}"))?;
        let res = f(dev);
        // Drop stale handle if device errored out (e.g. unplugged) so next call re-opens cleanly
        if res.is_err() {
            map.remove(path);
        }
        res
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

#[tauri::command]
pub fn hid_list_devices(
    state: tauri::State<'_, HidBridgeState>,
) -> Result<Vec<HidDeviceInfoDto>, String> {
    let _io = state.lock_io()?;
    let api = HidApi::new().map_err(|e| format!("Failed to initialize HidApi: {e}"))?;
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

#[tauri::command]
pub fn hid_open_device(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
) -> Result<(), String> {
    let _io = state.lock_io()?;
    state.with_device(&path, |_| Ok(()))
}

#[tauri::command]
pub fn hid_close_device(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
) -> Result<(), String> {
    let _io = state.lock_io()?;
    let mut map = state.devices.lock().map_err(|e| e.to_string())?;
    map.remove(&path);
    Ok(())
}

#[tauri::command]
pub fn hid_send_feature_report(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
    report_id: u8,
    data: Vec<u8>,
) -> Result<(), String> {
    let _io = state.lock_io()?;
    let wire = build_wire_report(report_id, &data);
    state.with_device(&path, |device| {
        device
            .send_feature_report(&wire)
            .map_err(|e| format!("send_feature_report failed: {e}"))
    })
}

#[tauri::command]
pub fn hid_get_feature_report(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
    report_id: u8,
    length: usize,
) -> Result<Vec<u8>, String> {
    let _io = state.lock_io()?;
    state.with_device(&path, |device| {
        let mut buf = vec![0u8; length + 1];
        buf[0] = report_id;
        let read = device
            .get_feature_report(&mut buf)
            .map_err(|e| format!("get_feature_report failed: {e}"))?;
        Ok(strip_report_id(&buf[..read], report_id))
    })
}

/// Atomic send+read feature report transaction under a single io_lock acquisition.
/// Eliminates interleaving between frontend IPC and background monitor polling.
#[tauri::command]
pub fn hid_feature_transact(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
    report_id: u8,
    data: Vec<u8>,
    length: usize,
    retries: Option<u8>,
) -> Result<Vec<u8>, String> {
    let _io = state.lock_io()?;
    let wire = build_wire_report(report_id, &data);
    let expected_echo = data.first().copied();
    let max_tries = retries.unwrap_or(6).clamp(1, 10);

    state.with_device(&path, |device| {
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
            if expected_echo.is_none() || payload.first().copied() == expected_echo || attempt + 1 == max_tries {
                return Ok(payload);
            }
        }
        Err("feature report transact retry exhausted".to_string())
    })
}

#[tauri::command]
pub fn hid_send_output_report(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
    report_id: u8,
    data: Vec<u8>,
) -> Result<(), String> {
    let _io = state.lock_io()?;
    let wire = build_wire_report(report_id, &data);
    state.with_device(&path, |device| {
        device
            .write(&wire)
            .map_err(|e| format!("write output report failed: {e}"))?;
        Ok(())
    })
}

#[tauri::command]
pub fn hid_read_input_report(
    state: tauri::State<'_, HidBridgeState>,
    path: String,
    timeout_ms: i32,
    length: usize,
) -> Result<Option<Vec<u8>>, String> {
    if let Some(queued) = state.pop_cmd_reply() {
        return Ok(Some(queued));
    }
    let deadline = Instant::now() + Duration::from_millis(timeout_ms.clamp(10, 5000) as u64);
    loop {
        if let Some(queued) = state.pop_cmd_reply() {
            return Ok(Some(queued));
        }
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Ok(None);
        }
        let slice_ms = remaining.as_millis().min(40) as i32;
        let read_res = {
            let _io = state.lock_io()?;
            if let Some(queued) = state.pop_cmd_reply() {
                return Ok(Some(queued));
            }
            state.with_device(&path, |device| {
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
            })?
        };
        if let Some(pkt) = read_res {
            // Skip live travel telemetry frames so command reads return the actual 0xAA reply
            if pkt.first().copied() == Some(0xa0) {
                continue;
            }
            return Ok(Some(pkt));
        }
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

/// Starts a lightweight background pump reading asynchronous 0xA0 live key-travel reports
/// in short non-blocking slices so normal HID commands are never starved.
#[tauri::command]
pub fn hid_start_kb_travel_stream(
    app: AppHandle,
    state: tauri::State<'_, HidBridgeState>,
    path: String,
) -> Result<(), String> {
    // Stop any previous pump cleanly
    state.travel_stream_active.store(false, Ordering::SeqCst);
    {
        let mut p = state.travel_stream_path.lock().map_err(|e| e.to_string())?;
        *p = Some(path.clone());
    }
    // Wait briefly for any prior loop iteration to exit
    thread::sleep(Duration::from_millis(16));
    state.travel_stream_active.store(true, Ordering::SeqCst);

    let flag = Arc::clone(&state.travel_stream_active);
    let target_path = path;

    thread::spawn(move || {
        let mut consecutive_errors = 0u8;
        while flag.load(Ordering::SeqCst) {
            let mut batch: Vec<TravelSampleDto> = Vec::new();
            let bridge = app.state::<HidBridgeState>();

            let step_res: Result<(), String> = (|| {
                let _io = bridge.lock_io()?;
                if !flag.load(Ordering::SeqCst) {
                    return Ok(());
                }
                bridge.with_device(&target_path, |device| {
                    let mut buf = [0u8; 65];
                    // First read waits up to 8ms; subsequent reads drain immediately (0ms)
                    for i in 0..32 {
                        let timeout = if i == 0 { 8 } else { 0 };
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
                                bridge.push_cmd_reply(normalized);
                            }
                        }
                    }
                    Ok(())
                })
            })();

            match step_res {
                Ok(()) => {
                    consecutive_errors = 0;
                    if !batch.is_empty() {
                        let _ = app.emit("kb-travel-batch", &batch);
                    }
                }
                Err(_) => {
                    consecutive_errors = consecutive_errors.saturating_add(1);
                    if consecutive_errors >= 5 {
                        flag.store(false, Ordering::SeqCst);
                        break;
                    }
                    thread::sleep(Duration::from_millis(40));
                }
            }
            thread::sleep(Duration::from_millis(6));
        }
    });

    Ok(())
}

#[tauri::command]
pub fn hid_stop_kb_travel_stream(state: tauri::State<'_, HidBridgeState>) -> Result<(), String> {
    state.stop_travel_stream();
    Ok(())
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
}
