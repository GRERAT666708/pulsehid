use crate::monitor;
use crate::pointer_ergo;
use crate::scenes;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
use tauri_plugin_autostart::ManagerExt;

pub const MAIN_TRAY_ID: &str = "pulsehid-tray";
const TRAY_TEMPLATE_PNG: &[u8] = include_bytes!("../icons/tray-template.png");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraySceneItem {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub mouse_dpi_stage: u8,
    pub keyboard_profile_index: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraySyncPayload {
    #[serde(default = "default_locale")]
    pub locale: String,
    pub read_only: bool,
    pub allow_mouse_write: bool,
    pub allow_kb_write: bool,
    pub scenes: Vec<TraySceneItem>,
    pub active_scene_id: Option<String>,
    pub dpi_stages: Vec<u32>,
    pub active_dpi_stage: Option<u8>,
    pub disable_pointer_accel: bool,
    pub reverse_mouse_wheel: bool,
    pub accessibility_granted: bool,
}

fn default_locale() -> String {
    "en".to_string()
}

#[derive(Debug, Clone, Serialize)]
pub struct TrayHardwareChangedEvent {
    pub kind: String,
    pub scene_id: Option<String>,
    pub mouse_dpi_stage: Option<u8>,
    pub keyboard_profile_index: Option<u8>,
}

#[derive(Debug, Clone)]
pub struct TraySyncInner {
    pub locale: String,
    pub device_name: String,
    pub percent: Option<u8>,
    pub link_state: String,
    pub read_only: bool,
    pub allow_mouse_write: bool,
    pub allow_kb_write: bool,
    pub scenes: Vec<TraySceneItem>,
    pub active_scene_id: Option<String>,
    pub dpi_stages: Vec<u32>,
    pub active_dpi_stage: Option<u8>,
    pub disable_pointer_accel: bool,
    pub reverse_mouse_wheel: bool,
    pub accessibility_granted: bool,
}

impl Default for TraySyncInner {
    fn default() -> Self {
        Self {
            locale: "en".to_string(),
            device_name: "Scanning devices...".to_string(),
            percent: None,
            link_state: "disconnected".to_string(),
            read_only: false,
            allow_mouse_write: true,
            allow_kb_write: true,
            scenes: vec![
                TraySceneItem {
                    id: "work".to_string(),
                    name: "Office / Typing".to_string(),
                    icon: "💼".to_string(),
                    mouse_dpi_stage: 1,
                    keyboard_profile_index: 0,
                },
                TraySceneItem {
                    id: "fps".to_string(),
                    name: "FPS Competitive".to_string(),
                    icon: "🎯".to_string(),
                    mouse_dpi_stage: 2,
                    keyboard_profile_index: 1,
                },
            ],
            active_scene_id: None,
            dpi_stages: vec![400, 800, 1600, 3200, 6400],
            active_dpi_stage: None,
            disable_pointer_accel: false,
            reverse_mouse_wheel: false,
            accessibility_granted: false,
        }
    }
}

pub struct TraySyncState {
    pub inner: Mutex<TraySyncInner>,
}

impl Default for TraySyncState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(TraySyncInner::default()),
        }
    }
}

pub fn is_en_locale(app: &AppHandle) -> bool {
    let state = app.state::<TraySyncState>();
    let ok = state
        .inner
        .lock()
        .map(|g| g.locale != "zh")
        .unwrap_or(true);
    ok
}

pub fn format_tray_status_line(inner: &TraySyncInner) -> String {
    let is_en = inner.locale != "zh";
    let base = if is_en {
        match (inner.percent, inner.link_state.as_str()) {
            (Some(p), "wired") => format!("{} · {}% (USB-C Wired)", inner.device_name, p),
            (Some(p), "sleeping") => format!("{} · {}% (Sleeping)", inner.device_name, p),
            (Some(p), "bluetooth") => format!("{} · {}% (Bluetooth)", inner.device_name, p),
            (Some(p), _) => format!("{} · {}% (2.4G Online)", inner.device_name, p),
            (None, _) => {
                if inner.device_name == "未连接兼容外设" {
                    "Status: No compatible device".to_string()
                } else {
                    format!("Status: {}", inner.device_name)
                }
            }
        }
    } else {
        match (inner.percent, inner.link_state.as_str()) {
            (Some(p), "wired") => format!("{} · {}% (USB-C 有线)", inner.device_name, p),
            (Some(p), "sleeping") => format!("{} · {}% (休眠缓存)", inner.device_name, p),
            (Some(p), "bluetooth") => format!("{} · {}% (蓝牙)", inner.device_name, p),
            (Some(p), _) => format!("{} · {}% (2.4G 在线)", inner.device_name, p),
            (None, _) => {
                if inner.device_name == "Scanning devices..." {
                    "状态：正在检测设备...".to_string()
                } else {
                    format!("状态：{}", inner.device_name)
                }
            }
        }
    };
    if inner.read_only {
        if is_en {
            format!("{base} · 🔒 Read-Only")
        } else {
            format!("{base} · 🔒 只读")
        }
    } else {
        base
    }
}

fn build_tray_menu(app: &AppHandle, inner: &TraySyncInner) -> tauri::Result<Menu<tauri::Wry>> {
    let is_en = inner.locale != "zh";
    let status_text = format_tray_status_line(inner);
    let status_item = MenuItem::with_id(app, "status", status_text, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;

    // 1. Dynamic Joint Scene Submenu
    let scene_enabled = !inner.read_only && (inner.allow_mouse_write || inner.allow_kb_write);
    let mut scene_items = Vec::new();
    for (idx, sc) in inner.scenes.iter().enumerate() {
        let label = if is_en {
            format!(
                "{} {} (Mouse S{} · KB P{})",
                sc.icon,
                sc.name,
                sc.mouse_dpi_stage + 1,
                sc.keyboard_profile_index + 1
            )
        } else {
            format!(
                "{} {}（鼠档 {} · 键 P{}）",
                sc.icon,
                sc.name,
                sc.mouse_dpi_stage + 1,
                sc.keyboard_profile_index + 1
            )
        };
        let checked = inner.active_scene_id.as_deref() == Some(sc.id.as_str());
        scene_items.push(CheckMenuItem::with_id(
            app,
            format!("scene-idx-{idx}"),
            label,
            scene_enabled,
            checked,
            None::<&str>,
        )?);
    }
    let scene_refs: Vec<&dyn tauri::menu::IsMenuItem<_>> = scene_items
        .iter()
        .map(|i| i as &dyn tauri::menu::IsMenuItem<_>)
        .collect();
    let scene_title = match (is_en, inner.read_only) {
        (true, true) => "Joint Scenes (Read-Only Locked)",
        (true, false) => "Joint Scenes",
        (false, true) => "键鼠联合场景切换（已只读锁定）",
        (false, false) => "键鼠联合场景切换",
    };
    let scene_submenu = Submenu::with_id_and_items(app, "scene-menu", scene_title, true, &scene_refs)?;

    // 2. Dynamic Mouse DPI Stage Submenu with real DPI values & checkmark
    let dpi_enabled = !inner.read_only && inner.allow_mouse_write;
    let stage_count = inner.dpi_stages.len().clamp(1, 6);
    let mut dpi_items = Vec::new();
    for idx in 0..stage_count {
        let val = inner.dpi_stages.get(idx).copied();
        let label = if is_en {
            match val {
                Some(dpi) if dpi > 0 => format!("Stage {} · {} DPI", idx + 1, dpi),
                _ => format!("Stage {}", idx + 1),
            }
        } else {
            match val {
                Some(dpi) if dpi > 0 => format!("档位 {} · {} DPI", idx + 1, dpi),
                _ => format!("档位 {}", idx + 1),
            }
        };
        let checked = inner.active_dpi_stage == Some(idx as u8);
        dpi_items.push(CheckMenuItem::with_id(
            app,
            format!("dpi-{idx}"),
            label,
            dpi_enabled,
            checked,
            None::<&str>,
        )?);
    }
    let dpi_refs: Vec<&dyn tauri::menu::IsMenuItem<_>> = dpi_items
        .iter()
        .map(|i| i as &dyn tauri::menu::IsMenuItem<_>)
        .collect();
    let dpi_title = match (is_en, inner.read_only) {
        (true, true) => "Mouse DPI Stage (Read-Only Locked)",
        (true, false) => "Mouse DPI Stage",
        (false, true) => "快捷切换鼠标 DPI（已只读锁定）",
        (false, false) => "快捷切换鼠标 DPI 档位",
    };
    let dpi_submenu = Submenu::with_id_and_items(app, "dpi-menu", dpi_title, true, &dpi_refs)?;

    let sep_ergo = PredefinedMenuItem::separator(app)?;
    let accel_item = CheckMenuItem::with_id(
        app,
        "tray-toggle-accel",
        if is_en {
            "Disable Pointer Acceleration (1:1 Linear)"
        } else {
            "禁用鼠标加速（1:1 线性）"
        },
        true,
        inner.disable_pointer_accel,
        None::<&str>,
    )?;
    let wheel_label = match (is_en, inner.accessibility_granted) {
        (true, true) => "Reverse Mouse Wheel Only",
        (true, false) => "Reverse Mouse Wheel (Needs Accessibility)",
        (false, true) => "独立鼠标滚轮反转",
        (false, false) => "独立鼠标滚轮反转（需辅助功能权限）",
    };
    let wheel_item = CheckMenuItem::with_id(
        app,
        "tray-toggle-wheel",
        wheel_label,
        true,
        inner.reverse_mouse_wheel,
        None::<&str>,
    )?;

    let sep2 = PredefinedMenuItem::separator(app)?;
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let autostart_item = CheckMenuItem::with_id(
        app,
        "autostart",
        if is_en { "Launch at Login" } else { "登录时自动启动" },
        true,
        autostart_enabled,
        None::<&str>,
    )?;
    let show_item = MenuItem::with_id(
        app,
        "show",
        if is_en { "Open PulseHID" } else { "打开 PulseHID" },
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(
        app,
        "quit",
        if is_en { "Quit" } else { "退出" },
        true,
        None::<&str>,
    )?;

    Menu::with_items(
        app,
        &[
            &status_item,
            &sep1,
            &scene_submenu,
            &dpi_submenu,
            &sep_ergo,
            &accel_item,
            &wheel_item,
            &sep2,
            &autostart_item,
            &show_item,
            &quit_item,
        ],
    )
}

pub fn rebuild_tray_menu(app: &AppHandle) {
    let snapshot = {
        let state = app.state::<TraySyncState>();
        let Ok(guard) = state.inner.lock() else {
            return;
        };
        guard.clone()
    };
    if let Some(tray) = app.tray_by_id(MAIN_TRAY_ID) {
        if let Ok(menu) = build_tray_menu(app, &snapshot) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

pub fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let initial = {
        let state = app.state::<TraySyncState>();
        state.inner.lock().map(|g| g.clone()).unwrap_or_default()
    };
    let menu = build_tray_menu(app.handle(), &initial)?;

    let mut builder = TrayIconBuilder::with_id(MAIN_TRAY_ID)
        .title("")
        .tooltip("PulseHID")
        .menu(&menu);
    if let Ok(icon) = Image::from_bytes(TRAY_TEMPLATE_PNG) {
        builder = builder.icon_templated(icon);
    }
    builder
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();

            if let Some(idx_str) = id.strip_prefix("scene-idx-") {
                if let Ok(idx) = idx_str.parse::<usize>() {
                    let action = {
                        let state = app.state::<TraySyncState>();
                        let Ok(mut guard) = state.inner.lock() else {
                            return;
                        };
                        if guard.read_only {
                            return;
                        }
                        guard.scenes.get(idx).cloned().map(|sc| {
                            guard.active_scene_id = Some(sc.id.clone());
                            guard.active_dpi_stage = Some(sc.mouse_dpi_stage);
                            (sc, guard.allow_mouse_write, guard.allow_kb_write)
                        })
                    };
                    if let Some((sc, allow_m, allow_k)) = action {
                        let app_clone = app.clone();
                        std::thread::spawn(move || {
                            let _ = scenes::scene_apply_guarded(
                                &app_clone,
                                &sc.id,
                                sc.mouse_dpi_stage,
                                sc.keyboard_profile_index,
                                allow_m,
                                allow_k,
                            );
                            let _ = app_clone.emit(
                                "tray-hardware-changed",
                                TrayHardwareChangedEvent {
                                    kind: "scene".to_string(),
                                    scene_id: Some(sc.id),
                                    mouse_dpi_stage: Some(sc.mouse_dpi_stage),
                                    keyboard_profile_index: Some(sc.keyboard_profile_index),
                                },
                            );
                            rebuild_tray_menu(&app_clone);
                        });
                    }
                }
                return;
            }

            if let Some(stage_str) = id.strip_prefix("dpi-") {
                if let Ok(stage_idx) = stage_str.parse::<u8>() {
                    let allowed = {
                        let state = app.state::<TraySyncState>();
                        let Ok(mut guard) = state.inner.lock() else {
                            return;
                        };
                        if guard.read_only || !guard.allow_mouse_write {
                            false
                        } else {
                            guard.active_dpi_stage = Some(stage_idx);
                            true
                        }
                    };
                    if allowed {
                        let app_clone = app.clone();
                        std::thread::spawn(move || {
                            if monitor::quick_switch_dpi_stage(&app_clone, stage_idx).is_ok() {
                                let _ = app_clone.emit(
                                    "tray-hardware-changed",
                                    TrayHardwareChangedEvent {
                                        kind: "dpi".to_string(),
                                        scene_id: None,
                                        mouse_dpi_stage: Some(stage_idx),
                                        keyboard_profile_index: None,
                                    },
                                );
                            }
                            rebuild_tray_menu(&app_clone);
                        });
                    }
                }
                return;
            }

            match id {
                "tray-toggle-accel" => {
                    let app_clone = app.clone();
                    std::thread::spawn(move || {
                        if let Ok(st) = pointer_ergo::toggle_pointer_accel_from_tray(&app_clone) {
                            let state = app_clone.state::<TraySyncState>();
                            if let Ok(mut g) = state.inner.lock() {
                                g.disable_pointer_accel = st.config.disable_pointer_accel;
                            };
                        }
                        rebuild_tray_menu(&app_clone);
                    });
                }
                "tray-toggle-wheel" => {
                    let app_clone = app.clone();
                    std::thread::spawn(move || {
                        if let Ok(st) = pointer_ergo::toggle_mouse_wheel_from_tray(&app_clone) {
                            let state = app_clone.state::<TraySyncState>();
                            if let Ok(mut g) = state.inner.lock() {
                                g.reverse_mouse_wheel = st.config.reverse_mouse_wheel;
                                g.accessibility_granted = st.accessibility_granted;
                            };
                        }
                        rebuild_tray_menu(&app_clone);
                    });
                }
                "autostart" => {
                    let mgr = app.autolaunch();
                    let next = !mgr.is_enabled().unwrap_or(false);
                    if next {
                        let _ = mgr.enable();
                    } else {
                        let _ = mgr.disable();
                    }
                    rebuild_tray_menu(app);
                }
                "show" => {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
                        let _ = window.emit("window-did-show", ());
                    }
                }
                "quit" => {
                    let bridge = app.state::<crate::hid_bridge::HidBridgeState>();
                    bridge.stop_travel_stream();
                    bridge.stop_all_input_streams();
                    app.exit(0);
                }
                _ => {}
            }
        })
        .build(app)?;

    Ok(())
}

pub fn apply_tray_status(
    app: &AppHandle,
    title: &str,
    device_name: &str,
    percent: Option<u8>,
    link_state: &str,
) {
    {
        let state = app.state::<TraySyncState>();
        if let Ok(mut guard) = state.inner.lock() {
            guard.device_name = device_name.to_string();
            guard.percent = percent;
            guard.link_state = link_state.to_string();
        };
    }
    if let Some(tray) = app.tray_by_id(MAIN_TRAY_ID) {
        let _ = tray.set_title(Some(title));
        let tooltip = match percent {
            Some(p) => format!("{device_name} · {p}% ({link_state})"),
            None => device_name.to_string(),
        };
        let _ = tray.set_tooltip(Some(&tooltip));
    }
    rebuild_tray_menu(app);
}

#[tauri::command]
pub fn tray_sync_menu(app: AppHandle, payload: TraySyncPayload) -> Result<(), String> {
    {
        let state = app.state::<TraySyncState>();
        let mut guard = state.inner.lock().map_err(|e| e.to_string())?;
        guard.locale = if payload.locale == "zh" {
            "zh".to_string()
        } else {
            "en".to_string()
        };
        guard.read_only = payload.read_only;
        guard.allow_mouse_write = payload.allow_mouse_write;
        guard.allow_kb_write = payload.allow_kb_write;
        if !payload.scenes.is_empty() {
            guard.scenes = payload.scenes;
        }
        guard.active_scene_id = payload.active_scene_id;
        if !payload.dpi_stages.is_empty() {
            guard.dpi_stages = payload.dpi_stages;
        }
        guard.active_dpi_stage = payload.active_dpi_stage;
        guard.disable_pointer_accel = payload.disable_pointer_accel;
        guard.reverse_mouse_wheel = payload.reverse_mouse_wheel;
        guard.accessibility_granted = payload.accessibility_granted;
    }
    rebuild_tray_menu(&app);
    Ok(())
}

#[tauri::command]
pub fn tray_update_battery(
    app: AppHandle,
    label: String,
    percent: Option<u8>,
) -> Result<(), String> {
    if let Some(p) = percent {
        if p > 0 {
            monitor::seed_external_battery(&app, &label, p, false);
        }
    }
    let title = match percent {
        Some(p) if p > 0 => format!(" {p}%"),
        _ => String::new(),
    };
    apply_tray_status(&app, &title, &label, percent, "online");
    Ok(())
}

#[tauri::command]
pub fn autostart_get_enabled(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn autostart_set_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable().map_err(|e| e.to_string())?;
    } else {
        mgr.disable().map_err(|e| e.to_string())?;
    }
    rebuild_tray_menu(&app);
    mgr.is_enabled().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_live_tray_status_lines_in_both_english_and_chinese() {
        let mut inner = TraySyncInner::default();
        inner.device_name = "MCHOSE A7 V3 Pro".to_string();
        inner.percent = Some(84);
        inner.link_state = "online".to_string();

        // English mode
        inner.locale = "en".to_string();
        inner.read_only = false;
        assert_eq!(format_tray_status_line(&inner), "MCHOSE A7 V3 Pro · 84% (2.4G Online)");
        inner.read_only = true;
        assert_eq!(
            format_tray_status_line(&inner),
            "MCHOSE A7 V3 Pro · 84% (2.4G Online) · 🔒 Read-Only"
        );

        // Chinese mode
        inner.locale = "zh".to_string();
        assert_eq!(
            format_tray_status_line(&inner),
            "MCHOSE A7 V3 Pro · 84% (2.4G 在线) · 🔒 只读"
        );
        inner.link_state = "wired".to_string();
        inner.read_only = false;
        assert_eq!(format_tray_status_line(&inner), "MCHOSE A7 V3 Pro · 84% (USB-C 有线)");
    }
}
