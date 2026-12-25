import type {
  HidDeviceDescriptor,
  HidDeviceFilter,
  HidDeviceHandle,
  HidTransport,
  InputReportListener,
  InputReportPacket,
} from './transport.js';
import { matchesFilter } from './transport.js';

export type MockFeatureHandler = (
  reportId: number,
  lastWritten?: Uint8Array,
) => Uint8Array;

export type MockOutputHandler = (
  reportId: number,
  written: Uint8Array,
) => InputReportPacket | null;

export class MockHidDeviceHandle implements HidDeviceHandle {
  public readonly info: HidDeviceDescriptor;
  public isOpen = false;
  public readonly sentFeatureReports: Array<{ reportId: number; data: Uint8Array }> = [];
  public readonly sentOutputReports: Array<{ reportId: number; data: Uint8Array }> = [];

  private readonly lastWrittenByReport = new Map<number, Uint8Array>();
  private readonly listeners = new Set<InputReportListener>();
  private readonly inputQueue: InputReportPacket[] = [];
  private readonly featureHandler?: MockFeatureHandler;
  private readonly outputHandler?: MockOutputHandler;

  constructor(
    info: HidDeviceDescriptor,
    featureHandler?: MockFeatureHandler,
    outputHandler?: MockOutputHandler,
  ) {
    this.info = info;
    this.featureHandler = featureHandler;
    this.outputHandler = outputHandler;
  }

  async open(): Promise<void> {
    this.isOpen = true;
  }

  async close(): Promise<void> {
    this.isOpen = false;
  }

  async sendFeatureReport(reportId: number, data: Uint8Array): Promise<void> {
    if (!this.isOpen) throw new Error('Mock HID device is not open');
    const copy = new Uint8Array(data);
    this.sentFeatureReports.push({ reportId, data: copy });
    this.lastWrittenByReport.set(reportId, copy);
  }

  async receiveFeatureReport(reportId: number): Promise<Uint8Array> {
    if (!this.isOpen) throw new Error('Mock HID device is not open');
    if (!this.featureHandler) return new Uint8Array(0);
    return new Uint8Array(this.featureHandler(reportId, this.lastWrittenByReport.get(reportId)));
  }

  async sendOutputReport(reportId: number, data: Uint8Array): Promise<void> {
    if (!this.isOpen) throw new Error('Mock HID device is not open');
    const copy = new Uint8Array(data);
    this.sentOutputReports.push({ reportId, data: copy });
    if (this.outputHandler) {
      const reply = this.outputHandler(reportId, copy);
      if (reply) {
        this.emitInputReport(reply.reportId, reply.data);
      }
    }
  }

  async readInputReport(): Promise<InputReportPacket | null> {
    if (!this.isOpen) throw new Error('Mock HID device is not open');
    return this.inputQueue.shift() ?? null;
  }

  onInputReport(listener: InputReportListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emitInputReport(reportId: number, data: Uint8Array): void {
    const packet: InputReportPacket = { reportId, data: new Uint8Array(data) };
    this.inputQueue.push(packet);
    for (const listener of this.listeners) {
      listener(reportId, new Uint8Array(data));
    }
  }
}

export class MockHidTransport implements HidTransport {
  public readonly kind = 'mock' as const;
  private readonly handles: MockHidDeviceHandle[];

  constructor(handles: MockHidDeviceHandle[]) {
    this.handles = handles;
  }

  isSupported(): boolean {
    return true;
  }

  async requestDevice(filters: HidDeviceFilter[]): Promise<HidDeviceHandle | null> {
    const matched = await this.listDevices(filters);
    return matched[0] ?? null;
  }

  async listDevices(filters?: HidDeviceFilter[]): Promise<HidDeviceHandle[]> {
    if (!filters || filters.length === 0) return [...this.handles];
    return this.handles.filter((h) => filters.some((f) => matchesFilter(h.info, f)));
  }
}
