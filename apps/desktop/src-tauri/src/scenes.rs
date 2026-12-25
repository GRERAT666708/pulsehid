use crate::hid_bridge::HidBridgeState;
use crate::monitor;
use hidapi::HidApi;
use serde::Serialize;
use tauri::{AppHandle, Manager};

const VID_KB_41E4: u16 = 0x41E4;
const CMD_KB_READ_PROFILES: u8 = 0x04;
const CMD_KB_WRITE_PROFILES: u8 = 0x0E;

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

fn switch_keyboard_profile(app: &AppHandle, profile_index: u8) -> Result<String, String> {
    let hid_state = app.state::<HidBridgeState>();
    let _guard = hid_state.lock_io()?;
    let api = HidApi::new().map_err(|e| e.to_string())?;
    let Some(info) = api
        .device_list()
        .find(|d| d.vendor_id() == VID_KB_41E4 && (d.interface_number() == 1 || d.usage() == 0))
    else {
        return Ok("未连接 0x41E4 磁轴键盘（已跳过）".to_string());
    };
    let dev = info.open_device(&api).map_err(|e| e.to_string())?;

    // Read current profile table (0x04) so we preserve enabled count and order
    let req = build_kb_64_packet(CMD_KB_READ_PROFILES, 16, 0, &[]);
    let mut wire = [0u8; 65];
    wire[0] = 0x00;
    wire[1..65].copy_from_slice(&req);
    dev.write(&wire).map_err(|e| e.to_string())?;

    let mut rx = [0u8; 65];
    let n = dev.read_timeout(&mut rx, 500).map_err(|e| e.to_string())?;
    if n < 14 {
        return Err("读取键盘 Profile 表超时".to_string());
    }
    let slice = if n == 65 && rx[0] == 0 { &rx[1..65] } else { &rx[..n] };
    let mut prof_data = [0u8; 6];
    prof_data[0] = profile_index.min(3);
    prof_data[1] = (*slice.get(9).unwrap_or(&4)).clamp(1, 4);
    for i in 0..4 {
        prof_data[2 + i] = *slice.get(10 + i).unwrap_or(&(i as u8));
    }

    let write_pkt = build_kb_64_packet(CMD_KB_WRITE_PROFILES, 6, 0, &prof_data);
    wire[1..65].copy_from_slice(&write_pkt);
    dev.write(&wire).map_err(|e| e.to_string())?;
    let _ = dev.read_timeout(&mut rx, 300);

    Ok(format!("已切换至 Profile {}", profile_index + 1))
}

#[tauri::command]
pub fn scene_apply(app: AppHandle, scene_id: String) -> Result<JointSceneResult, String> {
    let spec = resolve_scene(&scene_id)
        .ok_or_else(|| format!("Unknown joint scene id: {scene_id}"))?;
    apply_custom_targets(&app, spec.id, spec.mouse_dpi_stage, spec.keyboard_profile_index)
}

#[tauri::command]
pub fn scene_apply_custom(
    app: AppHandle,
    scene_id: String,
    mouse_dpi_stage: u8,
    keyboard_profile_index: u8,
) -> Result<JointSceneResult, String> {
    validate_custom_scene_targets(mouse_dpi_stage, keyboard_profile_index)?;
    apply_custom_targets(&app, &scene_id, mouse_dpi_stage, keyboard_profile_index)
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
    let mouse_result = match monitor::quick_switch_dpi_stage(app, mouse_dpi_stage) {
        Ok(()) => format!("鼠标已切换至 DPI 档位 {}", mouse_dpi_stage + 1),
        Err(e) => format!("鼠标未切换（{e}）"),
    };

    let keyboard_result = match switch_keyboard_profile(app, keyboard_profile_index) {
        Ok(msg) => format!("键盘：{msg}"),
        Err(e) => format!("键盘未切换（{e}）"),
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
}
