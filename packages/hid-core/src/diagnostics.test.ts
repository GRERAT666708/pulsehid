import { describe, expect, it } from 'vitest';
import { buildGitHubDeviceReportUrl, buildSanitizedDeviceReport } from './diagnostics.js';

describe('buildSanitizedDeviceReport', () => {
  it('omits device paths and serial fields while preserving VID/PID and parsed descriptor reports', () => {
    const rawDescriptor = new Uint8Array([
      0x06, 0x01, 0xff,
      0x09, 0x01,
      0xa1, 0x01,
      0x85, 0x11,
      0x75, 0x08,
      0x95, 0x14,
      0xb1, 0x02,
      0xc0,
    ]);

    const report = buildSanitizedDeviceReport(
      [
        {
          info: {
            id: 'IOService:/AppleARMPE/usb-drd0@82280000/SECRET_SERIAL_12345',
            vendorId: 0x3837,
            productId: 0x100a,
            productName: 'MCHOSE A7 V2 Pro',
            manufacturerName: 'MCHOSE',
            usagePage: 0xff01,
            usage: 0x0001,
            interfaceNumber: 2,
            transportType: 'dongle-2.4g',
          },
          rawDescriptor,
        },
      ],
      { appVersion: '0.2.0', runtime: 'tauri-macos' },
    );

    const json = JSON.stringify(report);
    expect(json).not.toContain('IOService');
    expect(json).not.toContain('SECRET_SERIAL_12345');
    expect(report.interfaces).toHaveLength(1);
    expect(report.interfaces[0]!.vendorIdHex).toBe('0x3837');
    expect(report.interfaces[0]!.productIdHex).toBe('0x100A');
    expect(report.interfaces[0]!.hasNumberedReports).toBe(true);
    expect(report.interfaces[0]!.collections[0]!.featureReports[0]).toEqual({
      reportIdHex: '0x11',
      byteLength: 20,
    });

    const issueUrl = buildGitHubDeviceReportUrl(report);
    expect(issueUrl).toContain('https://github.com/GRERAT666708/pulsehid/issues/new?');
    expect(issueUrl).toContain('0x3837');
    expect(issueUrl).not.toContain('SECRET_SERIAL_12345');
  });
});
