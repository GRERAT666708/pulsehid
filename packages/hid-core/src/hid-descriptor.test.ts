import { describe, expect, it } from 'vitest';
import {
  computeReportByteLength,
  findReportLengthInCollections,
  parseHidReportDescriptor,
} from './hid-descriptor.js';

describe('parseHidReportDescriptor', () => {
  it('parses numbered vendor feature reports (e.g., RealTek 0xFF01 with reports 0x11 and 0x12)', () => {
    // Usage Page (0xFF01), Usage (0x01), Collection (Application)
    //   Report ID (0x11), Usage Min (1), Usage Max (20), Report Size (8), Report Count (20), Feature (Data,Var,Abs)
    //   Report ID (0x12), Usage Min (1), Usage Max (64), Report Size (8), Report Count (64), Feature (Data,Var,Abs)
    // End Collection
    const descriptor = new Uint8Array([
      0x06, 0x01, 0xff, // Usage Page (0xFF01)
      0x09, 0x01, // Usage (0x01)
      0xa1, 0x01, // Collection (Application)
      0x85, 0x11, // Report ID (0x11)
      0x75, 0x08, // Report Size (8)
      0x95, 0x14, // Report Count (20)
      0xb1, 0x02, // Feature
      0x85, 0x12, // Report ID (0x12)
      0x75, 0x08, // Report Size (8)
      0x95, 0x40, // Report Count (64)
      0xb1, 0x02, // Feature
      0xc0, // End Collection
    ]);

    const parsed = parseHidReportDescriptor(descriptor);
    expect(parsed.hasNumberedReports).toBe(true);
    expect(parsed.collections).toHaveLength(1);
    const col = parsed.collections[0]!;
    expect(col.usagePage).toBe(0xff01);
    expect(col.usage).toBe(0x01);
    expect(col.featureReports.map((r) => r.reportId)).toEqual([0x11, 0x12]);
    expect(computeReportByteLength(col.featureReports[0]!)).toBe(20);
    expect(computeReportByteLength(col.featureReports[1]!)).toBe(64);
    expect(findReportLengthInCollections(parsed.collections, 'feature', 0x12)).toBe(64);
  });

  it('parses unnumbered 64-byte raw HID interrupt input/output reports (e.g., VIA 0xFF60 / MCHOSE 0x0001)', () => {
    const descriptor = new Uint8Array([
      0x06, 0x60, 0xff, // Usage Page (0xFF60)
      0x09, 0x61, // Usage (0x61)
      0xa1, 0x01, // Collection (Application)
      0x09, 0x62, // Usage (0x62)
      0x75, 0x08, // Report Size (8)
      0x95, 0x20, // Report Count (32)
      0x81, 0x02, // Input
      0x09, 0x63, // Usage (0x63)
      0x75, 0x08, // Report Size (8)
      0x95, 0x20, // Report Count (32)
      0x91, 0x02, // Output
      0xc0, // End Collection
    ]);

    const parsed = parseHidReportDescriptor(descriptor);
    expect(parsed.hasNumberedReports).toBe(false);
    expect(parsed.collections).toHaveLength(1);
    const col = parsed.collections[0]!;
    expect(col.usagePage).toBe(0xff60);
    expect(col.usage).toBe(0x61);
    expect(col.inputReports).toHaveLength(1);
    expect(col.inputReports[0]!.reportId).toBe(0);
    expect(findReportLengthInCollections(parsed.collections, 'input', 0)).toBe(32);
    expect(findReportLengthInCollections(parsed.collections, 'output', 0)).toBe(32);
  });

  it('supports Push/Pop global stack and multiple top-level collections (e.g., Logitech HID++ 0x10/0x11)', () => {
    const descriptor = new Uint8Array([
      0x06, 0x00, 0xff, // Usage Page (0xFF00)
      0x09, 0x01, // Usage (0x01)
      0xa1, 0x01, // Collection
      0xa4, // Push
      0x85, 0x10, // Report ID 0x10 (short HID++)
      0x75, 0x08,
      0x95, 0x06,
      0x81, 0x00, // Input 6B
      0x91, 0x00, // Output 6B
      0xb4, // Pop
      0xc0, // End Collection
      0x06, 0x00, 0xff, // Usage Page (0xFF00)
      0x09, 0x02, // Usage (0x02)
      0xa1, 0x01, // Collection
      0x85, 0x11, // Report ID 0x11 (long HID++)
      0x75, 0x08,
      0x95, 0x13,
      0x81, 0x00, // Input 19B
      0x91, 0x00, // Output 19B
      0xc0, // End Collection
    ]);

    const parsed = parseHidReportDescriptor(descriptor);
    expect(parsed.hasNumberedReports).toBe(true);
    expect(parsed.collections).toHaveLength(2);
    expect(findReportLengthInCollections(parsed.collections, 'output', 0x10)).toBe(6);
    expect(findReportLengthInCollections(parsed.collections, 'input', 0x11)).toBe(19);
  });
});
