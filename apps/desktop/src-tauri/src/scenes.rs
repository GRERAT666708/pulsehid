use crate::hid_bridge::HidBridgeState;
use crate::monitor;
use serde::Serialize;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const VID_KB_41E4: u16 = 0x41E4;
const VID_MCHOSE_3837: u16 = 0x3837;
const CMD_KB_READ_PROFILES: u8 = 0x04;
const CMD_KB_WRITE_PROFILES: u8 = 0x0E;

/// All 18 VID 0x3837 MCHOSE `glw` keyboard PIDs (explicitly excluding 0x3837 mice & qhw boards).
const MCHOSE_3837_GLW_KB_PIDS: &[u16] = &[
    0x200E, // K87S
    0x2015, // G87 V2
    0x2020, // K99 V3
    0x2021, // G75 V2
    0x3002, // Ace 60 Pro Nordic
    0x3003, // Ace 68 III
    0x3007, // Ace 68 GT
    0x3008, // Jet 75 III
    0x300A, // Ace 68 Air 2
    0x300D, // Mix 87 III
    0x301D, // Ace 75
    0x3020, // God 60
    0x3024, // Ace 68 V2
    0x3026, // Ace 68 Turbo
    0x3028, // Ace 68 Turbo II
    0x302D, // GT 75
    0x303C, // Ace 75 Pro
    0x3040, // Ace 60 Pro ISO FR
];

pub fn is_mchose_glw_keyboard(vendor_id: u16, product_id: u16) -> bool {
    if vendor_id == VID_KB_41E4 {
        return true;
    }
    vendor_id == VID_MCHOSE_3837 && MCHOSE_3837_GLW_KB_PIDS.contains(&product_id)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JointSceneSpec {
    pub id: &'static str,
    pub label: &'static str,
    pub mouse_dpi_stage: u8,
    pub keyboard_profile_index: u8,
}

#[derive(Debug, Clone, Serialize)]
pub struct JointSceneResult {
    pub scene_id: String,
    pub mouse_result: String,
    pub keyboard_result: String,
}

pub fn resolve_scene(scene_id: &str) -> Option<JointSceneSpec> {
    match scene_id {
        "work" => Some(JointSceneSpec {
            id: "work",
            label: "办公打字档",
            mouse_dpi_stage: 1,       // Stage 2 (comfortable desktop DPI)
            keyboard_profile_index: 0, // Profile 1 (safe typing profile)
        }),
        "fps" => Some(JointSceneSpec {
            id: "fps",
            label: "FPS 竞技档",
            mouse_dpi_stage: 2,       // Stage 3 (gaming DPI)
            keyboard_profile_index: 1, // Profile 2 (low-actuation + RT gaming profile)
        }),
        _ => None,
    }
}

pub fn build_kb_64_packet(cmd: u8, len: u8, offset: u16, data: &[u8]) -> [u8; 64] {
    let mut pkt = [0u8; 64];
    pkt[0] = 0x55;
    pkt[1] = cmd;
    pkt[4] = len;
    pkt[5] = (offset & 0xFF) as u8;
    pkt[6] = ((offset >> 8) & 0xFF) as u8;
    for (i, &b) in data.iter().enumerate().take(56) {
        pkt[8 + i] = b;
    }
    pkt[3] = pkt[4..64].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
    pkt
}

pub fn is_valid_kb_reply(slice: &[u8], expected_cmd: u8) -> bool {
    if slice.len() < 8 || slice[0] != 0xAA || slice[1] != expected_cmd {
        return false;
    }
    let end = slice.len().min(64);
    let expected_sum: u8 = slice[4..end].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
    slice[3] == expected_sum
}

fn switch_keyboard_profile(app: &AppHandle, profile_index: u8) -> Result<String, String> {
    let hid_state = app.state::<HidBridgeState>();
    hid_state.run_sync(move |ctx| {
        let devices = ctx.list_devices()?;
        let Some(info) = devices.into_iter().find(|d| {
            is_mchose_glw_keyboard(d.vendor_id, d.product_id)
                && (d.interface_number == 1
                    || (d.usage_page == 0x0001 && d.usage == 0)
                    || (d.usage_page == 0xFF00 && d.usage == 1))
        }) else {
            return Ok("未连接迈从 glw 磁轴键盘（已跳过）".to_string());
        };

        ctx.with_device(&info.path, |dev| {
            // Read current profile table (0x04) so we preserve enabled count and order.
            // Loop while discarding any interleaved 0xA0 live-travel packets or stale replies.
            let req = build_kb_64_packet(CMD_KB_READ_PROFILES, 16, 0, &[]);
            let mut wire = [0u8; 65];
            wire[0] = 0x00;
            wire[1..65].copy_from_slice(&req);
            dev.write(&wire).map_err(|e| e.to_string())?;

            let mut rx = [0u8; 65];
            let deadline = Instant::now() + Duration::from_millis(600);
            let mut valid_reply: Option<[u8; 64]> = None;
            while Instant::now() < deadline {
                let n = dev.read_timeout(&mut rx, 60).map_err(|e| e.to_string())?;
                if n == 0 {
                    continue;
                }
                let slice = if n == 65 && rx[0] == 0 { &rx[1..65] } else { &rx[..n] };
                if slice.len() >= 14 && is_valid_kb_reply(slice, CMD_KB_READ_PROFILES) {
                    let mut buf = [0u8; 64];
                    let copy_len = slice.len().min(64);
                    buf[..copy_len].copy_from_slice(&slice[..copy_len]);
                    valid_reply = Some(buf);
                    break;
                }
            }

            let Some(reply) = valid_reply else {
                return Err("读取键盘 Profile 表超时（未收到合法 0xAA 0x04 响应，已中止写入以防数据损坏）".to_string());
            };

            let mut prof_data = [0u8; 6];
            prof_data[0] = profile_index.min(3);
            prof_data[1] = reply[9].clamp(1, 4);
            for i in 0..4 {
                prof_data[2 + i] = reply[10 + i].min(3);
            }

            let write_pkt = build_kb_64_packet(CMD_KB_WRITE_PROFILES, 6, 0, &prof_data);
            wire[1..65].copy_from_slice(&write_pkt);
            dev.write(&wire).map_err(|e| e.to_string())?;

            // Drain the matching 0xAA 0x0E ack so it never lingers for subsequent reads
            let ack_deadline = Instant::now() + Duration::from_millis(300);
            while Instant::now() < ack_deadline {
                let Ok(n) = dev.read_timeout(&mut rx, 50) else {
                    break;
                };
                if n == 0 {
                    continue;
                }
                let slice = if n == 65 && rx[0] == 0 { &rx[1..65] } else { &rx[..n] };
                if is_valid_kb_reply(slice, CMD_KB_WRITE_PROFILES) {
                    break;
                }
            }

            Ok(format!("已切换至 Profile {}", profile_index + 1))
        })
    })
}

pub fn scene_apply_sync(app: AppHandle, scene_id: String) -> Result<JointSceneResult, String> {
    let spec = resolve_scene(&scene_id)
        .ok_or_else(|| format!("Unknown joint scene id: {scene_id}"))?;
    apply_custom_targets(&app, spec.id, spec.mouse_dpi_stage, spec.keyboard_profile_index)
}

#[tauri::command]
pub async fn scene_apply(app: AppHandle, scene_id: String) -> Result<JointSceneResult, String> {
    tauri::async_runtime::spawn_blocking(move || scene_apply_sync(app, scene_id))
        .await
        .map_err(|e| format!("scene_apply task join error: {e}"))?
}

#[tauri::command]
pub async fn scene_apply_custom(
    app: AppHandle,
    scene_id: String,
    mouse_dpi_stage: u8,
    keyboard_profile_index: u8,
) -> Result<JointSceneResult, String> {
    validate_custom_scene_targets(mouse_dpi_stage, keyboard_profile_index)?;
    tauri::async_runtime::spawn_blocking(move || {
        apply_custom_targets(&app, &scene_id, mouse_dpi_stage, keyboard_profile_index)
    })
    .await
    .map_err(|e| format!("scene_apply_custom task join error: {e}"))?
}

pub fn validate_custom_scene_targets(mouse_dpi_stage: u8, keyboard_profile_index: u8) -> Result<(), String> {
    if mouse_dpi_stage > 5 {
        return Err(format!("mouse_dpi_stage out of bounds: {mouse_dpi_stage} (expected 0..5)"));
    }
    if keyboard_profile_index > 3 {
        return Err(format!(
            "keyboard_profile_index out of bounds: {keyboard_profile_index} (expected 0..3)"
        ));
    }
    Ok(())
}

fn apply_custom_targets(
    app: &AppHandle,
    scene_id: &str,
    mouse_dpi_stage: u8,
    keyboard_profile_index: u8,
) -> Result<JointSceneResult, String> {
    scene_apply_guarded(app, scene_id, mouse_dpi_stage, keyboard_profile_index, true, true)
}

/// Applies a joint scene while respecting per-device read-only safety locks.
pub fn scene_apply_guarded(
    app: &AppHandle,
    scene_id: &str,
    mouse_dpi_stage: u8,
    keyboard_profile_index: u8,
    allow_mouse_write: bool,
    allow_kb_write: bool,
) -> Result<JointSceneResult, String> {
    let mouse_result = if allow_mouse_write {
        match monitor::quick_switch_dpi_stage(app, mouse_dpi_stage) {
            Ok(()) => format!("鼠标已切换至 DPI 档位 {}", mouse_dpi_stage + 1),
            Err(e) => format!("鼠标未切换（{e}）"),
        }
    } else {
        "鼠标处于只读保护（已跳过）".to_string()
    };

    let keyboard_result = if allow_kb_write {
        match switch_keyboard_profile(app, keyboard_profile_index) {
            Ok(msg) => format!("键盘：{msg}"),
            Err(e) => format!("键盘未切换（{e}）"),
        }
    } else {
        "键盘处于只读保护（已跳过）".to_string()
    };

    Ok(JointSceneResult {
        scene_id: scene_id.to_string(),
        mouse_result,
        keyboard_result,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_builtin_work_and_fps_joint_scenes() {
        let work = resolve_scene("work").expect("work scene should exist");
        assert_eq!(work.mouse_dpi_stage, 1);
        assert_eq!(work.keyboard_profile_index, 0);

        let fps = resolve_scene("fps").expect("fps scene should exist");
        assert_eq!(fps.mouse_dpi_stage, 2);
        assert_eq!(fps.keyboard_profile_index, 1);

        assert!(resolve_scene("invalid").is_none());
    }

    #[test]
    fn builds_valid_64b_keyboard_packet_checksum() {
        let pkt = build_kb_64_packet(CMD_KB_WRITE_PROFILES, 6, 0, &[1, 4, 0, 1, 2, 3]);
        assert_eq!(pkt[0], 0x55);
        assert_eq!(pkt[1], CMD_KB_WRITE_PROFILES);
        let expected: u8 = pkt[4..64].iter().fold(0u8, |a, &b| a.wrapping_add(b));
        assert_eq!(pkt[3], expected);
    }

    #[test]
    fn validates_custom_scene_bounds() {
        assert!(validate_custom_scene_targets(0, 0).is_ok());
        assert!(validate_custom_scene_targets(5, 3).is_ok());
        assert!(validate_custom_scene_targets(6, 0).is_err());
        assert!(validate_custom_scene_targets(0, 4).is_err());
    }

    #[test]
    fn matches_30_glw_keyboards_without_matching_mice_or_qhw() {
        assert!(is_mchose_glw_keyboard(0x41E4, 0x2132)); // Ace 68 Air-III
        assert!(is_mchose_glw_keyboard(0x3837, 0x3024)); // Ace 68 V2
        assert!(is_mchose_glw_keyboard(0x3837, 0x300D)); // Mix 87 III
        assert!(!is_mchose_glw_keyboard(0x3837, 0x100A)); // A7 V2 Pro Mouse
        assert!(!is_mchose_glw_keyboard(0x3837, 0x4018)); // A7 V2 Pro Wired Mouse
        assert!(!is_mchose_glw_keyboard(0x3837, 0x2025)); // G98 V3 (qhw)
        assert!(!is_mchose_glw_keyboard(0x3837, 0x2023)); // K87 V3 (qhw)
    }

    #[test]
    fn validates_kb_64_reply_and_rejects_travel_or_corrupted_frames() {
        // 1. Live travel 0xA0 report must NEVER be mistaken for 0x04 profile table
        let mut travel = [0u8; 64];
        travel[0] = 0xA0;
        travel[1] = 0x10;
        travel[7] = 0x1A;
        assert!(!is_valid_kb_reply(&travel, CMD_KB_READ_PROFILES));

        // 2. Valid 0xAA 0x04 reply passes checksum & cmd match
        let mut valid = build_kb_64_packet(CMD_KB_READ_PROFILES, 6, 0, &[0, 4, 0, 1, 2, 3]);
        valid[0] = 0xAA;
        assert!(is_valid_kb_reply(&valid, CMD_KB_READ_PROFILES));
        assert!(!is_valid_kb_reply(&valid, CMD_KB_WRITE_PROFILES));

        // 3. Corrupted checksum must be rejected
        valid[3] = valid[3].wrapping_add(1);
        assert!(!is_valid_kb_reply(&valid, CMD_KB_READ_PROFILES));
    }
}
