export interface HidDeviceFilter {
  vendorId: number;
  productId?: number;
  usagePage?: number;
  usage?: number;
  interfaceNumber?: number;
}

export interface HidDeviceDescriptor {
  id: string;
  vendorId: number;
  productId: number;
  productName: string;
  manufacturerName?: string;
  usagePage: number;
  usage: number;
  interfaceNumber?: number;
  transportType: 'usb' | 'dongle-2.4g' | 'bluetooth' | 'unknown';
}

export type InputReportListener = (reportId: number, data: Uint8Array) => void;

export interface InputReportPacket {
  reportId: number;
  data: Uint8Array;
}

export interface HidDeviceHandle {
  readonly info: HidDeviceDescriptor;
  readonly isOpen: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  sendFeatureReport(reportId: number, data: Uint8Array): Promise<void>;
  receiveFeatureReport(reportId: number, expectedLength?: number): Promise<Uint8Array>;
  /** Optional atomic send+read Feature Report under a single native lock (implemented by Tauri). */
  transactFeatureReport?(
    reportId: number,
    data: Uint8Array,
    expectedLength: number,
    retries?: number,
  ): Promise<Uint8Array>;
  sendOutputReport(reportId: number, data: Uint8Array): Promise<void>;
  /** Waits for the next incoming Interrupt Input Report up to timeoutMs (returns null on timeout). */
  readInputReport(timeoutMs?: number, expectedLength?: number): Promise<InputReportPacket | null>;
  onInputReport(listener: InputReportListener): () => void;
}

export interface HidTransport {
  readonly kind: 'webhid' | 'tauri' | 'mock';
  isSupported(): boolean;
  requestDevice(filters: HidDeviceFilter[]): Promise<HidDeviceHandle | null>;
  listDevices(filters?: HidDeviceFilter[]): Promise<HidDeviceHandle[]>;
}

export function formatHex(value: number, width = 4): string {
  return `0x${value.toString(16).toUpperCase().padStart(width, '0')}`;
}

export function formatBytes(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

export function matchesFilter(info: HidDeviceDescriptor, filter: HidDeviceFilter): boolean {
  if (info.vendorId !== filter.vendorId) return false;
  if (filter.productId !== undefined && info.productId !== filter.productId) return false;
  if (filter.usagePage !== undefined && info.usagePage !== filter.usagePage) return false;
  if (filter.usage !== undefined && info.usage !== filter.usage) return false;
  if (
    filter.interfaceNumber !== undefined &&
    info.interfaceNumber !== undefined &&
    info.interfaceNumber !== filter.interfaceNumber
  ) {
    return false;
  }
  return true;
}
