import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  HidDeviceDescriptor,
  HidDeviceFilter,
  HidDeviceHandle,
  HidTransport,
  InputReportListener,
  InputReportPacket,
} from '@pulsehid/hid-core';
import { matchesFilter } from '@pulsehid/hid-core';

export interface BluetoothBatteryInfo {
  name: string;
  percent: number;
  address?: string;
}

export interface TelemetrySnapshotDto {
  device_name: string;
  percent: number | null;
  charging: boolean;
  link_state: string;
  source: string;
}

interface RawRustHidDevice {
  path: string;
  vendor_id: number;
  product_id: number;
  product_string: string;
  manufacturer_string: string;
  usage_page: number;
  usage: number;
  interface_number: number;
}

interface RawInputReportEvent {
  path: string;
  report_id: number;
  data: number[];
}

const inputListenersByPath = new Map<string, Set<InputReportListener>>();
let sharedInputUnlistenPromise: Promise<UnlistenFn> | null = null;

function ensureSharedInputListener(): void {
  if (sharedInputUnlistenPromise || !isTauriRuntime()) return;
  sharedInputUnlistenPromise = listen<RawInputReportEvent>('hid-input-report', (ev) => {
    const set = inputListenersByPath.get(ev.payload.path);
    if (!set || set.size === 0) return;
    const data = new Uint8Array(ev.payload.data);
    for (const listener of set) {
      listener(ev.payload.report_id, new Uint8Array(data));
    }
  });
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

class TauriHidDeviceHandle implements HidDeviceHandle {
  public readonly info: HidDeviceDescriptor;
  public isOpen = false;
  private readonly devicePath: string;
  private hasNumberedReports = false;

  constructor(raw: RawRustHidDevice) {
    this.devicePath = raw.path;
    this.info = {
      id: raw.path,
      vendorId: raw.vendor_id,
      productId: raw.product_id,
      productName: raw.product_string || 'USB HID Device',
      manufacturerName: raw.manufacturer_string || undefined,
      usagePage: raw.usage_page,
      usage: raw.usage,
      interfaceNumber: raw.interface_number,
      transportType: 'usb',
    };
  }

  setNumberedReports(enabled: boolean): void {
    this.hasNumberedReports = enabled;
  }

  async open(): Promise<void> {
    await invoke('hid_open_device', { path: this.devicePath });
    this.isOpen = true;
  }

  async close(): Promise<void> {
    inputListenersByPath.delete(this.devicePath);
    await invoke('hid_close_device', { path: this.devicePath });
    this.isOpen = false;
  }

  async getReportDescriptor(): Promise<Uint8Array | null> {
    try {
      const bytes = await invoke<number[]>('hid_get_report_descriptor', {
        path: this.devicePath,
      });
      return bytes.length > 0 ? new Uint8Array(bytes) : null;
    } catch {
      return null;
    }
  }

  async sendFeatureReport(reportId: number, data: Uint8Array): Promise<void> {
    await invoke('hid_send_feature_report', {
      path: this.devicePath,
      reportId,
      data: Array.from(data),
    });
  }

  async receiveFeatureReport(reportId: number, expectedLength = 64): Promise<Uint8Array> {
    const bytes = await invoke<number[]>('hid_get_feature_report', {
      path: this.devicePath,
      reportId,
      length: expectedLength,
    });
    return new Uint8Array(bytes);
  }

  async transactFeatureReport(
    reportId: number,
    data: Uint8Array,
    expectedLength: number,
    retries = 6,
  ): Promise<Uint8Array> {
    const bytes = await invoke<number[]>('hid_feature_transact', {
      path: this.devicePath,
      reportId,
      data: Array.from(data),
      length: expectedLength,
      retries,
    });
    return new Uint8Array(bytes);
  }

  async sendOutputReport(reportId: number, data: Uint8Array): Promise<void> {
    await invoke('hid_send_output_report', {
      path: this.devicePath,
      reportId,
      data: Array.from(data),
    });
  }

  async readInputReport(timeoutMs = 500, expectedLength = 64): Promise<InputReportPacket | null> {
    const bytes = await invoke<number[] | null>('hid_read_input_report', {
      path: this.devicePath,
      timeoutMs,
      length: expectedLength,
    });
    if (!bytes || bytes.length === 0) return null;
    return { reportId: 0, data: new Uint8Array(bytes) };
  }

  onInputReport(listener: InputReportListener): () => void {
    ensureSharedInputListener();
    let set = inputListenersByPath.get(this.devicePath);
    const shouldStart = !set || set.size === 0;
    if (!set) {
      set = new Set();
      inputListenersByPath.set(this.devicePath, set);
    }
    set.add(listener);

    if (shouldStart) {
      invoke('hid_start_input_stream', {
        path: this.devicePath,
        hasNumberedReports: this.hasNumberedReports,
      }).catch(() => {});
    }

    return () => {
      const current = inputListenersByPath.get(this.devicePath);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        inputListenersByPath.delete(this.devicePath);
        invoke('hid_stop_input_stream', { path: this.devicePath }).catch(() => {});
      }
    };
  }
}

export class TauriHidTransport implements HidTransport {
  public readonly kind = 'tauri' as const;

  isSupported(): boolean {
    return isTauriRuntime();
  }

  async requestDevice(filters: HidDeviceFilter[]): Promise<HidDeviceHandle | null> {
    const list = await this.listDevices(filters);
    return list[0] ?? null;
  }

  async listDevices(filters?: HidDeviceFilter[]): Promise<HidDeviceHandle[]> {
    const rawList = await invoke<RawRustHidDevice[]>('hid_list_devices');
    const handles = rawList.map((r) => new TauriHidDeviceHandle(r));
    if (!filters || filters.length === 0) return handles;
    return handles.filter((h) => filters.some((f) => matchesFilter(h.info, f)));
  }
}

export async function listMacBluetoothBatteries(): Promise<BluetoothBatteryInfo[]> {
  if (!isTauriRuntime()) return [];
  return invoke<BluetoothBatteryInfo[]>('bt_list_batteries');
}

export interface TraySceneItemDto {
  id: string;
  name: string;
  icon: string;
  mouse_dpi_stage: number;
  keyboard_profile_index: number;
}

export interface TraySyncPayloadDto {
  locale: 'zh' | 'en';
  read_only: boolean;
  allow_mouse_write: boolean;
  allow_kb_write: boolean;
  scenes: TraySceneItemDto[];
  active_scene_id: string | null;
  dpi_stages: number[];
  active_dpi_stage: number | null;
  disable_pointer_accel: boolean;
  reverse_mouse_wheel: boolean;
  accessibility_granted: boolean;
}

export interface TrayHardwareChangedEventDto {
  kind: string;
  scene_id: string | null;
  mouse_dpi_stage: number | null;
  keyboard_profile_index: number | null;
}

export async function syncMacTrayMenu(payload: TraySyncPayloadDto): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('tray_sync_menu', { payload });
}

export async function subscribeHidTopologyChanged(handler: () => void): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen('hid-topology-changed', () => handler());
}

export async function subscribeTrayHardwareChanged(
  handler: (event: TrayHardwareChangedEventDto) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<TrayHardwareChangedEventDto>('tray-hardware-changed', (ev) => handler(ev.payload));
}

export async function subscribePointerErgoChanged(
  handler: (status: PointerErgoStatusDto) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<PointerErgoStatusDto>('pointer-ergo-changed', (ev) => handler(ev.payload));
}

export async function subscribeWindowDidShow(handler: () => void): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen('window-did-show', () => handler());
}

export async function updateMacTrayBattery(label: string, percent?: number): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('tray_update_battery', { label, percent: percent ?? null });
}

export async function getAutostartEnabled(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('autostart_get_enabled');
}

export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('autostart_set_enabled', { enabled });
}

export async function getMonitorTelemetry(forceRefresh = false): Promise<TelemetrySnapshotDto | null> {
  if (!isTauriRuntime()) return null;
  return invoke<TelemetrySnapshotDto | null>('monitor_get_telemetry', { forceRefresh });
}

export async function subscribeTelemetry(
  handler: (snapshot: TelemetrySnapshotDto) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<TelemetrySnapshotDto>('device-telemetry', (ev) => handler(ev.payload));
}

export interface JointSceneResultDto {
  scene_id: string;
  mouse_result: string;
  keyboard_result: string;
}

export async function applyJointScene(sceneId: 'work' | 'fps'): Promise<JointSceneResultDto> {
  return invoke<JointSceneResultDto>('scene_apply', { sceneId });
}

export async function applyCustomJointScene(
  sceneId: string,
  mouseDpiStage: number,
  keyboardProfileIndex: number,
): Promise<JointSceneResultDto> {
  return invoke<JointSceneResultDto>('scene_apply_custom', {
    sceneId,
    mouseDpiStage,
    keyboardProfileIndex,
  });
}

export interface TravelSampleDto {
  entry: [number, number, number];
  raw_travel: number;
  detail_byte: number;
  direction: number;
  state: number;
}

export async function startKbTravelStream(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('hid_start_kb_travel_stream', { path });
}

export async function stopKbTravelStream(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('hid_stop_kb_travel_stream');
}

export async function subscribeKbTravelBatch(
  handler: (samples: TravelSampleDto[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<TravelSampleDto[]>('kb-travel-batch', (ev) => handler(ev.payload));
}

export async function setNativeWindowTheme(mode: 'system' | 'light' | 'dark'): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('window_set_theme', { mode });
}

export async function subscribeWindowWillHide(handler: () => void): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen('window-will-hide', () => handler());
}

export interface RunningAppInfoDto {
  bundle_id: string;
  name: string;
}

export interface AppSceneRuleDto {
  id: string;
  bundle_id: string;
  app_name: string;
  scene_id: string;
  mouse_dpi_stage: number;
  keyboard_profile_index: number;
  disable_pointer_accel: boolean | null;
  enabled: boolean;
}

export interface AutoSceneConfigDto {
  enabled: boolean;
  default_scene_id: string | null;
  default_mouse_dpi_stage: number | null;
  default_keyboard_profile_index: number | null;
  default_disable_pointer_accel: boolean | null;
  rules: AppSceneRuleDto[];
}

export interface FrontmostAppEventDto {
  bundle_id: string;
  name: string;
  matched_scene_id: string | null;
  mouse_dpi_stage: number | null;
  keyboard_profile_index: number | null;
  accel_override: boolean | null;
  applied_in_backend: boolean;
}

export async function listMacRunningApps(): Promise<RunningAppInfoDto[]> {
  if (!isTauriRuntime()) return [];
  return invoke<RunningAppInfoDto[]>('macos_list_running_apps');
}

export async function getMacFrontmostApp(): Promise<RunningAppInfoDto | null> {
  if (!isTauriRuntime()) return null;
  return invoke<RunningAppInfoDto | null>('macos_get_frontmost_app');
}

export async function syncAutoSceneConfig(
  config: AutoSceneConfigDto,
  allowMouseWrite: boolean,
  allowKbWrite: boolean,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('auto_scene_set_config', {
    config,
    allowMouseWrite,
    allowKbWrite,
  });
}

export async function subscribeFrontmostApp(
  handler: (event: FrontmostAppEventDto) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<FrontmostAppEventDto>('frontmost-app-changed', (ev) => handler(ev.payload));
}

export interface PointerErgoConfigDto {
  disable_pointer_accel: boolean;
  pointer_speed: number | null;
  reverse_mouse_wheel: boolean;
  reverse_horizontal_wheel: boolean;
  wheel_lines_multiplier: number;
}

export interface PointerErgoStatusDto {
  supported: boolean;
  config: PointerErgoConfigDto;
  current_accel_value: number | null;
  original_accel_value: number | null;
  effective_accel_disabled: boolean;
  app_override_active: boolean | null;
  accessibility_granted: boolean;
  scroll_tap_running: boolean;
}

export async function getMacPointerStatus(): Promise<PointerErgoStatusDto | null> {
  if (!isTauriRuntime()) return null;
  return invoke<PointerErgoStatusDto>('macos_pointer_get_status');
}

export async function setMacPointerConfig(
  config: PointerErgoConfigDto,
): Promise<PointerErgoStatusDto> {
  return invoke<PointerErgoStatusDto>('macos_pointer_set_config', { config });
}

export async function requestMacAccessibility(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('macos_pointer_request_accessibility');
}

export async function restoreMacPointerDefault(): Promise<PointerErgoStatusDto> {
  return invoke<PointerErgoStatusDto>('macos_pointer_restore_default');
}
