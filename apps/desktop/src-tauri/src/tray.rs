use crate::monitor;
use crate::scenes;
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};
use tauri_plugin_autostart::ManagerExt;

pub const MAIN_TRAY_ID: &str = "pulsehid-tray";
const TRAY_TEMPLATE_PNG: &[u8] = include_bytes!("../icons/tray-template.png");

pub fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let status_item = MenuItem::with_id(app, "status", "状态：正在检测设备...", false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;

    // Joint Mouse + Keyboard scene switcher submenu
    let scene_work = MenuItem::with_id(app, "scene-work", "💼 办公打字档（鼠标档位2 + 键盘 Profile 1）", true, None::<&str>)?;
    let scene_fps = MenuItem::with_id(app, "scene-fps", "🎯 FPS 竞技档（鼠标档位3 + 键盘 Profile 2）", true, None::<&str>)?;
    let scene_submenu = Submenu::with_id_and_items(
        app,
        "scene-menu",
        "键鼠联合场景切换",
        true,
        &[&scene_work, &scene_fps],
    )?;

    let dpi_items = [
        MenuItem::with_id(app, "dpi-0", "档位 1", true, None::<&str>)?,
        MenuItem::with_id(app, "dpi-1", "档位 2", true, None::<&str>)?,
        MenuItem::with_id(app, "dpi-2", "档位 3", true, None::<&str>)?,
        MenuItem::with_id(app, "dpi-3", "档位 4", true, None::<&str>)?,
        MenuItem::with_id(app, "dpi-4", "档位 5", true, None::<&str>)?,
        MenuItem::with_id(app, "dpi-5", "档位 6", true, None::<&str>)?,
    ];
    let dpi_refs: Vec<&dyn tauri::menu::IsMenuItem<_>> =
        dpi_items.iter().map(|i| i as &dyn tauri::menu::IsMenuItem<_>).collect();
    let dpi_submenu = Submenu::with_id_and_items(app, "dpi-menu", "快捷切换鼠标 DPI 档位", true, &dpi_refs)?;

    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let autostart_item = CheckMenuItem::with_id(
        app,
        "autostart",
        "登录时自动启动",
        true,
        autostart_enabled,
        None::<&str>,
    )?;

    let sep2 = PredefinedMenuItem::separator(app)?;
    let show_item = MenuItem::with_id(app, "show", "打开 PulseHID", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &status_item,
            &sep1,
            &scene_submenu,
            &dpi_submenu,
            &autostart_item,
            &sep2,
            &show_item,
            &quit_item,
        ],
    )?;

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
            if let Some(scene_id) = id.strip_prefix("scene-") {
                let app_clone = app.clone();
                let owned_id = scene_id.to_string();
                std::thread::spawn(move || {
                    let _ = scenes::scene_apply_sync(app_clone, owned_id);
                });
                return;
            }
            if let Some(stage_str) = id.strip_prefix("dpi-") {
                if let Ok(stage_idx) = stage_str.parse::<u8>() {
                    let app_clone = app.clone();
                    std::thread::spawn(move || {
                        let _ = monitor::quick_switch_dpi_stage(&app_clone, stage_idx);
                    });
                }
                return;
            }
            match id {
                "autostart" => {
                    let mgr = app.autolaunch();
                    let next = !mgr.is_enabled().unwrap_or(false);
                    if next {
                        let _ = mgr.enable();
                    } else {
                        let _ = mgr.disable();
                    }
                }
                "show" => {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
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
    if let Some(tray) = app.tray_by_id(MAIN_TRAY_ID) {
        let _ = tray.set_title(Some(title));
        let tooltip = match percent {
            Some(p) => format!("{device_name} · {p}% ({link_state})"),
            None => device_name.to_string(),
        };
        let _ = tray.set_tooltip(Some(&tooltip));
    }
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
    apply_tray_status(&app, &title, &label, percent, "hid");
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
    mgr.is_enabled().map_err(|e| e.to_string())
}
