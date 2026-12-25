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

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

class TauriHidDeviceHandle implements HidDeviceHandle {
  public readonly info: HidDeviceDescriptor;
  public isOpen = false;
  private readonly devicePath: string;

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

  async open(): Promise<void> {
    await invoke('hid_open_device', { path: this.devicePath });
    this.isOpen = true;
  }

  async close(): Promise<void> {
    await invoke('hid_close_device', { path: this.devicePath });
    this.isOpen = false;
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

  onInputReport(_listener: InputReportListener): () => void {
    return () => {};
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
