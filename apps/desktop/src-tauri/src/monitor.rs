use crate::bluetooth;
use crate::hid_bridge::{build_wire_report, strip_report_id, HidBridgeState, HidWorkerContext};
use crate::tray;
use hidapi::HidDevice;
use serde::Serialize;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

const REALTEK_VID: u16 = 0x3837;
const REALTEK_CONFIG_PAGE: u16 = 0xFF01;
const REALTEK_AUX_PAGE: u16 = 0xFF0B;
const REPORT_ID_SHORT: u8 = 0x11;
const REPORT_ID_LONG: u8 = 0x12;
const SHORT_LEN: usize = 20;
const LONG_LEN: usize = 64;
const CMD_READ_BATTERY: u8 = 0x06;
const CMD_READ_FULL_CONFIG: u8 = 0x67;
const CMD_WRITE_DPI: u8 = 0x40;

const MCHOSE_V3_REPORT_ID: u8 = 0x4D;
const MCHOSE_V3_CMD_READ_SETTINGS: u16 = 0x0002;
const MCHOSE_V3_CMD_READ_DPI: u16 = 0x0003;
const MCHOSE_V3_CMD_READ_DEVICE_INFO: u16 = 0x0900;
const MCHOSE_V3_CMD_WRITE_DPI: u16 = 0x0103;

const MCHOSE_V3_RECEIVER_PIDS: &[u16] = &[0x1014, 0x1016, 0x1018];
const MCHOSE_V3_MOUSE_PIDS: &[u16] = &[
    0x1014, 0x1016, 0x1018, // V3 2.4G receivers
    0x4026, 0x4027, 0x4028, 0x4029, 0x402A, // A5 V3 Ultra+, K7 V2, G3 V3, V7
    0x4030, 0x4031, 0x4032, 0x4033, // A7 V3, A7 V3 Pro, Pro+, Ultra+
    0x4034, 0x4035, 0x4036, 0x4037, 0x4038, // A5 V3, R7 Ultra, K5 Pro/Ultra
];

pub fn is_mchose_v3_mouse_pid(pid: u16) -> bool {
    MCHOSE_V3_MOUSE_PIDS.contains(&pid)
}

pub fn is_mchose_v2_mouse_pid(pid: u16) -> bool {
    // Exclude V3 mice and 0x3837 glw/qhw keyboards (0x2000..0x3FFF)
    !is_mchose_v3_mouse_pid(pid) && !(0x2000..=0x3FFF).contains(&pid)
}

pub fn build_v3_wire_packet(cmd: u16, data: &[u8]) -> [u8; 64] {
    let mut wire = [0u8; 64];
    wire[0] = MCHOSE_V3_REPORT_ID;
    let body = &mut wire[1..];
    let len = data.len().min(55);
    body[0] = 0x01; // version
    body[1] = 0x01; // checksum flag
    body[2] = len as u8;
    body[3] = (cmd & 0xFF) as u8;
    body[4] = ((cmd >> 8) & 0xFF) as u8;
    body[5] = 0x00;
    body[6] = 0x00;
    for (i, &b) in data.iter().enumerate().take(len) {
        body[7 + i] = b;
    }
    let xor = body[1..=(6 + len)].iter().fold(0u8, |acc, &b| acc ^ b);
    body[7 + len] = xor;
    wire
}

pub fn parse_v3_reply_payload(raw: &[u8], expected_cmd: u16) -> Option<Vec<u8>> {
    let body = if raw.first().copied() == Some(MCHOSE_V3_REPORT_ID) {
        &raw[1..]
    } else {
        raw
    };
    if body.len() < 8 {
        return None;
    }
    let cmd = (body[3] as u16) | ((body[4] as u16) << 8);
    let flags = body[1];
    let len = body[2] as usize;
    if cmd != expected_cmd || 7 + len > body.len() {
        return None;
    }
    if flags == 0x01 {
        if 7 + len >= body.len() {
            return None;
        }
        let expected_xor = body[1..=(6 + len)].iter().fold(0u8, |acc, &b| acc ^ b);
        if body[7 + len] != expected_xor {
            return None;
        }
    }
    let payload = body[7..(7 + len)].to_vec();
    if payload.len() == 1 && payload[0] == 0xFF {
        return None; // busy
    }
    Some(payload)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TelemetrySnapshot {
    pub device_name: String,
    pub percent: Option<u8>,
    pub charging: bool,
    pub link_state: String,
    pub source: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LowBatteryAlert {
    Warning20,
    Critical10,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PollOutcome {
    Reading(TelemetrySnapshot),
    TransientBusy { device_name: String },
    DeviceAbsent,
}

#[derive(Debug, Default)]
pub struct BatteryMonitorTracker {
    pub last_device_name: Option<String>,
    pub last_known_percent: Option<u8>,
    pub last_charging: bool,
    pub consecutive_misses: u8,
    pub notified_20: bool,
    pub notified_10: bool,
}

impl BatteryMonitorTracker {
    /// Seeds a known-good battery reading (e.g. from frontend initial readConfig)
    /// so the background monitor and frontend share one consistent battery cache.
    pub fn seed_reading(&mut self, device_name: &str, percent: u8, charging: bool) {
        self.last_device_name = Some(device_name.to_string());
        if percent > 0 {
            self.last_known_percent = Some(percent.min(100));
        }
        self.last_charging = charging;
        self.consecutive_misses = 0;
    }

    /// Evaluates deduplicated low-battery notifications:
    /// - Fires Warning20 once when percent <= 20 and not charging
    /// - Fires Critical10 once when percent <= 10 and not charging
    /// - Resets flags once charging starts or battery recovers >= 25%
    pub fn evaluate_alert(&mut self, percent: u8, charging: bool) -> Option<LowBatteryAlert> {
        if percent > 0 {
            self.last_known_percent = Some(percent.min(100));
        }
        self.last_charging = charging;
        if charging || percent >= 25 {
            self.notified_20 = false;
            self.notified_10 = false;
            return None;
        }
        if percent <= 10 && !self.notified_10 {
            self.notified_10 = true;
            self.notified_20 = true;
            return Some(LowBatteryAlert::Critical10);
        }
        if percent <= 20 && !self.notified_20 {
            self.notified_20 = true;
            return Some(LowBatteryAlert::Warning20);
        }
        None
    }

    /// Applies stability rules to prevent battery flickering or disappearing:
    /// - TransientBusy: preserves last known battery completely
    /// - Reading with percent == Some(0) on wireless: preserves last_known_percent
    /// - DeviceAbsent: only clears to disconnected after 2 consecutive misses
    pub fn reconcile(&mut self, outcome: PollOutcome) -> Option<(TelemetrySnapshot, Option<LowBatteryAlert>)> {
        match outcome {
            PollOutcome::Reading(mut snap) => {
                self.consecutive_misses = 0;
                self.last_device_name = Some(snap.device_name.clone());
                // Wireless 2.4G dongles frequently report 0% while mouse sleeps or wakes:
                // never clobber a previously known valid battery percentage with 0%!
                if snap.percent == Some(0) && snap.link_state != "wired" && self.last_known_percent.is_some() {
                    snap.percent = self.last_known_percent;
                }
                if snap.percent.is_none() && self.last_known_percent.is_some() {
                    snap.percent = self.last_known_percent;
                }
                let alert = match snap.percent {
                    Some(p) if p > 0 => self.evaluate_alert(p, snap.charging),
                    _ => None,
                };
                Some((snap, alert))
            }
            PollOutcome::TransientBusy { device_name } => {
                self.consecutive_misses = 0;
                self.last_device_name = Some(device_name.clone());
                // Keep showing last known battery smoothly without wiping or alerting
                self.last_known_percent.map(|p| {
                    (
                        TelemetrySnapshot {
                            device_name,
                            percent: Some(p),
                            charging: self.last_charging,
                            link_state: "online".to_string(),
                            source: "hid-cached".to_string(),
                        },
                        None,
                    )
                })
            }
            PollOutcome::DeviceAbsent => {
                self.consecutive_misses = self.consecutive_misses.saturating_add(1);
                if self.consecutive_misses < 2 {
                    // First miss tolerance: keep cached battery stable
                    if let (Some(name), Some(p)) = (self.last_device_name.clone(), self.last_known_percent) {
                        return Some((
                            TelemetrySnapshot {
                                device_name: name,
                                percent: Some(p),
                                charging: self.last_charging,
                                link_state: "sleeping".to_string(),
                                source: "hid-cached".to_string(),
                            },
                            None,
                        ));
                    }
                }
                // Confirmed physical unplug after 2 consecutive misses
                self.last_known_percent = None;
                None
            }
        }
    }

    /// Formats the compact macOS menu bar title.
    pub fn format_tray_title(percent: Option<u8>, charging: bool, link_state: &str) -> String {
        match (percent, charging, link_state) {
            (Some(p), true, _) => format!("⚡ {p}%"),
            (Some(p), false, "sleeping") => format!("💤 {p}%"),
            (Some(p), false, _) => format!("{p}%"),
            (None, _, _) => "HID".to_string(),
        }
    }
}

pub struct MonitorState {
    pub tracker: Mutex<BatteryMonitorTracker>,
    pub latest: Mutex<Option<TelemetrySnapshot>>,
}

impl Default for MonitorState {
    fn default() -> Self {
        Self {
            tracker: Mutex::new(BatteryMonitorTracker::default()),
            latest: Mutex::new(None),
        }
    }
}

fn invert(bytes: &[u8]) -> Vec<u8> {
    bytes.iter().map(|b| b ^ 0xFF).collect()
}

fn query_feature(
    dev: &HidDevice,
    report_id: u8,
    payload_len: usize,
    cmd: u8,
    args: &[u8],
) -> Result<Vec<u8>, String> {
    let mut plain = vec![0u8; payload_len];
    plain[0] = cmd;
    for (i, &b) in args.iter().enumerate().take(payload_len.saturating_sub(1)) {
        plain[i + 1] = b;
    }
    let wire = build_wire_report(report_id, &invert(&plain));
    dev.send_feature_report(&wire)
        .map_err(|e| format!("send_feature_report failed: {e}"))?;

    for _ in 0..6 {
        thread::sleep(Duration::from_millis(20));
        let mut rx = vec![0u8; payload_len + 1];
        rx[0] = report_id;
        let n = dev
            .get_feature_report(&mut rx)
            .map_err(|e| format!("get_feature_report failed: {e}"))?;
        let payload = strip_report_id(&rx[..n], report_id);
        let decoded = invert(&payload);
        if decoded.first().copied() == Some(cmd) {
            return Ok(decoded);
        }
    }
    Err(format!("HID echo mismatch for cmd 0x{cmd:02X}"))
}

fn query_v3_output(dev: &HidDevice, cmd: u16, args: &[u8]) -> Result<Vec<u8>, String> {
    let wire = build_v3_wire_packet(cmd, args);
    for _attempt in 0..2 {
        dev.write(&wire)
            .map_err(|e| format!("V3 write 0x{cmd:04X} failed: {e}"))?;
        let deadline = Instant::now() + Duration::from_millis(900);
        let mut rx = [0u8; 65];
        while Instant::now() < deadline {
            let n = dev
                .read_timeout(&mut rx, 40)
                .map_err(|e| format!("V3 read 0x{cmd:04X} failed: {e}"))?;
            if n == 0 {
                continue;
            }
            if let Some(payload) = parse_v3_reply_payload(&rx[..n], cmd) {
                return Ok(payload);
            }
        }
        thread::sleep(Duration::from_millis(30));
    }
    Err(format!("V3 HID timeout for cmd 0x{cmd:04X}"))
}

fn find_mchose_v3_path_and_name(ctx: &mut HidWorkerContext) -> Option<(String, String, u16)> {
    let devices = ctx.list_devices().ok()?;
    let info = devices
        .iter()
        .find(|d| {
            d.vendor_id == REALTEK_VID
                && is_mchose_v3_mouse_pid(d.product_id)
                && d.usage_page == REALTEK_CONFIG_PAGE
        })
        .or_else(|| {
            devices.iter().find(|d| {
                d.vendor_id == REALTEK_VID
                    && is_mchose_v3_mouse_pid(d.product_id)
                    && d.usage_page == REALTEK_AUX_PAGE
            })
        })?;
    let name = if info.product_string.is_empty() {
        "MCHOSE V3 Mouse".to_string()
    } else {
        info.product_string.clone()
    };
    Some((info.path.clone(), name, info.product_id))
}

fn find_realtek_path_and_name(ctx: &mut HidWorkerContext) -> Option<(String, String)> {
    let devices = ctx.list_devices().ok()?;
    let info = devices.into_iter().find(|d| {
        d.vendor_id == REALTEK_VID
            && is_mchose_v2_mouse_pid(d.product_id)
            && d.usage_page == REALTEK_CONFIG_PAGE
    })?;
    let name = if info.product_string.is_empty() {
        "MCHOSE Mouse".to_string()
    } else {
        info.product_string
    };
    Some((info.path, name))
}

fn poll_realtek_device(hid_state: &HidBridgeState) -> PollOutcome {
    let res = hid_state.run_sync(|ctx| {
        // 1. Check MCHOSE V3 generation (0x4D protocol, e.g. A7 V3 Pro 0x1018) first
        if let Some((path, name, pid)) = find_mchose_v3_path_and_name(ctx) {
            let query_res = ctx.with_device(&path, |dev| {
                query_v3_output(dev, MCHOSE_V3_CMD_READ_DEVICE_INFO, &[])
            });
            let Ok(d) = query_res else {
                return Ok(PollOutcome::TransientBusy { device_name: name });
            };
            if d.len() < 13 {
                return Ok(PollOutcome::TransientBusy { device_name: name });
            }
            let is_receiver = MCHOSE_V3_RECEIVER_PIDS.contains(&pid);
            let connect_status = d[10];
            let charging = d[11] != 0;
            let raw_percent = d[12].min(100);
            let (link_state, percent) = if !is_receiver {
                ("wired".to_string(), Some(raw_percent))
            } else if connect_status > 0 {
                (
                    "online".to_string(),
                    if raw_percent > 0 { Some(raw_percent) } else { None },
                )
            } else {
                (
                    "sleeping".to_string(),
                    if raw_percent > 0 { Some(raw_percent) } else { None },
                )
            };
            return Ok(PollOutcome::Reading(TelemetrySnapshot {
                device_name: name,
                percent,
                charging,
                link_state,
                source: "hid".to_string(),
            }));
        }

        // 2. Fallback to MCHOSE V2 RealTek 0x11/0x12 inverted Feature Report protocol
        let Some((path, name)) = find_realtek_path_and_name(ctx) else {
            return Ok(PollOutcome::DeviceAbsent);
        };

        let query_res = ctx.with_device(&path, |dev| {
            query_feature(dev, REPORT_ID_SHORT, SHORT_LEN, CMD_READ_BATTERY, &[])
        });

        let Ok(d) = query_res else {
            return Ok(PollOutcome::TransientBusy { device_name: name });
        };

        let flags = *d.get(9).unwrap_or(&0);
        let connect_mode = flags & 0x07;
        let connect_status = (flags >> 3) & 0x01;
        let raw_percent = (*d.get(10).unwrap_or(&0)).min(100);
        let charging = *d.get(11).unwrap_or(&0) == 1;

        let (link_state, percent) = if connect_mode == 0 {
            ("wired".to_string(), Some(raw_percent))
        } else if connect_mode == 1 && connect_status == 1 {
            ("online".to_string(), if raw_percent > 0 { Some(raw_percent) } else { None })
        } else if connect_mode == 1 {
            ("sleeping".to_string(), if raw_percent > 0 { Some(raw_percent) } else { None })
        } else {
            ("unknown".to_string(), if raw_percent > 0 { Some(raw_percent) } else { None })
        };

        Ok(PollOutcome::Reading(TelemetrySnapshot {
            device_name: name,
            percent,
            charging,
            link_state,
            source: "hid".to_string(),
        }))
    });
    res.unwrap_or(PollOutcome::DeviceAbsent)
}

pub fn seed_external_battery(app: &AppHandle, device_name: &str, percent: u8, charging: bool) {
    let monitor_state = app.state::<MonitorState>();
    if let Ok(mut tracker) = monitor_state.tracker.lock() {
        tracker.seed_reading(device_name, percent, charging);
    }
    let snap = TelemetrySnapshot {
        device_name: device_name.to_string(),
        percent: Some(percent.min(100)),
        charging,
        link_state: "online".to_string(),
        source: "hid".to_string(),
    };
    if let Ok(mut latest) = monitor_state.latest.lock() {
        *latest = Some(snap.clone());
    }
    let _ = app.emit("device-telemetry", &snap);
}

pub fn quick_switch_dpi_stage(app: &AppHandle, stage_index: u8) -> Result<(), String> {
    let hid_state = app.state::<HidBridgeState>();
    hid_state.run_sync(move |ctx| {
        // 1. Native MCHOSE V3 (0x4D) DPI stage switch
        if let Some((path, _, _)) = find_mchose_v3_path_and_name(ctx) {
            return ctx.with_device(&path, |dev| {
                let settings = query_v3_output(dev, MCHOSE_V3_CMD_READ_SETTINGS, &[])?;
                let profile_index = *settings.first().unwrap_or(&0);
                let dpi = query_v3_output(dev, MCHOSE_V3_CMD_READ_DPI, &[profile_index, 0])?;
                if dpi.len() < 17 {
                    return Err("V3 DPI table reply too short".to_string());
                }
                let stage_count = dpi[2].clamp(1, 6);
                if stage_index >= stage_count {
                    return Err(format!(
                        "DPI stage {} out of enabled range 1..{}",
                        stage_index + 1,
                        stage_count
                    ));
                }
                let separate_y = dpi[4];
                // Write layout: [profile, axis, separateY, count, activeStage, 12B stages]
                let mut write_data = Vec::with_capacity(17);
                write_data.push(profile_index);
                write_data.push(0); // axis X
                write_data.push(separate_y);
                write_data.push(stage_count);
                write_data.push(stage_index);
                write_data.extend_from_slice(&dpi[5..17]);

                let wire = build_v3_wire_packet(MCHOSE_V3_CMD_WRITE_DPI, &write_data);
                dev.write(&wire)
                    .map_err(|e| format!("V3 write DPI stage failed: {e}"))?;
                thread::sleep(Duration::from_millis(80));
                Ok(())
            });
        }

        // 2. Native MCHOSE V2 (0x11/0x12) DPI stage switch
        let (path, _) = find_realtek_path_and_name(ctx)
            .ok_or_else(|| "No compatible 0x3837 mouse connected".to_string())?;

        ctx.with_device(&path, |dev| {
            let cfg = query_feature(dev, REPORT_ID_LONG, LONG_LEN, CMD_READ_FULL_CONFIG, &[])?;
            let dpi_sum = (*cfg.get(17).unwrap_or(&6)).clamp(1, 6);
            if stage_index >= dpi_sum {
                return Err(format!("DPI stage {} out of enabled range 1..{}", stage_index + 1, dpi_sum));
            }
            let reserved = *cfg.get(4).unwrap_or(&0);
            let mut args = Vec::with_capacity(16);
            args.push(stage_index);
            args.push(stage_index);
            args.push(reserved);
            for off in 5..17 {
                args.push(*cfg.get(off).unwrap_or(&0));
            }
            args.push(dpi_sum);

            thread::sleep(Duration::from_millis(25));
            let _ = query_feature(dev, REPORT_ID_SHORT, SHORT_LEN, CMD_WRITE_DPI, &args)?;
            Ok(())
        })
    })
}

pub fn poll_once_and_update(app: &AppHandle) -> Option<TelemetrySnapshot> {
    let monitor_state = app.state::<MonitorState>();
    let hid_state = app.state::<HidBridgeState>();

    let mut outcome = poll_realtek_device(&hid_state);
    if matches!(outcome, PollOutcome::DeviceAbsent) {
        if let Some(bt) = bluetooth::bt_list_batteries_sync()
            .ok()
            .and_then(|mut list| list.drain(..).next())
        {
            outcome = PollOutcome::Reading(TelemetrySnapshot {
                device_name: bt.name,
                percent: Some(bt.percent),
                charging: false,
                link_state: "bluetooth".to_string(),
                source: "bluetooth-standard".to_string(),
            });
        }
    }

    let reconciled = monitor_state
        .tracker
        .lock()
        .ok()
        .and_then(|mut t| t.reconcile(outcome));

    if let Some((snap, alert)) = reconciled {
        let title =
            BatteryMonitorTracker::format_tray_title(snap.percent, snap.charging, &snap.link_state);
        tray::apply_tray_status(app, &title, &snap.device_name, snap.percent, &snap.link_state);

        if let Some(level) = alert {
            let is_en = tray::is_en_locale(app);
            let pct = snap.percent.unwrap_or(0);
            let (title_text, body) = if is_en {
                match level {
                    LowBatteryAlert::Warning20 => (
                        "PulseHID Low Battery",
                        format!("{} battery is low ({}%). Consider charging soon.", snap.device_name, pct),
                    ),
                    LowBatteryAlert::Critical10 => (
                        "PulseHID Critical Battery",
                        format!("{} battery is critically low ({}%). Please plug in now!", snap.device_name, pct),
                    ),
                }
            } else {
                match level {
                    LowBatteryAlert::Warning20 => (
                        "PulseHID 低电量提醒",
                        format!("{} 电量低于 20%（当前 {}%），建议尽快充电。", snap.device_name, pct),
                    ),
                    LowBatteryAlert::Critical10 => (
                        "PulseHID 电量告急",
                        format!("{} 电量告急（当前 {}%），请立即连接充电！", snap.device_name, pct),
                    ),
                }
            };
            let _ = app
                .notification()
                .builder()
                .title(title_text)
                .body(body)
                .show();
        }

        if let Ok(mut latest) = monitor_state.latest.lock() {
            *latest = Some(snap.clone());
        }
        let _ = app.emit("device-telemetry", &snap);
        Some(snap)
    } else {
        let disconnected_label = if tray::is_en_locale(app) {
            "No compatible device"
        } else {
            "未连接兼容外设"
        };
        tray::apply_tray_status(app, "HID", disconnected_label, None, "disconnected");
        if let Ok(mut latest) = monitor_state.latest.lock() {
            *latest = None;
        }
        None
    }
}

pub fn spawn_background_monitor(app: AppHandle) {
    thread::spawn(move || {
        // Give frontend startup auto-discovery 4s to settle cleanly first
        thread::sleep(Duration::from_secs(4));
        loop {
            let _ = poll_once_and_update(&app);
            thread::sleep(Duration::from_secs(60));
        }
    });
}

#[tauri::command]
pub async fn monitor_get_telemetry(
    app: AppHandle,
    force_refresh: Option<bool>,
) -> Result<Option<TelemetrySnapshot>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if force_refresh.unwrap_or(false) {
            return Ok(poll_once_and_update(&app));
        }
        let state = app.state::<MonitorState>();
        let latest = state.latest.lock().map_err(|e| e.to_string())?.clone();
        Ok(latest)
    })
    .await
    .map_err(|e| format!("monitor_get_telemetry task join error: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deduplicates_20_and_10_percent_alerts_and_resets_on_charge() {
        let mut tracker = BatteryMonitorTracker::default();
        assert_eq!(tracker.evaluate_alert(50, false), None);
        assert_eq!(tracker.evaluate_alert(20, false), Some(LowBatteryAlert::Warning20));
        assert_eq!(tracker.evaluate_alert(18, false), None);
        assert_eq!(tracker.evaluate_alert(10, false), Some(LowBatteryAlert::Critical10));
        assert_eq!(tracker.evaluate_alert(9, false), None);
        assert_eq!(tracker.evaluate_alert(12, true), None);
        assert!(!tracker.notified_20 && !tracker.notified_10);
        assert_eq!(tracker.evaluate_alert(19, false), Some(LowBatteryAlert::Warning20));
    }

    #[test]
    fn preserves_cached_battery_on_transient_busy_and_wireless_sleep_zero() {
        let mut tracker = BatteryMonitorTracker::default();
        tracker.seed_reading("MCHOSE A7 V2 Pro", 64, false);

        // Transient HID contention must NOT wipe battery
        let busy_res = tracker.reconcile(PollOutcome::TransientBusy {
            device_name: "MCHOSE A7 V2 Pro".to_string(),
        });
        assert_eq!(busy_res.unwrap().0.percent, Some(64));

        // Wireless sleep returning 0% must preserve 64%
        let sleep_res = tracker.reconcile(PollOutcome::Reading(TelemetrySnapshot {
            device_name: "MCHOSE A7 V2 Pro".to_string(),
            percent: Some(0),
            charging: false,
            link_state: "sleeping".to_string(),
            source: "hid".to_string(),
        }));
        assert_eq!(sleep_res.unwrap().0.percent, Some(64));
    }

    #[test]
    fn clears_battery_only_after_two_consecutive_absent_polls() {
        let mut tracker = BatteryMonitorTracker::default();
        tracker.seed_reading("MCHOSE A7 V2 Pro", 42, false);

        // 1st miss: keeps 42% cached
        let first_miss = tracker.reconcile(PollOutcome::DeviceAbsent);
        assert_eq!(first_miss.unwrap().0.percent, Some(42));

        // 2nd consecutive miss: confirmed physical unplug -> None
        let second_miss = tracker.reconcile(PollOutcome::DeviceAbsent);
        assert!(second_miss.is_none());
        assert_eq!(tracker.last_known_percent, None);
    }

    #[test]
    fn formats_tray_titles_for_active_charging_and_sleeping_states() {
        assert_eq!(BatteryMonitorTracker::format_tray_title(Some(88), false, "online"), "88%");
        assert_eq!(BatteryMonitorTracker::format_tray_title(Some(88), true, "wired"), "⚡ 88%");
        assert_eq!(BatteryMonitorTracker::format_tray_title(Some(88), false, "sleeping"), "💤 88%");
        assert_eq!(BatteryMonitorTracker::format_tray_title(None, false, "disconnected"), "HID");
    }

    #[test]
    fn isolates_v2_and_v3_pids_and_validates_v3_0x4d_framing() {
        assert!(is_mchose_v3_mouse_pid(0x1018)); // A7 V3 Pro 8K dongle
        assert!(is_mchose_v3_mouse_pid(0x4031)); // A7 V3 Pro wired
        assert!(!is_mchose_v2_mouse_pid(0x1018));
        assert!(!is_mchose_v2_mouse_pid(0x3024)); // glw keyboard must not match mouse
        assert!(is_mchose_v2_mouse_pid(0x100A)); // A7 V2 Pro dongle

        let pkt = build_v3_wire_packet(MCHOSE_V3_CMD_READ_DEVICE_INFO, &[0x12, 0x34]);
        assert_eq!(pkt[0], MCHOSE_V3_REPORT_ID);
        let parsed = parse_v3_reply_payload(&pkt, MCHOSE_V3_CMD_READ_DEVICE_INFO)
            .expect("valid XOR V3 frame should parse");
        assert_eq!(parsed, vec![0x12, 0x34]);

        // Corrupt XOR checksum -> rejected
        let mut bad = pkt;
        bad[10] ^= 0xFF;
        assert!(parse_v3_reply_payload(&bad, MCHOSE_V3_CMD_READ_DEVICE_INFO).is_none());
    }
}
