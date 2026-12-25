import { describe, expect, it } from 'vitest';
import {
  MockHidDeviceHandle,
  ProtocolRangeError,
  ProtocolWriteBlockedError,
} from '@pulsehid/hid-core';
import {
  decodeInvertedPayload,
  decodeSensorFlags,
  encodeInvertedPayload,
  LONG_PAYLOAD_LENGTH,
  REPORT_ID_LONG,
  REPORT_ID_SHORT,
  SHORT_PAYLOAD_LENGTH,
} from './codec.js';
import { REALTEK_0X3837_DEVICES } from './devices.js';
import {
  CMD_READ_BATTERY,
  CMD_READ_FULL_CONFIG,
  CMD_READ_VERSION,
  CMD_WRITE_BUTTON,
  CMD_WRITE_DPI,
  CMD_WRITE_POLLING_RATE,
  Realtek0x3837MouseProtocol,
} from './protocol.js';

describe('RealTek 0x3837 20B/64B inverted codec', () => {
  it('encodes 20-byte short payload and 64-byte long payload with bitwise inversion', () => {
    const shortEnc = encodeInvertedPayload(0x06, [0x01, 0xaa], SHORT_PAYLOAD_LENGTH);
    expect(shortEnc.length).toBe(20);
    expect(shortEnc[0]).toBe(0x06 ^ 0xff);
    expect(shortEnc[19]).toBe(0xff);

    const longEnc = encodeInvertedPayload(0x67, [], LONG_PAYLOAD_LENGTH);
    expect(longEnc.length).toBe(64);
    expect(decodeInvertedPayload(longEnc)[0]).toBe(0x67);
  });

  it('decodes sensor flags from real hardware 0xDE byte', () => {
    const flags = decodeSensorFlags(0xde);
    expect(flags).toEqual({
      rippleControl: true,
      angleSnapping: true,
      motionSync: true,
    });
  });
});

describe('Realtek0x3837MouseProtocol against real A7 V2 Pro captured frames', () => {
  const profile = REALTEK_0X3837_DEVICES[0];

  function createCapturedA7Mock() {
    // Real decoded payloads captured from physical MCHOSE A7 V2 Pro (fw 5.42.2.4)
    const versionReply = [
      CMD_READ_VERSION,
      8,
      0x35, 0x2e, 0x34, 0x32, 0x2e, 0x32, 0x2e, 0x34,
    ];
    const batteryReply = [
      CMD_READ_BATTERY,
      0x37, 0x38, 0x18, 0x40, 0x05, 0x2a, 0x02, 0x04, 0x09, 0x10, 0x00, 0x11,
    ];
    const configReply = [
      CMD_READ_FULL_CONFIG,
      0x00, 0x52, 0x22, 0x02,
      0x90, 0x01, 0xc2, 0x01, 0xb0, 0x04, 0x80, 0x0c, 0x00, 0x19, 0x90, 0x65,
      0x06, 0xde, 0x08, 0x03,
      0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00,
      0x30, 0x00, 0x00, 0x00, 0x40, 0x00, 0x00, 0x00, 0x50, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x80,
      0x90, 0x01, 0xc2, 0x01, 0xb0, 0x04, 0x80, 0x0c, 0x00, 0x19, 0x90, 0x65,
    ];

    return new MockHidDeviceHandle(
      {
        id: 'mock-a7-v2-pro',
        vendorId: profile.vendorId,
        productId: profile.productId,
        productName: profile.displayName,
        usagePage: profile.usagePage,
        usage: profile.usage ?? 0x0001,
        transportType: 'dongle-2.4g',
      },
      (reportId, lastWritten) => {
        const len = reportId === REPORT_ID_LONG ? LONG_PAYLOAD_LENGTH : SHORT_PAYLOAD_LENGTH;
        const req = lastWritten ? decodeInvertedPayload(lastWritten) : new Uint8Array(len);
        const cmd = req[0];
        if (cmd === CMD_READ_VERSION) return encodeInvertedPayload(cmd, versionReply.slice(1), len);
        if (cmd === CMD_READ_BATTERY) return encodeInvertedPayload(cmd, batteryReply.slice(1), len);
        if (cmd === CMD_READ_FULL_CONFIG) return encodeInvertedPayload(cmd, configReply.slice(1), len);
        return encodeInvertedPayload(cmd, Array.from(req.slice(1)), len);
      },
    );
  }

  it('decodes real A7 V2 Pro firmware, battery, DPI stages, rates, debounce, and sleep', async () => {
    const protocol = new Realtek0x3837MouseProtocol(profile);
    const handle = createCapturedA7Mock();
    await handle.open();

    const cfg = await protocol.readConfig(handle, { readOnly: true, pacingDelayMs: 0 });
    expect(cfg.firmwareVersion).toBe('5.42.2.4');
    expect(cfg.innerPid).toBe(0x4018);
    expect(cfg.battery?.percent).toBe(16);
    expect(cfg.battery?.charging).toBe(false);
    expect(cfg.battery?.linkState).toBe('online');
    expect(cfg.wiredPollingRateHz).toBe(8000);
    expect(cfg.wirelessPollingRateHz).toBe(1000);
    expect(cfg.activeDpiStage).toBe(2);
    expect(cfg.dpiStages.map((s) => s.dpiX)).toEqual([400, 450, 1200, 3200, 6400, 26000]);
    expect(cfg.debounceMs).toBe(8);
    expect(cfg.sleepMinutes).toBe(3);
    expect(cfg.motionSync).toBe(true);
  });

  it('blocks writes in readOnly mode and validates polling rate / DPI bounds', async () => {
    const protocol = new Realtek0x3837MouseProtocol(profile);
    const handle = createCapturedA7Mock();
    await handle.open();

    await expect(
      protocol.setPollingRate(handle, 1000, 1000, { readOnly: true, pacingDelayMs: 0 }),
    ).rejects.toThrow(ProtocolWriteBlockedError);

    await expect(
      protocol.setPollingRate(handle, 250, 1000, { readOnly: false, pacingDelayMs: 0 }),
    ).rejects.toThrow(ProtocolRangeError);

    await expect(
      protocol.setDebounce(handle, 99, { readOnly: false, pacingDelayMs: 0 }),
    ).rejects.toThrow(ProtocolRangeError);

    expect(handle.sentFeatureReports.length).toBe(0);
  });

  it('uses Report 0x11 for square DPI and Report 0x12 for independent X/Y DPI', async () => {
    const protocol = new Realtek0x3837MouseProtocol(profile);
    const handle = createCapturedA7Mock();
    await handle.open();

    const squareStages = [400, 800, 1200, 1600, 3200, 6400].map((v, i) => ({
      index: i,
      dpiX: v,
      dpiY: v,
    }));
    await protocol.setDpiConfig(
      handle,
      { wiredDpiStage: 1, wirelessDpiStage: 1, dpiStageCount: 6, dpiStages: squareStages },
      { readOnly: false, pacingDelayMs: 0 },
    );
    expect(handle.sentFeatureReports[0]?.reportId).toBe(REPORT_ID_SHORT);
    expect(decodeInvertedPayload(handle.sentFeatureReports[0]!.data)[0]).toBe(CMD_WRITE_DPI);

    const splitStages = squareStages.map((s, i) => (i === 1 ? { ...s, dpiY: 1000 } : s));
    await protocol.setDpiConfig(
      handle,
      { wiredDpiStage: 1, wirelessDpiStage: 1, dpiStageCount: 6, dpiStages: splitStages },
      { readOnly: false, pacingDelayMs: 0 },
    );
    expect(handle.sentFeatureReports[1]?.reportId).toBe(REPORT_ID_LONG);
    const splitDecoded = decodeInvertedPayload(handle.sentFeatureReports[1]!.data);
    expect(splitDecoded[17]).toBe(1);
    expect(splitDecoded[20] | (splitDecoded[21] << 8)).toBe(1000);
  });

  it('exports and restores JSON config backup cleanly', async () => {
    const protocol = new Realtek0x3837MouseProtocol(profile);
    const handle = createCapturedA7Mock();
    await handle.open();

    const cfg = await protocol.readConfig(handle, { readOnly: true, pacingDelayMs: 0 });
    const backup = protocol.exportBackup(cfg);
    backup.config.wirelessPollingRateHz = 2000;
    backup.config.debounceMs = 4;

    const restored = await protocol.applyBackup(handle, backup, cfg, {
      readOnly: false,
      pacingDelayMs: 0,
    });
    expect(restored.wirelessPollingRateHz).toBe(2000);
    expect(restored.debounceMs).toBe(4);
    expect(
      handle.sentFeatureReports.some(
        (r) => r.reportId === REPORT_ID_SHORT && decodeInvertedPayload(r.data)[0] === CMD_WRITE_POLLING_RATE,
      ),
    ).toBe(true);
  });

  it('parses all 6 factory mouse buttons, remaps side button via 0x12 0x52, and blocks removing the last Left Click', async () => {
    const protocol = new Realtek0x3837MouseProtocol(profile);
    const handle = createCapturedA7Mock();
    await handle.open();

    const cfg = await protocol.readConfig(handle, { readOnly: true, pacingDelayMs: 0 });
    expect(cfg.buttons.length).toBe(6);
    expect(cfg.buttons[0].actionKind).toBe('default');

    // Removing the only Left Click must throw ProtocolRangeError
    await expect(
      protocol.setButtonMapping(
        handle,
        0,
        { actionKind: 'disabled', rawType: 7, rawValue: 0, label: '禁用' },
        cfg.buttons,
        { readOnly: false, pacingDelayMs: 0 },
      ),
    ).rejects.toThrow(ProtocolRangeError);

    // Remapping side button 3 (Back) to Copy (Cmd+C) sends 0x12 0x52
    await protocol.setButtonMapping(
      handle,
      3,
      { actionKind: 'key-combo', rawType: 0x05, rawValue: 0x000806, label: '复制 (⌘C)' },
      cfg.buttons,
      { readOnly: false, pacingDelayMs: 0 },
    );
    const lastTx = handle.sentFeatureReports[handle.sentFeatureReports.length - 1]!;
    expect(lastTx.reportId).toBe(REPORT_ID_LONG);
    const dec = decodeInvertedPayload(lastTx.data);
    expect(dec[0]).toBe(CMD_WRITE_BUTTON);
    expect(dec[1]).toBe(3);
    expect(dec[3]).toBe(0x05);
    expect(dec[4]).toBe(0x06);
    expect(dec[5]).toBe(0x08);
  });
});
