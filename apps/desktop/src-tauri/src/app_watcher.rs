use crate::pointer_ergo;
use crate::scenes;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RunningAppInfo {
    pub bundle_id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppSceneRule {
    pub id: String,
    pub bundle_id: String,
    pub app_name: String,
    pub scene_id: String,
    pub mouse_dpi_stage: u8,
    pub keyboard_profile_index: u8,
    #[serde(default)]
    pub disable_pointer_accel: Option<bool>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AutoSceneConfig {
    pub enabled: bool,
    pub default_scene_id: Option<String>,
    pub default_mouse_dpi_stage: Option<u8>,
    pub default_keyboard_profile_index: Option<u8>,
    #[serde(default)]
    pub default_disable_pointer_accel: Option<bool>,
    pub rules: Vec<AppSceneRule>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FrontmostAppEvent {
    pub bundle_id: String,
    pub name: String,
    pub matched_scene_id: Option<String>,
    pub mouse_dpi_stage: Option<u8>,
    pub keyboard_profile_index: Option<u8>,
    pub accel_override: Option<bool>,
    pub applied_in_backend: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedAutoTarget {
    pub scene_id: String,
    pub mouse_dpi_stage: u8,
    pub keyboard_profile_index: u8,
    pub disable_pointer_accel: Option<bool>,
}

#[derive(Debug, Default)]
pub struct AutoSceneRuntime {
    pub config: AutoSceneConfig,
    pub allow_mouse_write: bool,
    pub allow_kb_write: bool,
    pub last_applied_scene_id: Option<String>,
    pub last_frontmost: Option<RunningAppInfo>,
}

pub struct AutoSceneState {
    pub runtime: Mutex<AutoSceneRuntime>,
}

impl Default for AutoSceneState {
    fn default() -> Self {
        Self {
            runtime: Mutex::new(AutoSceneRuntime::default()),
        }
    }
}

/// Resolves which scene should be active for a given macOS frontmost bundle_id.
pub fn resolve_target_for_bundle(
    config: &AutoSceneConfig,
    bundle_id: &str,
) -> Option<ResolvedAutoTarget> {
    if !config.enabled {
        return None;
    }
    if let Some(rule) = config
        .rules
        .iter()
        .find(|r| r.enabled && r.bundle_id.eq_ignore_ascii_case(bundle_id))
    {
        return Some(ResolvedAutoTarget {
            scene_id: rule.scene_id.clone(),
            mouse_dpi_stage: rule.mouse_dpi_stage,
            keyboard_profile_index: rule.keyboard_profile_index,
            disable_pointer_accel: rule.disable_pointer_accel,
        });
    }
    if let (Some(def_id), Some(m_stage), Some(k_prof)) = (
        &config.default_scene_id,
        config.default_mouse_dpi_stage,
        config.default_keyboard_profile_index,
    ) {
        return Some(ResolvedAutoTarget {
            scene_id: def_id.clone(),
            mouse_dpi_stage: m_stage,
            keyboard_profile_index: k_prof,
            disable_pointer_accel: config.default_disable_pointer_accel,
        });
    }
    None
}

/// Tracks foreground app stability so fast Cmd+Tab switches (< debounce_ms) never trigger hardware writes.
#[derive(Debug)]
pub struct ForegroundDebouncer {
    pending_bundle: Option<String>,
    pending_since: Option<Instant>,
    stable_bundle: Option<String>,
    debounce_duration: Duration,
}

impl ForegroundDebouncer {
    pub fn new(debounce_ms: u64) -> Self {
        Self {
            pending_bundle: None,
            pending_since: None,
            stable_bundle: None,
            debounce_duration: Duration::from_millis(debounce_ms),
        }
    }

    /// Feeds the currently observed bundle_id at time `now`.
    /// Returns `Some(bundle_id)` once when a new app has remained frontmost for >= debounce_duration.
    pub fn observe(&mut self, bundle_id: &str, now: Instant) -> Option<String> {
        if self.stable_bundle.as_deref() == Some(bundle_id) {
            self.pending_bundle = None;
            self.pending_since = None;
            return None;
        }
        if self.pending_bundle.as_deref() != Some(bundle_id) {
            self.pending_bundle = Some(bundle_id.to_string());
            self.pending_since = Some(now);
            return None;
        }
        if let Some(since) = self.pending_since {
            if now.duration_since(since) >= self.debounce_duration {
                self.stable_bundle = Some(bundle_id.to_string());
                self.pending_bundle = None;
                self.pending_since = None;
                return Some(bundle_id.to_string());
            }
        }
        None
    }
}

#[cfg(target_os = "macos")]
fn query_macos_frontmost_app() -> Option<RunningAppInfo> {
    use objc2_app_kit::NSWorkspace;
    let ws = NSWorkspace::sharedWorkspace();
    let app = ws.frontmostApplication()?;
    let bundle_id = app.bundleIdentifier()?.to_string();
    let name = app
        .localizedName()
        .map(|s| s.to_string())
        .unwrap_or_else(|| bundle_id.clone());
    Some(RunningAppInfo { bundle_id, name })
}

#[cfg(not(target_os = "macos"))]
fn query_macos_frontmost_app() -> Option<RunningAppInfo> {
    None
}

#[cfg(target_os = "macos")]
fn query_macos_running_apps() -> Vec<RunningAppInfo> {
    use objc2_app_kit::{NSApplicationActivationPolicy, NSWorkspace};
    let ws = NSWorkspace::sharedWorkspace();
    let apps = ws.runningApplications();
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for app in apps.iter() {
        if app.activationPolicy() != NSApplicationActivationPolicy::Regular {
            continue;
        }
        let Some(bundle) = app.bundleIdentifier() else {
            continue;
        };
        let bundle_id = bundle.to_string();
        if bundle_id.is_empty() || !seen.insert(bundle_id.clone()) {
            continue;
        }
        let name = app
            .localizedName()
            .map(|s| s.to_string())
            .unwrap_or_else(|| bundle_id.clone());
        out.push(RunningAppInfo { bundle_id, name });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

#[cfg(not(target_os = "macos"))]
fn query_macos_running_apps() -> Vec<RunningAppInfo> {
    Vec::new()
}

pub fn spawn_app_watcher(app: AppHandle) {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        return;
    }

    #[cfg(target_os = "macos")]
    thread::spawn(move || {
        // 300ms debounce prevents accidental triggers during fast Cmd+Tab switching.
        let mut debouncer = ForegroundDebouncer::new(300);

        loop {
            thread::sleep(Duration::from_millis(200));
            let Some(current) = query_macos_frontmost_app() else {
                continue;
            };

            let Some(_stable_bundle) = debouncer.observe(&current.bundle_id, Instant::now()) else {
                continue;
            };

            let (target_to_apply, resolved_accel_override, allow_mouse, allow_kb) = {
                let state = app.state::<AutoSceneState>();
                let Ok(mut rt) = state.runtime.lock() else {
                    continue;
                };
                rt.last_frontmost = Some(current.clone());

                // Ignore switching onto PulseHID itself so editing rules never snaps away
                if current.bundle_id.contains("pulsehid") {
                    (None, None, rt.allow_mouse_write, rt.allow_kb_write)
                } else {
                    let resolved = resolve_target_for_bundle(&rt.config, &current.bundle_id);
                    let accel_override = resolved.as_ref().and_then(|t| t.disable_pointer_accel);
                    let changed = match (&resolved, &rt.last_applied_scene_id) {
                        (Some(t), Some(prev)) if prev == &t.scene_id => None,
                        (Some(t), _) => {
                            rt.last_applied_scene_id = Some(t.scene_id.clone());
                            Some(t.clone())
                        }
                        _ => None,
                    };
                    (changed, Some(accel_override), rt.allow_mouse_write, rt.allow_kb_write)
                }
            };

            let accel_override_val = resolved_accel_override.flatten();
            if let Some(accel_override) = resolved_accel_override {
                pointer_ergo::apply_app_accel_override(&app, accel_override);
            }

            let mut applied_in_backend = false;
            if let Some(ref target) = target_to_apply {
                if allow_mouse || allow_kb {
                    let _ = scenes::scene_apply_guarded(
                        &app,
                        &target.scene_id,
                        target.mouse_dpi_stage,
                        target.keyboard_profile_index,
                        allow_mouse,
                        allow_kb,
                    );
                    applied_in_backend = true;
                }
            }

            let _ = app.emit(
                "frontmost-app-changed",
                FrontmostAppEvent {
                    bundle_id: current.bundle_id,
                    name: current.name,
                    matched_scene_id: target_to_apply.as_ref().map(|t| t.scene_id.clone()),
                    mouse_dpi_stage: target_to_apply.as_ref().map(|t| t.mouse_dpi_stage),
                    keyboard_profile_index: target_to_apply.as_ref().map(|t| t.keyboard_profile_index),
                    accel_override: accel_override_val,
                    applied_in_backend,
                },
            );
        }
    });
}

#[tauri::command]
pub fn macos_list_running_apps() -> Result<Vec<RunningAppInfo>, String> {
    Ok(query_macos_running_apps())
}

#[tauri::command]
pub fn macos_get_frontmost_app() -> Result<Option<RunningAppInfo>, String> {
    Ok(query_macos_frontmost_app())
}

#[tauri::command]
pub fn auto_scene_set_config(
    state: tauri::State<'_, AutoSceneState>,
    config: AutoSceneConfig,
    allow_mouse_write: bool,
    allow_kb_write: bool,
) -> Result<(), String> {
    for rule in &config.rules {
        scenes::validate_custom_scene_targets(rule.mouse_dpi_stage, rule.keyboard_profile_index)?;
    }
    if let (Some(m), Some(k)) = (
        config.default_mouse_dpi_stage,
        config.default_keyboard_profile_index,
    ) {
        scenes::validate_custom_scene_targets(m, k)?;
    }
    let mut rt = state.runtime.lock().map_err(|e| e.to_string())?;
    rt.config = config;
    rt.allow_mouse_write = allow_mouse_write;
    rt.allow_kb_write = allow_kb_write;
    // Reset last applied scene so toggling rules re-evaluates cleanly on next switch
    rt.last_applied_scene_id = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_matching_rule_or_default_fallback() {
        let cfg = AutoSceneConfig {
            enabled: true,
            default_scene_id: Some("work".to_string()),
            default_mouse_dpi_stage: Some(1),
            default_keyboard_profile_index: Some(0),
            default_disable_pointer_accel: Some(false),
            rules: vec![
                AppSceneRule {
                    id: "r1".to_string(),
                    bundle_id: "com.codeweavers.CrossOver".to_string(),
                    app_name: "CrossOver".to_string(),
                    scene_id: "fps".to_string(),
                    mouse_dpi_stage: 2,
                    keyboard_profile_index: 1,
                    disable_pointer_accel: Some(true),
                    enabled: true,
                },
                AppSceneRule {
                    id: "r2".to_string(),
                    bundle_id: "com.disabled.App".to_string(),
                    app_name: "Disabled".to_string(),
                    scene_id: "fps".to_string(),
                    mouse_dpi_stage: 3,
                    keyboard_profile_index: 2,
                    disable_pointer_accel: None,
                    enabled: false,
                },
            ],
        };

        // Case-insensitive match on enabled rule
        let hit = resolve_target_for_bundle(&cfg, "com.codeweavers.crossover")
            .expect("should match CrossOver rule");
        assert_eq!(hit.scene_id, "fps");
        assert_eq!(hit.mouse_dpi_stage, 2);
        assert_eq!(hit.disable_pointer_accel, Some(true));

        // Disabled rule falls back to default scene
        let disabled = resolve_target_for_bundle(&cfg, "com.disabled.App")
            .expect("should fall back to default");
        assert_eq!(disabled.scene_id, "work");
        assert_eq!(disabled.disable_pointer_accel, Some(false));

        // Unmatched app falls back to default scene
        let safari = resolve_target_for_bundle(&cfg, "com.apple.Safari")
            .expect("should fall back to default");
        assert_eq!(safari.scene_id, "work");

        // Master disabled returns None
        let mut off = cfg.clone();
        off.enabled = false;
        assert!(resolve_target_for_bundle(&off, "com.codeweavers.CrossOver").is_none());
    }

    #[test]
    fn debouncer_ignores_transient_cmd_tab_flashes() {
        let mut d = ForegroundDebouncer::new(300);
        let t0 = Instant::now();
        assert_eq!(d.observe("com.apple.Safari", t0), None);
        // Flash to Terminal for 150ms then back to Safari -> should NOT trigger Terminal
        assert_eq!(d.observe("com.apple.Terminal", t0 + Duration::from_millis(150)), None);
        assert_eq!(d.observe("com.apple.Safari", t0 + Duration::from_millis(250)), None);
        // Stay on Safari for >= 300ms -> triggers Safari once
        assert_eq!(
            d.observe("com.apple.Safari", t0 + Duration::from_millis(600)),
            Some("com.apple.Safari".to_string())
        );
        // Repeated observations of same app do not re-trigger
        assert_eq!(d.observe("com.apple.Safari", t0 + Duration::from_millis(1000)), None);
    }
}
