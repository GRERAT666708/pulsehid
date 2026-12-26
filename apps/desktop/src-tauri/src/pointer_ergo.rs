use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PointerErgoConfig {
    /// Disables macOS external mouse pointer acceleration (1:1 linear, zero Accessibility permission).
    pub disable_pointer_accel: bool,
    /// Optional custom macOS acceleration scaling speed (0.125..3.0) used when acceleration is ON.
    #[serde(default)]
    pub pointer_speed: Option<f64>,
    /// Reverses physical discrete mouse wheel vertical scroll while preserving trackpad natural scroll.
    pub reverse_mouse_wheel: bool,
    /// Reverses physical discrete mouse wheel horizontal tilt/scroll while preserving trackpad.
    #[serde(default)]
    pub reverse_horizontal_wheel: bool,
    /// Discrete mouse wheel line multiplier (1..=5).
    #[serde(default = "default_multiplier")]
    pub wheel_lines_multiplier: i64,
}

fn default_multiplier() -> i64 {
    1
}

impl Default for PointerErgoConfig {
    fn default() -> Self {
        Self {
            disable_pointer_accel: false,
            pointer_speed: None,
            reverse_mouse_wheel: false,
            reverse_horizontal_wheel: false,
            wheel_lines_multiplier: 1,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct PointerErgoStatus {
    pub supported: bool,
    pub config: PointerErgoConfig,
    pub current_accel_value: Option<f64>,
    pub original_accel_value: Option<f64>,
    pub effective_accel_disabled: bool,
    pub app_override_active: Option<bool>,
    pub accessibility_granted: bool,
    pub scroll_tap_running: bool,
}

/// Lock-free shared flags read directly inside the Quartz CGEventTap callback.
struct ScrollTapShared {
    enabled: AtomicBool,
    reverse_vertical: AtomicBool,
    reverse_horizontal: AtomicBool,
    multiplier: AtomicI64,
    tap_port: AtomicUsize,
    running: AtomicBool,
}

impl Default for ScrollTapShared {
    fn default() -> Self {
        Self {
            enabled: AtomicBool::new(false),
            reverse_vertical: AtomicBool::new(false),
            reverse_horizontal: AtomicBool::new(false),
            multiplier: AtomicI64::new(1),
            tap_port: AtomicUsize::new(0),
            running: AtomicBool::new(false),
        }
    }
}

struct PointerErgoRuntime {
    config: PointerErgoConfig,
    original_accel: Option<f64>,
    app_override_disable: Option<bool>,
    tap_thread_started: bool,
}

impl Default for PointerErgoRuntime {
    fn default() -> Self {
        Self {
            config: PointerErgoConfig::default(),
            original_accel: None,
            app_override_disable: None,
            tap_thread_started: false,
        }
    }
}

pub struct PointerErgoState {
    runtime: Mutex<PointerErgoRuntime>,
    scroll_shared: Arc<ScrollTapShared>,
}

impl Default for PointerErgoState {
    fn default() -> Self {
        Self {
            runtime: Mutex::new(PointerErgoRuntime::default()),
            scroll_shared: Arc::new(ScrollTapShared::default()),
        }
    }
}

/// Pure decision helper: app-level override wins over global toggle when present.
pub fn resolve_effective_disable_accel(global_disable: bool, app_override: Option<bool>) -> bool {
    app_override.unwrap_or(global_disable)
}

/// Pure discrete mouse wheel event transformation.
/// Returns `None` for continuous devices (MacBook Trackpad / Magic Mouse) so they pass untouched.
#[allow(clippy::too_many_arguments)]
pub fn transform_discrete_scroll(
    is_continuous: i64,
    delta_y: i64,
    delta_x: i64,
    fixed_y: i64,
    fixed_x: i64,
    point_y: i64,
    point_x: i64,
    reverse_y: bool,
    reverse_x: bool,
    multiplier: i64,
) -> Option<(i64, i64, i64, i64, i64, i64)> {
    // Trackpads & Magic Mouse emit continuous scroll events -> never modify!
    if is_continuous != 0 {
        return None;
    }
    let mult = multiplier.clamp(1, 5);
    if !reverse_y && !reverse_x && mult == 1 {
        return None;
    }
    let sign_y = if reverse_y { -1 } else { 1 };
    let sign_x = if reverse_x { -1 } else { 1 };

    let next_delta_y = delta_y.saturating_mul(sign_y).saturating_mul(mult);
    let next_delta_x = delta_x.saturating_mul(sign_x).saturating_mul(mult);
    let next_fixed_y = fixed_y.saturating_mul(sign_y).saturating_mul(mult);
    let next_fixed_x = fixed_x.saturating_mul(sign_x).saturating_mul(mult);
    let next_point_y = point_y.saturating_mul(sign_y).saturating_mul(mult);
    let next_point_x = point_x.saturating_mul(sign_x).saturating_mul(mult);

    Some((
        next_delta_y,
        next_delta_x,
        next_fixed_y,
        next_fixed_x,
        next_point_y,
        next_point_x,
    ))
}

// ============================================================================
// macOS Native IOKit (Pointer Acceleration) + CoreGraphics/AX (Scroll Tap)
// ============================================================================

#[cfg(target_os = "macos")]
mod macos_native {
    use super::{transform_discrete_scroll, ScrollTapShared};
    use std::ffi::{c_char, c_double, c_int, c_void, CString};
    use std::process::Command;
    use std::ptr;
    use std::sync::atomic::Ordering;
    use std::sync::{mpsc, Arc};
    use std::thread;
    use std::time::Duration;

    type CFAllocatorRef = *const c_void;
    type CFStringRef = *const c_void;
    type CFDictionaryRef = *const c_void;
    type CFMachPortRef = *mut c_void;
    type CFRunLoopSourceRef = *mut c_void;
    type CFRunLoopRef = *mut c_void;
    type CGEventTapProxy = *mut c_void;
    type CGEventRef = *mut c_void;
    type IoConnectT = u32;
    type KernReturnT = i32;

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const K_CG_SESSION_EVENT_TAP: u32 = 1;
    const K_CG_HEAD_INSERT_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_TAP_OPTION_DEFAULT: u32 = 0;
    const K_CG_EVENT_SCROLL_WHEEL: u32 = 22;
    const K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFF_FFFE;
    const K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFF_FFFF;

    // CGEventField constants from CoreGraphics/CGEventTypes.h
    const K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_1: u32 = 11;
    const K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_2: u32 = 12;
    const K_CG_SCROLL_WHEEL_EVENT_IS_CONTINUOUS: u32 = 88;
    const K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_1: u32 = 93;
    const K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_2: u32 = 94;
    const K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_1: u32 = 96;
    const K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_2: u32 = 97;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFAllocatorDefault: CFAllocatorRef;
        static kCFBooleanTrue: *const c_void;
        static kCFRunLoopCommonModes: CFStringRef;
        fn CFStringCreateWithCString(
            alloc: CFAllocatorRef,
            c_str: *const c_char,
            encoding: u32,
        ) -> CFStringRef;
        fn CFDictionaryCreate(
            allocator: CFAllocatorRef,
            keys: *const *const c_void,
            values: *const *const c_void,
            num_values: isize,
            key_callbacks: *const c_void,
            value_callbacks: *const c_void,
        ) -> CFDictionaryRef;
        fn CFRelease(cf: *const c_void);
        fn CFMachPortCreateRunLoopSource(
            allocator: CFAllocatorRef,
            port: CFMachPortRef,
            order: isize,
        ) -> CFRunLoopSourceRef;
        fn CFRunLoopGetCurrent() -> CFRunLoopRef;
        fn CFRunLoopAddSource(rl: CFRunLoopRef, source: CFRunLoopSourceRef, mode: CFStringRef);
        fn CFRunLoopRun();
    }

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn NXOpenEventStatus() -> IoConnectT;
        fn NXCloseEventStatus(handle: IoConnectT) -> c_int;
        fn IOHIDGetAccelerationWithKey(
            handle: IoConnectT,
            key: CFStringRef,
            acceleration: *mut c_double,
        ) -> KernReturnT;
        fn IOHIDSetAccelerationWithKey(
            handle: IoConnectT,
            key: CFStringRef,
            acceleration: c_double,
        ) -> KernReturnT;
    }

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        static kAXTrustedCheckOptionPrompt: CFStringRef;
        fn AXIsProcessTrusted() -> bool;
        fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> bool;
    }

    type CGEventTapCallBack = extern "C" fn(
        proxy: CGEventTapProxy,
        event_type: u32,
        event: CGEventRef,
        user_info: *mut c_void,
    ) -> CGEventRef;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventTapCreate(
            tap: u32,
            place: u32,
            options: u32,
            events_of_interest: u64,
            callback: CGEventTapCallBack,
            user_info: *mut c_void,
        ) -> CFMachPortRef;
        fn CGEventTapEnable(tap: CFMachPortRef, enable: bool);
        fn CGEventGetIntegerValueField(event: CGEventRef, field: u32) -> i64;
        fn CGEventSetIntegerValueField(event: CGEventRef, field: u32, value: i64);
    }

    fn make_cf_string(s: &str) -> CFStringRef {
        let c = CString::new(s).expect("valid CString");
        unsafe { CFStringCreateWithCString(kCFAllocatorDefault, c.as_ptr(), K_CF_STRING_ENCODING_UTF8) }
    }

    pub fn read_mouse_accel() -> Option<f64> {
        unsafe {
            let nx = NXOpenEventStatus();
            if nx == 0 {
                return None;
            }
            let key = make_cf_string("HIDMouseAcceleration");
            let mut val: c_double = 0.0;
            let kr = IOHIDGetAccelerationWithKey(nx, key, &mut val);
            CFRelease(key);
            NXCloseEventStatus(nx);
            if kr == 0 {
                Some(val)
            } else {
                None
            }
        }
    }

    pub fn write_mouse_accel(value: f64, linear_pref: bool) -> Result<(), String> {
        unsafe {
            let nx = NXOpenEventStatus();
            if nx == 0 {
                return Err("无法打开 macOS IOHIDSystem 事件句柄".to_string());
            }
            let key = make_cf_string("HIDMouseAcceleration");
            let kr = IOHIDSetAccelerationWithKey(nx, key, value);
            CFRelease(key);
            NXCloseEventStatus(nx);
            if kr != 0 {
                return Err(format!("IOHIDSetAccelerationWithKey 返回错误码 {kr}"));
            }
        }
        // Best-effort sync of macOS Sonoma/Sequoia/Tahoe native linear preference
        let flag = if linear_pref { "true" } else { "false" };
        let _ = Command::new("/usr/bin/defaults")
            .args(["write", "NSGlobalDomain", "com.apple.mouse.linear", "-bool", flag])
            .output();
        Ok(())
    }

    pub fn is_accessibility_trusted() -> bool {
        unsafe { AXIsProcessTrusted() }
    }

    pub fn request_accessibility_permission() -> bool {
        let trusted = unsafe {
            let keys = [kAXTrustedCheckOptionPrompt as *const c_void];
            let values = [kCFBooleanTrue];
            let dict = CFDictionaryCreate(
                kCFAllocatorDefault,
                keys.as_ptr(),
                values.as_ptr(),
                1,
                ptr::null(),
                ptr::null(),
            );
            let ok = AXIsProcessTrustedWithOptions(dict);
            if !dict.is_null() {
                CFRelease(dict as *const c_void);
            }
            ok
        };
        if !trusted {
            let _ = Command::new("/usr/bin/open")
                .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
                .spawn();
        }
        trusted
    }

    extern "C" fn scroll_tap_callback(
        _proxy: CGEventTapProxy,
        event_type: u32,
        event: CGEventRef,
        user_info: *mut c_void,
    ) -> CGEventRef {
        if user_info.is_null() {
            return event;
        }
        let shared = unsafe { &*(user_info as *const ScrollTapShared) };

        if event_type == K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT
            || event_type == K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT
        {
            let port = shared.tap_port.load(Ordering::Relaxed) as CFMachPortRef;
            if !port.is_null() && shared.enabled.load(Ordering::Relaxed) {
                unsafe { CGEventTapEnable(port, true) };
            }
            return event;
        }

        if event_type != K_CG_EVENT_SCROLL_WHEEL || !shared.enabled.load(Ordering::Relaxed) {
            return event;
        }

        let is_continuous =
            unsafe { CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_IS_CONTINUOUS) };
        let delta_y =
            unsafe { CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_1) };
        let delta_x =
            unsafe { CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_2) };
        let fixed_y = unsafe {
            CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_1)
        };
        let fixed_x = unsafe {
            CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_2)
        };
        let point_y =
            unsafe { CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_1) };
        let point_x =
            unsafe { CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_2) };

        let rev_y = shared.reverse_vertical.load(Ordering::Relaxed);
        let rev_x = shared.reverse_horizontal.load(Ordering::Relaxed);
        let mult = shared.multiplier.load(Ordering::Relaxed);

        if let Some((ny, nx, nfy, nfx, npy, npx)) = transform_discrete_scroll(
            is_continuous,
            delta_y,
            delta_x,
            fixed_y,
            fixed_x,
            point_y,
            point_x,
            rev_y,
            rev_x,
            mult,
        ) {
            unsafe {
                CGEventSetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_1, ny);
                CGEventSetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_2, nx);
                CGEventSetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_1, nfy);
                CGEventSetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_2, nfx);
                CGEventSetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_1, npy);
                CGEventSetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_2, npx);
            }
        }

        event
    }

    pub fn spawn_scroll_tap_thread(shared: Arc<ScrollTapShared>) -> Result<(), String> {
        if !is_accessibility_trusted() {
            return Err("未授予 macOS 辅助功能权限，无法启动独立滚轮反转".to_string());
        }
        // Prevent spawning duplicate CGEventTap threads if one is already running
        if shared.running.load(Ordering::SeqCst) && shared.tap_port.load(Ordering::SeqCst) != 0 {
            return Ok(());
        }

        let (ready_tx, ready_rx) = mpsc::sync_channel::<Result<(), String>>(1);
        thread::Builder::new()
            .name("pulsehid-scroll-tap".to_string())
            .spawn(move || {
                let raw_ptr = Arc::as_ptr(&shared) as *mut c_void;
                let mask: u64 = 1u64 << K_CG_EVENT_SCROLL_WHEEL;
                let tap = unsafe {
                    CGEventTapCreate(
                        K_CG_SESSION_EVENT_TAP,
                        K_CG_HEAD_INSERT_EVENT_TAP,
                        K_CG_EVENT_TAP_OPTION_DEFAULT,
                        mask,
                        scroll_tap_callback,
                        raw_ptr,
                    )
                };
                if tap.is_null() {
                    shared.tap_port.store(0, Ordering::SeqCst);
                    shared.running.store(false, Ordering::SeqCst);
                    let _ = ready_tx.send(Err(
                        "创建 macOS CGEventTap 失败，请确认已在系统设置 → 辅助功能中勾选 PulseHID 并重新打开应用"
                            .to_string(),
                    ));
                    return;
                }
                shared.tap_port.store(tap as usize, Ordering::SeqCst);
                let source = unsafe { CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0) };
                if source.is_null() {
                    shared.tap_port.store(0, Ordering::SeqCst);
                    shared.running.store(false, Ordering::SeqCst);
                    unsafe { CFRelease(tap as *const c_void) };
                    let _ = ready_tx.send(Err("创建 CFRunLoopSource 失败".to_string()));
                    return;
                }
                unsafe {
                    let rl = CFRunLoopGetCurrent();
                    CFRunLoopAddSource(rl, source, kCFRunLoopCommonModes);
                    CGEventTapEnable(tap, shared.enabled.load(Ordering::SeqCst));
                    shared.running.store(true, Ordering::SeqCst);
                }
                // Signal caller synchronously only AFTER tap is registered and running == true
                let _ = ready_tx.send(Ok(()));
                unsafe {
                    CFRunLoopRun();
                }
                shared.tap_port.store(0, Ordering::SeqCst);
                shared.running.store(false, Ordering::SeqCst);
            })
            .map_err(|e| format!("无法启动滚轮监听线程: {e}"))?;

        ready_rx
            .recv_timeout(Duration::from_secs(2))
            .map_err(|_| "等待 macOS 滚轮事件拦截线程就绪超时".to_string())?
    }

    pub fn set_scroll_tap_enabled(shared: &ScrollTapShared, enabled: bool) {
        shared.enabled.store(enabled, Ordering::SeqCst);
        let port = shared.tap_port.load(Ordering::SeqCst) as CFMachPortRef;
        if !port.is_null() {
            unsafe { CGEventTapEnable(port, enabled) };
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod macos_native {
    use super::ScrollTapShared;
    use std::sync::Arc;

    pub fn read_mouse_accel() -> Option<f64> {
        None
    }
    pub fn write_mouse_accel(_value: f64, _linear_pref: bool) -> Result<(), String> {
        Err("仅支持 macOS 平台".to_string())
    }
    pub fn is_accessibility_trusted() -> bool {
        false
    }
    pub fn request_accessibility_permission() -> bool {
        false
    }
    pub fn spawn_scroll_tap_thread(_shared: Arc<ScrollTapShared>) -> Result<(), String> {
        Err("仅支持 macOS 平台".to_string())
    }
    pub fn set_scroll_tap_enabled(_shared: &ScrollTapShared, _enabled: bool) {}
}

fn build_status(rt: &PointerErgoRuntime, shared: &ScrollTapShared) -> PointerErgoStatus {
    let effective_disable =
        resolve_effective_disable_accel(rt.config.disable_pointer_accel, rt.app_override_disable);
    PointerErgoStatus {
        supported: cfg!(target_os = "macos"),
        config: rt.config.clone(),
        current_accel_value: macos_native::read_mouse_accel(),
        original_accel_value: rt.original_accel,
        effective_accel_disabled: effective_disable,
        app_override_active: rt.app_override_disable,
        accessibility_granted: macos_native::is_accessibility_trusted(),
        scroll_tap_running: shared.running.load(Ordering::SeqCst)
            && shared.enabled.load(Ordering::SeqCst),
    }
}

fn apply_accel_from_runtime(rt: &mut PointerErgoRuntime) -> Result<(), String> {
    if rt.original_accel.is_none() {
        if let Some(cur) = macos_native::read_mouse_accel() {
            // Capture the user's pre-existing non-linear acceleration value once
            rt.original_accel = Some(if cur >= 0.0 { cur } else { 0.6875 });
        }
    }
    let effective_disable =
        resolve_effective_disable_accel(rt.config.disable_pointer_accel, rt.app_override_disable);
    if effective_disable {
        macos_native::write_mouse_accel(-1.0, true)
    } else {
        let target_speed = rt
            .config
            .pointer_speed
            .or(rt.original_accel)
            .unwrap_or(0.6875)
            .clamp(0.0, 3.0);
        macos_native::write_mouse_accel(target_speed, false)
    }
}

/// Called from `app_watcher.rs` whenever foreground macOS App changes (300ms debounced).
/// Requires ZERO Accessibility permission.
pub fn apply_app_accel_override(app: &AppHandle, override_disable: Option<bool>) {
    let state = app.state::<PointerErgoState>();
    let Ok(mut rt) = state.runtime.lock() else {
        return;
    };
    if rt.app_override_disable == override_disable {
        return;
    }
    rt.app_override_disable = override_disable;
    let _ = apply_accel_from_runtime(&mut rt);
}

/// Called from `tray.rs` to toggle 1:1 linear pointer acceleration directly from the menu bar.
pub fn toggle_pointer_accel_from_tray(app: &AppHandle) -> Result<PointerErgoStatus, String> {
    let state = app.state::<PointerErgoState>();
    let mut rt = state.runtime.lock().map_err(|e| e.to_string())?;
    rt.config.disable_pointer_accel = !rt.config.disable_pointer_accel;
    apply_accel_from_runtime(&mut rt)?;
    let status = build_status(&rt, &state.scroll_shared);
    let _ = app.emit("pointer-ergo-changed", &status);
    Ok(status)
}

/// Called from `tray.rs` to toggle discrete mouse wheel reversal from the menu bar.
/// If Accessibility permission has not been granted yet, opens System Settings gracefully.
pub fn toggle_mouse_wheel_from_tray(app: &AppHandle) -> Result<PointerErgoStatus, String> {
    let state = app.state::<PointerErgoState>();
    let mut rt = state.runtime.lock().map_err(|e| e.to_string())?;
    let next_reverse = !rt.config.reverse_mouse_wheel;
    if next_reverse && !macos_native::is_accessibility_trusted() {
        let _ = macos_native::request_accessibility_permission();
        let status = build_status(&rt, &state.scroll_shared);
        let _ = app.emit("pointer-ergo-changed", &status);
        return Err("尚未授予 macOS 辅助功能权限，已打开系统设置".to_string());
    }
    rt.config.reverse_mouse_wheel = next_reverse;
    state
        .scroll_shared
        .reverse_vertical
        .store(next_reverse, Ordering::SeqCst);
    let wants_tap = rt.config.reverse_mouse_wheel
        || rt.config.reverse_horizontal_wheel
        || rt.config.wheel_lines_multiplier > 1;
    if wants_tap {
        macos_native::set_scroll_tap_enabled(&state.scroll_shared, true);
        if !rt.tap_thread_started || !state.scroll_shared.running.load(Ordering::SeqCst) {
            if let Err(err) = macos_native::spawn_scroll_tap_thread(Arc::clone(&state.scroll_shared)) {
                rt.config.reverse_mouse_wheel = false;
                state.scroll_shared.reverse_vertical.store(false, Ordering::SeqCst);
                macos_native::set_scroll_tap_enabled(&state.scroll_shared, false);
                return Err(err);
            }
            rt.tap_thread_started = true;
        }
    } else {
        macos_native::set_scroll_tap_enabled(&state.scroll_shared, false);
    }
    let status = build_status(&rt, &state.scroll_shared);
    let _ = app.emit("pointer-ergo-changed", &status);
    Ok(status)
}

#[tauri::command]
pub fn macos_pointer_get_status(
    state: tauri::State<'_, PointerErgoState>,
) -> Result<PointerErgoStatus, String> {
    let mut rt = state.runtime.lock().map_err(|e| e.to_string())?;
    if rt.original_accel.is_none() {
        if let Some(cur) = macos_native::read_mouse_accel() {
            rt.original_accel = Some(if cur >= 0.0 { cur } else { 0.6875 });
        }
    }
    Ok(build_status(&rt, &state.scroll_shared))
}

#[tauri::command]
pub fn macos_pointer_set_config(
    state: tauri::State<'_, PointerErgoState>,
    mut config: PointerErgoConfig,
) -> Result<PointerErgoStatus, String> {
    config.wheel_lines_multiplier = config.wheel_lines_multiplier.clamp(1, 5);
    if let Some(spd) = config.pointer_speed {
        config.pointer_speed = Some(spd.clamp(0.125, 3.0));
    }

    let mut rt = state.runtime.lock().map_err(|e| e.to_string())?;
    let wants_scroll_tap = config.reverse_mouse_wheel
        || config.reverse_horizontal_wheel
        || config.wheel_lines_multiplier > 1;

    // 1. Update pointer acceleration immediately (zero TCC permission)
    let prev_accel_disable = rt.config.disable_pointer_accel;
    let prev_speed = rt.config.pointer_speed;
    rt.config = config.clone();

    if prev_accel_disable != config.disable_pointer_accel || prev_speed != config.pointer_speed {
        apply_accel_from_runtime(&mut rt)?;
    }

    // 2. Update scroll wheel interceptor (on-demand Accessibility permission)
    state
        .scroll_shared
        .reverse_vertical
        .store(config.reverse_mouse_wheel, Ordering::SeqCst);
    state
        .scroll_shared
        .reverse_horizontal
        .store(config.reverse_horizontal_wheel, Ordering::SeqCst);
    state
        .scroll_shared
        .multiplier
        .store(config.wheel_lines_multiplier, Ordering::SeqCst);

    if wants_scroll_tap {
        if !macos_native::is_accessibility_trusted() {
            // Keep pointer acceleration applied, but gracefully decline scroll tap until granted
            rt.config.reverse_mouse_wheel = false;
            rt.config.reverse_horizontal_wheel = false;
            rt.config.wheel_lines_multiplier = 1;
            macos_native::set_scroll_tap_enabled(&state.scroll_shared, false);
            return Err(
                "尚未授予 macOS「辅助功能」权限。请先点击「打开系统设置授权」，授权后即可启用独立鼠标滚轮反转。"
                    .to_string(),
            );
        }
        macos_native::set_scroll_tap_enabled(&state.scroll_shared, true);
        if !rt.tap_thread_started || !state.scroll_shared.running.load(Ordering::SeqCst) {
            if let Err(err) = macos_native::spawn_scroll_tap_thread(Arc::clone(&state.scroll_shared)) {
                rt.config.reverse_mouse_wheel = false;
                rt.config.reverse_horizontal_wheel = false;
                rt.config.wheel_lines_multiplier = 1;
                macos_native::set_scroll_tap_enabled(&state.scroll_shared, false);
                return Err(err);
            }
            rt.tap_thread_started = true;
        }
    } else {
        macos_native::set_scroll_tap_enabled(&state.scroll_shared, false);
    }

    Ok(build_status(&rt, &state.scroll_shared))
}

#[tauri::command]
pub fn macos_pointer_request_accessibility() -> Result<bool, String> {
    Ok(macos_native::request_accessibility_permission())
}

#[tauri::command]
pub fn macos_pointer_restore_default(
    state: tauri::State<'_, PointerErgoState>,
) -> Result<PointerErgoStatus, String> {
    let mut rt = state.runtime.lock().map_err(|e| e.to_string())?;
    rt.config = PointerErgoConfig::default();
    rt.app_override_disable = None;
    macos_native::set_scroll_tap_enabled(&state.scroll_shared, false);
    let restore_val = rt.original_accel.unwrap_or(0.6875);
    let _ = macos_native::write_mouse_accel(restore_val, false);
    Ok(build_status(&rt, &state.scroll_shared))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn continuous_trackpad_scroll_is_never_modified() {
        let res = transform_discrete_scroll(1, 5, -2, 327680, -131072, 40, -16, true, true, 3);
        assert!(res.is_none(), "Trackpad continuous scroll must pass untouched");
    }

    #[test]
    fn discrete_mouse_wheel_reverses_and_scales_cleanly() {
        let (dy, dx, fy, fx, py, px) =
            transform_discrete_scroll(0, 1, -1, 65536, -65536, 10, -10, true, false, 3)
                .expect("discrete wheel should transform");
        assert_eq!(dy, -3);
        assert_eq!(dx, -3);
        assert_eq!(fy, -196608);
        assert_eq!(fx, -196608);
        assert_eq!(py, -30);
        assert_eq!(px, -30);
    }

    #[test]
    fn discrete_mouse_wheel_noop_when_unmodified() {
        assert!(transform_discrete_scroll(0, 1, 0, 65536, 0, 10, 0, false, false, 1).is_none());
    }

    #[test]
    fn app_override_wins_over_global_accel_setting() {
        assert!(!resolve_effective_disable_accel(false, None));
        assert!(resolve_effective_disable_accel(true, None));
        assert!(resolve_effective_disable_accel(false, Some(true)));
        assert!(!resolve_effective_disable_accel(true, Some(false)));
    }

    #[test]
    fn iokit_mouse_accel_read_is_safe_and_never_panics() {
        let val = macos_native::read_mouse_accel();
        if cfg!(target_os = "macos") {
            if let Some(v) = val {
                assert!(v.is_finite() && v >= -1.0 && v <= 10.0, "unexpected accel value: {v}");
            }
        }
    }
}
