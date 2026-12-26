#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app_watcher;
mod bluetooth;
mod hid_bridge;
mod monitor;
mod pointer_ergo;
mod scenes;
mod tray;

use app_watcher::AutoSceneState;
use hid_bridge::HidBridgeState;
use monitor::MonitorState;
use pointer_ergo::PointerErgoState;
use tauri::{Emitter, Manager, Theme, WebviewWindow, WindowEvent};
use tray::TraySyncState;

#[tauri::command]
fn window_set_theme(window: WebviewWindow, mode: String) -> Result<(), String> {
    let target = match mode.as_str() {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        _ => None, // Follow macOS system appearance
    };
    window.set_theme(target).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_notification::init())
        .manage(HidBridgeState::default())
        .manage(MonitorState::default())
        .manage(AutoSceneState::default())
        .manage(PointerErgoState::default())
        .manage(TraySyncState::default())
        .setup(|app| {
            tray::setup_tray(app)?;
            monitor::spawn_background_monitor(app.handle().clone());
            app_watcher::spawn_app_watcher(app.handle().clone());
            hid_bridge::spawn_topology_watcher(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep app running quietly in macOS menu bar when user closes the main window,
            // and stop any live keyboard travel telemetry / generic input streams immediately.
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let bridge = window.state::<HidBridgeState>();
                    bridge.stop_travel_stream();
                    bridge.stop_all_input_streams();
                    let _ = window.emit("window-will-hide", ());
                    let _ = window.hide();
                    api.prevent_close();
                }
                WindowEvent::Focused(true) => {
                    let _ = window.emit("window-did-show", ());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            window_set_theme,
            hid_bridge::hid_list_devices,
            hid_bridge::hid_open_device,
            hid_bridge::hid_close_device,
            hid_bridge::hid_get_report_descriptor,
            hid_bridge::hid_send_feature_report,
            hid_bridge::hid_get_feature_report,
            hid_bridge::hid_feature_transact,
            hid_bridge::hid_send_output_report,
            hid_bridge::hid_read_input_report,
            hid_bridge::hid_start_input_stream,
            hid_bridge::hid_stop_input_stream,
            hid_bridge::hid_start_kb_travel_stream,
            hid_bridge::hid_stop_kb_travel_stream,
            bluetooth::bt_list_batteries,
            monitor::monitor_get_telemetry,
            scenes::scene_apply,
            scenes::scene_apply_custom,
            app_watcher::macos_list_running_apps,
            app_watcher::macos_get_frontmost_app,
            app_watcher::auto_scene_set_config,
            pointer_ergo::macos_pointer_get_status,
            pointer_ergo::macos_pointer_set_config,
            pointer_ergo::macos_pointer_request_accessibility,
            pointer_ergo::macos_pointer_restore_default,
            tray::tray_sync_menu,
            tray::tray_update_battery,
            tray::autostart_get_enabled,
            tray::autostart_set_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PulseHID");
}
