import {
  buildFallbackCollections,
  findReportLengthInCollections,
  parseHidReportDescriptor,
} from './hid-descriptor.js';
import type { HidCollectionInfo, HidDeviceHandle } from './transport.js';

export interface WebHidInputReportEventLike {
  readonly device: WebHidDeviceShimLike;
  readonly reportId: number;
  readonly data: DataView;
}

export interface WebHidDeviceShimLike {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly opened: boolean;
  readonly collections: readonly HidCollectionInfo[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  sendFeatureReport(reportId: number, data: BufferSource): Promise<void>;
  receiveFeatureReport(reportId: number): Promise<DataView>;
  addEventListener(type: 'inputreport', listener: (event: WebHidInputReportEventLike) => void): void;
  removeEventListener(
    type: 'inputreport',
    listener: (event: WebHidInputReportEventLike) => void,
  ): void;
}

function toUint8Array(data: BufferSource): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/**
 * Wraps a PulseHID HidDeviceHandle (e.g. Tauri native hidapi or Mock) behind
 * a standard WebHID HIDDevice interface so @openmouse/protocol and
 * @openmouse/keyboard-protocol drivers run identically on macOS desktop and web.
 */
export class HidDeviceWebHidShim implements WebHidDeviceShimLike {
  public readonly vendorId: number;
  public readonly productId: number;
  public readonly productName: string;
  public readonly collections: readonly HidCollectionInfo[];

  private readonly handle: HidDeviceHandle;
  private readonly listeners = new Map<
    (event: WebHidInputReportEventLike) => void,
    () => void
  >();

  constructor(handle: HidDeviceHandle, collections: readonly HidCollectionInfo[]) {
    this.handle = handle;
    this.vendorId = handle.info.vendorId;
    this.productId = handle.info.productId;
    this.productName = handle.info.productName;
    this.collections = collections;
  }

  get opened(): boolean {
    return this.handle.isOpen;
  }

  async open(): Promise<void> {
    if (!this.handle.isOpen) {
      await this.handle.open();
    }
  }

  async close(): Promise<void> {
    for (const unsub of this.listeners.values()) {
      unsub();
    }
    this.listeners.clear();
    if (this.handle.isOpen) {
      await this.handle.close();
    }
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    await this.handle.sendOutputReport(reportId, toUint8Array(data));
  }

  async sendFeatureReport(reportId: number, data: BufferSource): Promise<void> {
    await this.handle.sendFeatureReport(reportId, toUint8Array(data));
  }

  async receiveFeatureReport(reportId: number): Promise<DataView> {
    const expectedLen =
      findReportLengthInCollections(this.collections, 'feature', reportId) ?? 64;
    const bytes = await this.handle.receiveFeatureReport(reportId, expectedLen);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  addEventListener(
    type: 'inputreport',
    listener: (event: WebHidInputReportEventLike) => void,
  ): void {
    if (type !== 'inputreport' || this.listeners.has(listener)) return;
    const unsub = this.handle.onInputReport((reportId, data) => {
      listener({
        device: this,
        reportId,
        data: new DataView(data.buffer, data.byteOffset, data.byteLength),
      });
    });
    this.listeners.set(listener, unsub);
  }

  removeEventListener(
    type: 'inputreport',
    listener: (event: WebHidInputReportEventLike) => void,
  ): void {
    if (type !== 'inputreport') return;
    const unsub = this.listeners.get(listener);
    if (unsub) {
      unsub();
      this.listeners.delete(listener);
    }
  }
}

export interface ResolvedWebHidHandle {
  device: WebHidDeviceShimLike;
  collections: HidCollectionInfo[];
  hasNumberedReports: boolean;
  rawDescriptor: Uint8Array | null;
}

/**
 * Resolves a PulseHID HidDeviceHandle into a WebHID-compatible HIDDevice object:
 * - On browser WebHID: returns the native HIDDevice directly (zero double-shimming).
 * - On macOS Tauri desktop / Mock: reads & parses the USB HID Report Descriptor
 *   and returns a HidDeviceWebHidShim with accurate HIDCollectionInfo metadata.
 */
export async function resolveWebHidDevice(handle: HidDeviceHandle): Promise<ResolvedWebHidHandle> {
  const native = handle.getNativeWebHidDevice?.() as WebHidDeviceShimLike | undefined;
  if (native) {
    const collections = [...(native.collections ?? [])];
    const hasNumberedReports = collections.some(
      (c) =>
        c.inputReports.some((r) => r.reportId > 0) ||
        c.outputReports.some((r) => r.reportId > 0) ||
        c.featureReports.some((r) => r.reportId > 0),
    );
    return {
      device: native,
      collections,
      hasNumberedReports,
      rawDescriptor: null,
    };
  }

  let rawDescriptor: Uint8Array | null = null;
  let collections: HidCollectionInfo[] =
    handle.getCollections?.() ??
    buildFallbackCollections(handle.info.usagePage, handle.info.usage);
  let hasNumberedReports = false;

  if (handle.getReportDescriptor) {
    try {
      rawDescriptor = await handle.getReportDescriptor();
      if (rawDescriptor && rawDescriptor.length > 0) {
        const parsed = parseHidReportDescriptor(rawDescriptor);
        if (parsed.collections.length > 0) {
          collections = parsed.collections;
        }
        hasNumberedReports = parsed.hasNumberedReports;
      }
    } catch {
      // Fallback to usagePage/usage collection if OS denies descriptor read (e.g. boot keyboard)
    }
  }

  handle.setNumberedReports?.(hasNumberedReports);

  return {
    device: new HidDeviceWebHidShim(handle, collections),
    collections,
    hasNumberedReports,
    rawDescriptor,
  };
}
