import type { HidCollectionInfo, HidReportInfo, HidReportItemInfo } from './transport.js';

interface MutableReportInfo {
  reportId: number;
  items: HidReportItemInfo[];
}

interface MutableCollection {
  usagePage: number;
  usage: number;
  inputReports: Map<number, MutableReportInfo>;
  outputReports: Map<number, MutableReportInfo>;
  featureReports: Map<number, MutableReportInfo>;
  children: MutableCollection[];
}

interface GlobalState {
  usagePage: number;
  reportSize: number;
  reportCount: number;
  reportId: number;
}

export interface ParsedHidDescriptor {
  collections: HidCollectionInfo[];
  hasNumberedReports: boolean;
}

function readUnsigned(bytes: Uint8Array, offset: number, size: number): number {
  let value = 0;
  for (let i = 0; i < size; i++) {
    value |= (bytes[offset + i] ?? 0) << (8 * i);
  }
  return value >>> 0;
}

function addReportItem(
  target: Map<number, MutableReportInfo>,
  reportId: number,
  reportSize: number,
  reportCount: number,
): void {
  if (reportSize <= 0 || reportCount <= 0) return;
  let info = target.get(reportId);
  if (!info) {
    info = { reportId, items: [] };
    target.set(reportId, info);
  }
  info.items.push({ reportSize, reportCount });
}

function freezeCollection(col: MutableCollection): HidCollectionInfo {
  const toSorted = (map: Map<number, MutableReportInfo>): HidReportInfo[] =>
    Array.from(map.values())
      .sort((a, b) => a.reportId - b.reportId)
      .map((r) => ({ reportId: r.reportId, items: [...r.items] }));

  return {
    usagePage: col.usagePage,
    usage: col.usage,
    inputReports: toSorted(col.inputReports),
    outputReports: toSorted(col.outputReports),
    featureReports: toSorted(col.featureReports),
    children: col.children.map(freezeCollection),
  };
}

/**
 * Pure TypeScript USB HID 1.11 Report Descriptor parser.
 * Produces WebHID-compatible HIDCollectionInfo trees so browser WebHID drivers
 * (including @openmouse/protocol and @openmouse/keyboard-protocol) work seamlessly
 * over native macOS IOKit / hidapi handles.
 */
export function parseHidReportDescriptor(bytes: Uint8Array): ParsedHidDescriptor {
  const topLevel: MutableCollection[] = [];
  const collectionStack: MutableCollection[] = [];
  const globalStack: GlobalState[] = [];

  let global: GlobalState = {
    usagePage: 0,
    reportSize: 0,
    reportCount: 0,
    reportId: 0,
  };
  let localUsages: number[] = [];
  let localUsageMin: number | null = null;
  let hasNumberedReports = false;

  let i = 0;
  while (i < bytes.length) {
    const prefix = bytes[i++];
    if (prefix === 0xfe) {
      // Long item: [0xFE, dataSize, longItemTag, ...data]
      const dataSize = bytes[i] ?? 0;
      i += 2 + dataSize;
      continue;
    }

    const sizeCode = prefix & 0x03;
    const dataSize = sizeCode === 3 ? 4 : sizeCode;
    const itemType = (prefix >> 2) & 0x03; // 0=Main, 1=Global, 2=Local
    const tag = (prefix >> 4) & 0x0f;

    if (i + dataSize > bytes.length) break;
    const value = readUnsigned(bytes, i, dataSize);
    i += dataSize;

    if (itemType === 1) {
      // Global items
      switch (tag) {
        case 0x0: // Usage Page
          global.usagePage = value & 0xffff;
          break;
        case 0x7: // Report Size
          global.reportSize = value;
          break;
        case 0x8: // Report ID
          global.reportId = value & 0xff;
          if (global.reportId > 0) hasNumberedReports = true;
          break;
        case 0x9: // Report Count
          global.reportCount = value;
          break;
        case 0xa: // Push
          globalStack.push({ ...global });
          break;
        case 0xb: // Pop
          if (globalStack.length > 0) {
            global = globalStack.pop()!;
          }
          break;
        default:
          break;
      }
    } else if (itemType === 2) {
      // Local items
      switch (tag) {
        case 0x0: // Usage
          localUsages.push(value);
          break;
        case 0x1: // Usage Minimum
          localUsageMin = value;
          break;
        default:
          break;
      }
    } else if (itemType === 0) {
      // Main items
      const current = collectionStack[collectionStack.length - 1];
      switch (tag) {
        case 0xa: {
          // Collection
          const rawUsage = localUsages[0] ?? localUsageMin ?? 0;
          const usagePage = rawUsage > 0xffff ? (rawUsage >>> 16) & 0xffff : global.usagePage;
          const usage = rawUsage & 0xffff;
          const col: MutableCollection = {
            usagePage,
            usage,
            inputReports: new Map(),
            outputReports: new Map(),
            featureReports: new Map(),
            children: [],
          };
          if (current) {
            current.children.push(col);
          } else {
            topLevel.push(col);
          }
          collectionStack.push(col);
          break;
        }
        case 0xc: // End Collection
          if (collectionStack.length > 0) {
            collectionStack.pop();
          }
          break;
        case 0x8: // Input
          if (current) {
            addReportItem(current.inputReports, global.reportId, global.reportSize, global.reportCount);
          }
          break;
        case 0x9: // Output
          if (current) {
            addReportItem(current.outputReports, global.reportId, global.reportSize, global.reportCount);
          }
          break;
        case 0xb: // Feature
          if (current) {
            addReportItem(current.featureReports, global.reportId, global.reportSize, global.reportCount);
          }
          break;
        default:
          break;
      }
      // USB HID 1.11 §6.2.2.8: Local items are cleared after every Main item.
      localUsages = [];
      localUsageMin = null;
    }
  }

  return {
    collections: topLevel.map(freezeCollection),
    hasNumberedReports,
  };
}

export function buildFallbackCollections(usagePage: number, usage: number): HidCollectionInfo[] {
  return [
    {
      usagePage,
      usage,
      inputReports: [],
      outputReports: [],
      featureReports: [],
      children: [],
    },
  ];
}

export function computeReportByteLength(report: HidReportInfo): number {
  let bits = 0;
  for (const item of report.items) {
    bits += item.reportSize * item.reportCount;
  }
  return Math.ceil(bits / 8);
}

/** Finds expected feature/output/input byte length for a specific reportId across collections. */
export function findReportLengthInCollections(
  collections: readonly HidCollectionInfo[],
  kind: 'input' | 'output' | 'feature',
  reportId: number,
): number | undefined {
  for (const col of collections) {
    const list =
      kind === 'input'
        ? col.inputReports
        : kind === 'output'
          ? col.outputReports
          : col.featureReports;
    const match = list.find((r) => r.reportId === reportId);
    if (match) {
      const len = computeReportByteLength(match);
      if (len > 0) return len;
    }
    const nested = findReportLengthInCollections(col.children, kind, reportId);
    if (nested !== undefined) return nested;
  }
  return undefined;
}
