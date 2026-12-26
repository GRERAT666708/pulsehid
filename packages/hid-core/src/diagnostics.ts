import { computeReportByteLength, parseHidReportDescriptor } from './hid-descriptor.js';
import { formatBytes, formatHex, type HidCollectionInfo, type HidDeviceDescriptor } from './transport.js';

export interface SanitizedHidCollectionSummary {
  usagePageHex: string;
  usageHex: string;
  inputReports: Array<{ reportIdHex: string; byteLength: number }>;
  outputReports: Array<{ reportIdHex: string; byteLength: number }>;
  featureReports: Array<{ reportIdHex: string; byteLength: number }>;
}

export interface SanitizedHidInterfaceReport {
  vendorIdHex: string;
  productIdHex: string;
  productName: string;
  manufacturerName?: string;
  usagePageHex: string;
  usageHex: string;
  interfaceNumber?: number;
  transportType: HidDeviceDescriptor['transportType'];
  hasNumberedReports: boolean;
  collections: SanitizedHidCollectionSummary[];
  reportDescriptorHex?: string;
}

export interface DeviceDiagnosticReportV1 {
  schemaVersion: 1;
  appName: 'PulseHID';
  appVersion: string;
  runtime: 'tauri-macos' | 'webhid';
  generatedAt: string;
  privacyNotice: string;
  interfaces: SanitizedHidInterfaceReport[];
}

export interface DiagnosticInputEntry {
  info: HidDeviceDescriptor;
  collections?: HidCollectionInfo[];
  rawDescriptor?: Uint8Array | null;
}

function summarizeCollections(collections: readonly HidCollectionInfo[]): SanitizedHidCollectionSummary[] {
  return collections.map((c) => ({
    usagePageHex: formatHex(c.usagePage, 4),
    usageHex: formatHex(c.usage, 4),
    inputReports: c.inputReports.map((r) => ({
      reportIdHex: formatHex(r.reportId, 2),
      byteLength: computeReportByteLength(r),
    })),
    outputReports: c.outputReports.map((r) => ({
      reportIdHex: formatHex(r.reportId, 2),
      byteLength: computeReportByteLength(r),
    })),
    featureReports: c.featureReports.map((r) => ({
      reportIdHex: formatHex(r.reportId, 2),
      byteLength: computeReportByteLength(r),
    })),
  }));
}

/**
 * Builds a strictly sanitized device diagnostic report for community device requests.
 * Never includes USB bus paths, OS user paths, or hardware serial numbers.
 */
export function buildSanitizedDeviceReport(
  entries: DiagnosticInputEntry[],
  opts: { appVersion: string; runtime: 'tauri-macos' | 'webhid' },
): DeviceDiagnosticReportV1 {
  const interfaces: SanitizedHidInterfaceReport[] = entries.map(({ info, collections, rawDescriptor }) => {
    let resolvedCollections = collections ?? [];
    let hasNumberedReports = false;
    if (rawDescriptor && rawDescriptor.length > 0) {
      const parsed = parseHidReportDescriptor(rawDescriptor);
      if (parsed.collections.length > 0) {
        resolvedCollections = parsed.collections;
      }
      hasNumberedReports = parsed.hasNumberedReports;
    } else {
      hasNumberedReports = resolvedCollections.some(
        (c) =>
          c.inputReports.some((r) => r.reportId > 0) ||
          c.outputReports.some((r) => r.reportId > 0) ||
          c.featureReports.some((r) => r.reportId > 0),
      );
    }

    return {
      vendorIdHex: formatHex(info.vendorId, 4),
      productIdHex: formatHex(info.productId, 4),
      productName: info.productName || 'Unknown HID Device',
      manufacturerName: info.manufacturerName || undefined,
      usagePageHex: formatHex(info.usagePage, 4),
      usageHex: formatHex(info.usage, 4),
      interfaceNumber: info.interfaceNumber,
      transportType: info.transportType,
      hasNumberedReports,
      collections: summarizeCollections(resolvedCollections),
      reportDescriptorHex:
        rawDescriptor && rawDescriptor.length > 0 ? formatBytes(rawDescriptor) : undefined,
    };
  });

  return {
    schemaVersion: 1,
    appName: 'PulseHID',
    appVersion: opts.appVersion,
    runtime: opts.runtime,
    generatedAt: new Date().toISOString(),
    privacyNotice: 'Sanitized by PulseHID: serial numbers, USB topology paths, and local system paths are omitted.',
    interfaces,
  };
}

export function buildGitHubDeviceReportUrl(
  report: DeviceDiagnosticReportV1,
  repoUrl = 'https://github.com/GRERAT666708/pulsehid',
): string {
  const primary = report.interfaces[0];
  const title = primary
    ? `[Device Request] ${primary.productName} (${primary.vendorIdHex}:${primary.productIdHex})`
    : '[Device Request] New HID Peripheral';

  // Keep URL well within browser/GitHub query length limits
  const compactReport: DeviceDiagnosticReportV1 = {
    ...report,
    interfaces: report.interfaces.slice(0, 6).map((item) => ({
      ...item,
      reportDescriptorHex:
        item.reportDescriptorHex && item.reportDescriptorHex.length > 900
          ? `${item.reportDescriptorHex.slice(0, 900)} ... (truncated, attach full JSON if needed)`
          : item.reportDescriptorHex,
    })),
  };

  const body = [
    '### Peripheral Info',
    `- **Brand & Model**: ${primary?.productName ?? '(please fill in)'}`,
    `- **Connection Mode**: Wired USB / 2.4G Dongle / Bluetooth (please specify)`,
    `- **Runtime**: \`${report.runtime}\` (PulseHID v${report.appVersion})`,
    '',
    '### Sanitized HID Diagnostic Report',
    '```json',
    JSON.stringify(compactReport, null, 2),
    '```',
  ].join('\n');

  const params = new URLSearchParams({
    title,
    labels: 'device-support',
    body,
  });
  return `${repoUrl.replace(/\/$/, '')}/issues/new?${params.toString()}`;
}
