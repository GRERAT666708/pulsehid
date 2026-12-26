import type {
  HidCollectionInfo,
  HidDeviceDescriptor,
  HidDeviceFilter,
  HidDeviceHandle,
  HidTransport,
  InputReportListener,
  InputReportPacket,
} from '@pulsehid/hid-core';

interface WebHidCollectionInfo {
  usagePage: number;
  usage: number;
  inputReports?: Array<{ reportId: number; items: Array<{ reportSize: number; reportCount: number }> }>;
  outputReports?: Array<{ reportId: number; items: Array<{ reportSize: number; reportCount: number }> }>;
  featureReports?: Array<{ reportId: number; items: Array<{ reportSize: number; reportCount: number }> }>;
  children?: WebHidCollectionInfo[];
}

interface WebHidDeviceLike {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: WebHidCollectionInfo[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendFeatureReport(reportId: number, data: BufferSource): Promise<void>;
  receiveFeatureReport(reportId: number): Promise<DataView>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener(
    type: 'inputreport',
    listener: (ev: { reportId: number; data: DataView }) => void,
  ): void;
  removeEventListener(
    type: 'inputreport',
    listener: (ev: { reportId: number; data: DataView }) => void,
  ): void;
}

interface NavigatorWithHid {
  hid?: {
    requestDevice(options: { filters: HidDeviceFilter[] }): Promise<WebHidDeviceLike[]>;
    getDevices(): Promise<WebHidDeviceLike[]>;
  };
}

class WebHidDeviceHandle implements HidDeviceHandle {
  public readonly info: HidDeviceDescriptor;
  private readonly device: WebHidDeviceLike;
  private readonly inputQueue: InputReportPacket[] = [];
  private pendingWaiter: ((packet: InputReportPacket) => void) | null = null;
  private readonly queueHandler: (ev: { reportId: number; data: DataView }) => void;

  constructor(device: WebHidDeviceLike, preferredUsagePage?: number) {
    this.device = device;
    const collection =
      device.collections.find((c) => preferredUsagePage !== undefined && c.usagePage === preferredUsagePage) ??
      device.collections.find((c) => c.usagePage >= 0xff00) ??
      device.collections[0] ?? { usagePage: 0, usage: 0 };

    this.info = {
      id: `webhid-${device.vendorId.toString(16)}-${device.productId.toString(16)}-${collection.usagePage.toString(16)}`,
      vendorId: device.vendorId,
      productId: device.productId,
      productName: device.productName || 'USB HID Device',
      usagePage: collection.usagePage,
      usage: collection.usage,
      transportType: 'usb',
    };

    this.queueHandler = (ev) => {
      const bytes = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
      // Skip async 0xA0 live key-travel reports so they never starve 0xAA command replies;
      // onInputReport listeners still receive every 0xA0 report directly.
      if (bytes.length > 0 && bytes[0] === 0xa0) return;
      const packet: InputReportPacket = { reportId: ev.reportId, data: new Uint8Array(bytes) };
      if (this.pendingWaiter) {
        const resolve = this.pendingWaiter;
        this.pendingWaiter = null;
        resolve(packet);
      } else {
        this.inputQueue.push(packet);
        if (this.inputQueue.length > 64) this.inputQueue.shift();
      }
    };
  }

  get isOpen(): boolean {
    return this.device.opened;
  }

  getNativeWebHidDevice(): unknown {
    return this.device;
  }

  getCollections(): HidCollectionInfo[] {
    const normalize = (cols: WebHidCollectionInfo[] | undefined): HidCollectionInfo[] =>
      (cols ?? []).map((c) => ({
        usagePage: c.usagePage,
        usage: c.usage,
        inputReports: c.inputReports ?? [],
        outputReports: c.outputReports ?? [],
        featureReports: c.featureReports ?? [],
        children: normalize(c.children),
      }));
    return normalize(this.device.collections);
  }

  async open(): Promise<void> {
    if (!this.device.opened) {
      await this.device.open();
    }
    this.device.addEventListener('inputreport', this.queueHandler);
  }

  async close(): Promise<void> {
    this.device.removeEventListener('inputreport', this.queueHandler);
    if (this.device.opened) {
      await this.device.close();
    }
  }

  async sendFeatureReport(reportId: number, data: Uint8Array): Promise<void> {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    await this.device.sendFeatureReport(reportId, copy);
  }

  async receiveFeatureReport(reportId: number, expectedLength?: number): Promise<Uint8Array> {
    const view = await this.device.receiveFeatureReport(reportId);
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    // Normalize OS differences: strip leading reportId if present and length is expectedLength + 1
    if (
      expectedLength !== undefined &&
      bytes.length === expectedLength + 1 &&
      bytes[0] === reportId
    ) {
      return bytes.slice(1);
    }
    return new Uint8Array(bytes);
  }

  async sendOutputReport(reportId: number, data: Uint8Array): Promise<void> {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    await this.device.sendReport(reportId, copy);
  }

  async readInputReport(timeoutMs = 500): Promise<InputReportPacket | null> {
    const queued = this.inputQueue.shift();
    if (queued) return queued;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingWaiter) {
          this.pendingWaiter = null;
          resolve(null);
        }
      }, timeoutMs);
      this.pendingWaiter = (packet) => {
        clearTimeout(timer);
        resolve(packet);
      };
    });
  }

  onInputReport(listener: InputReportListener): () => void {
    const wrapped = (ev: { reportId: number; data: DataView }) => {
      const bytes = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
      listener(ev.reportId, new Uint8Array(bytes));
    };
    this.device.addEventListener('inputreport', wrapped);
    return () => {
      this.device.removeEventListener('inputreport', wrapped);
    };
  }
}

export class WebHidTransport implements HidTransport {
  public readonly kind = 'webhid' as const;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && Boolean((navigator as unknown as NavigatorWithHid).hid);
  }

  async requestDevice(filters: HidDeviceFilter[]): Promise<HidDeviceHandle | null> {
    const hid = (navigator as unknown as NavigatorWithHid).hid;
    if (!hid) return null;
    const devices = await hid.requestDevice({ filters });
    const first = devices[0];
    if (!first) return null;
    const matchedFilter = filters.find(
      (f) => f.vendorId === first.vendorId && (f.productId === undefined || f.productId === first.productId),
    );
    return new WebHidDeviceHandle(first, matchedFilter?.usagePage);
  }

  async listDevices(filters?: HidDeviceFilter[]): Promise<HidDeviceHandle[]> {
    const hid = (navigator as unknown as NavigatorWithHid).hid;
    if (!hid) return [];
    const devices = await hid.getDevices();
    const handles = devices.map((d) => new WebHidDeviceHandle(d));
    if (!filters || filters.length === 0) return handles;
    return handles.filter((h) =>
      filters.some(
        (f) =>
          f.vendorId === h.info.vendorId &&
          (f.productId === undefined || f.productId === h.info.productId) &&
          (f.usagePage === undefined || f.usagePage === h.info.usagePage),
      ),
    );
  }
}
