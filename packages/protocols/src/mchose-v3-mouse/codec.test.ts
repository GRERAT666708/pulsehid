import { describe, expect, it } from 'vitest';
import { MockHidDeviceHandle, ProtocolRangeError, ProtocolWriteBlockedError } from '@pulsehid/hid-core';
import {
  CMD_V3_READ_BUTTONS,
  CMD_V3_READ_DEVICE_INFO,
  CMD_V3_READ_DPI,
  CMD_V3_READ_SETTINGS,
  CMD_V3_READ_VERSION,
  CMD_V3_WRITE_BUTTONS,
  CMD_V3_WRITE_DPI,
  CMD_V3_WRITE_SETTINGS,
  decodeV3DeviceInfo,
  decodeV3DpiTable,
  decodeV3RawButtons,
  decodeV3Reply,
  decodeV3Sensor,
  decodeV3Settings,
  encodeV3Body,
  encodeV3DpiTable,
  encodeV3RawButtons,
  encodeV3Sensor,
  encodeV3Settings,
  MCHOSE_V3_REPORT_ID,
  v3WireButtonsToUiMappings,
} from './codec.js';
import {
  buildMchoseV3ProfileForDescriptor,
  MCHOSE_V3_MODEL_SPECS,
  MCHOSE_V3_RECEIVER_PIDS,
  resolveMchoseV3ModelSpec,
} from './devices.js';
import { MchoseV3MouseProtocol } from './protocol.js';

function createMockA7V3ProHandle() {
  // Ground-truth captures from physical MCHOSE A7 V3 Pro (0x3837:0x1018, fw V17)
  let settingsBytes = new Uint8Array([
    0x00, 0x32, 0x32, 0x03, 0x00, 0x40, 0x00, 0x08, 0x08,
    0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08,
  ]);
  let dpiBytes = new Uint8Array([
    0x00, 0x00, 0x06, 0x02, 0x00,
    0x90, 0x01, // 400
    0x20, 0x03, // 800
    0xb0, 0x04, // 1200
    0x80, 0x0c, // 3200
    0x00, 0x19, // 6400
    0x10, 0xa4, // 42000
  ]);
  let buttonsBytes = new Uint8Array([
    0x00, 0x01, 0x00,
    0x00, 0x02, 0x00,
    0x00, 0x04, 0x00,
    0x00, 0x10, 0x00, // wire 3: Forward
    0x00, 0x08, 0x00, // wire 4: Back
    0x01, 0x00, 0x00, 0x00, // wire 5: DPI switch
  ]);
  const infoBytes = new Uint8Array([
    0x37, 0x38, 0x26, 0x40, 0x04, 0x00, 0x00, 0x00, 0x00, 0x10, 0x02, 0x00, 0x54, 0x00, 0x08, 0xe4,
  ]);
  const versionBytes = new Uint8Array([0x00, 0x17, 0x00, 0x17]);

  const handle = new MockHidDeviceHandle(
    {
      id: 'mock-a7-v3-pro',
      vendorId: 0x3837,
      productId: MCHOSE_V3_RECEIVER_PIDS.receiver8k,
      productName: 'MCHOSE A7 V3 Pro',
      usagePage: 0xff01,
      usage: 0x0001,
      transportType: 'dongle-2.4g',
    },
    undefined,
    (reportId, tx) => {
      if (reportId !== MCHOSE_V3_REPORT_ID) return null;
      const cmd = (tx[3]! | (tx[4]! << 8)) & 0xffff;
      const len = tx[2]!;
      const data = tx.subarray(7, 7 + len);

      if (cmd === CMD_V3_READ_DEVICE_INFO) {
        return { reportId: MCHOSE_V3_REPORT_ID, data: encodeV3Body(cmd, Array.from(infoBytes)) };
      }
      if (cmd === CMD_V3_READ_VERSION) {
        return { reportId: MCHOSE_V3_REPORT_ID, data: encodeV3Body(cmd, Array.from(versionBytes)) };
      }
      if (cmd === CMD_V3_READ_SETTINGS) {
        return { reportId: MCHOSE_V3_REPORT_ID, data: encodeV3Body(cmd, Array.from(settingsBytes)) };
      }
      if (cmd === CMD_V3_WRITE_SETTINGS) {
        settingsBytes = new Uint8Array(data);
        return null;
      }
      if (cmd === CMD_V3_READ_DPI) {
        return { reportId: MCHOSE_V3_REPORT_ID, data: encodeV3Body(cmd, Array.from(dpiBytes)) };
      }
      if (cmd === CMD_V3_WRITE_DPI) {
        // Wire write layout: [profile, axis, separateY, count, active, stages...]
        // Wire read layout:  [profile, axis, count, active, separateY, stages...]
        const rebuilt = new Uint8Array(data.length);
        rebuilt[0] = data[0]!;
        rebuilt[1] = data[1]!;
        rebuilt[2] = data[3]!;
        rebuilt[3] = data[4]!;
        rebuilt[4] = data[2]!;
        rebuilt.set(data.subarray(5), 5);
        dpiBytes = rebuilt;
        return null;
      }
      if (cmd === CMD_V3_READ_BUTTONS) {
        return { reportId: MCHOSE_V3_REPORT_ID, data: encodeV3Body(cmd, Array.from(buttonsBytes)) };
      }
      if (cmd === CMD_V3_WRITE_BUTTONS) {
        // Real A7 V3 Pro firmware format: [profile, startSlot, 19, ...entriesFromStartSlot]
        // Writes up to 2 consecutive button entries starting at startSlot while preserving others.
        const startSlot = data[1]!;
        const body = data.subarray(3);
        const existing = decodeV3RawButtons(buttonsBytes)!;
        let off = 0;
        for (let s = startSlot; s < Math.min(6, startSlot + 2); s++) {
          if (off >= body.length) break;
          const t = body[off]!;
          const w = t === 0x01 || t === 0x22 ? 3 : t === 0x23 || t === 0x24 ? 7 : 2;
          const rawVal = Array.from(body.slice(off + 1, off + 1 + w));
          existing[s] = {
            type: t,
            value: t === 0x13 || t === 0x16 ? rawVal : rawVal.reverse(),
          };
          off += 1 + w;
        }
        buttonsBytes = new Uint8Array(encodeV3RawButtons(0, existing).slice(3));
        return null;
      }
      return null;
    },
  );
  return { handle, getSettingsBytes: () => settingsBytes };
}

describe('MCHOSE V3 0x4D mouse codec & catalog', () => {
  it('registers all 14 V3 models and resolves A7 V3 Pro vs Pro+ unambiguously', () => {
    expect(MCHOSE_V3_MODEL_SPECS.length).toBe(14);
    expect(resolveMchoseV3ModelSpec('MCHOSE A7 V3 Pro', 0x4026).id).toBe('mchose-a7-v3-pro');
    expect(resolveMchoseV3ModelSpec('MCHOSE A7 V3 Pro+', 0x4026).id).toBe('mchose-a7-v3-pro-plus');
    expect(resolveMchoseV3ModelSpec('MCHOSE A7 V3 Ultra+', 0x4026).dpiMax).toBe(50000);

    const prof = buildMchoseV3ProfileForDescriptor({
      id: 'x',
      vendorId: 0x3837,
      productId: 0x1018,
      productName: 'MCHOSE A7 V3 Pro',
      usagePage: 0xff01,
      usage: 0x0001,
      transportType: 'dongle-2.4g',
    });
    expect(prof?.verificationTier).toBe('verified');
    expect(prof?.capabilities.kind === 'mouse' && prof.capabilities.dpiMax).toBe(42000);
    expect(prof?.capabilities.kind === 'mouse' && prof.capabilities.lodOptionsMm).toEqual([0.7, 1, 2]);
  });

  it('validates 0x4D XOR framing, rejects corrupted checksums, and round-trips real A7 V3 Pro captures', () => {
    const body = encodeV3Body(CMD_V3_READ_SETTINGS, [0x01, 0x02]);
    const ok = decodeV3Reply(body, CMD_V3_READ_SETTINGS);
    expect(ok?.kind).toBe('payload');
    if (ok?.kind === 'payload') {
      expect(Array.from(ok.payload)).toEqual([0x01, 0x02]);
    }

    // Corrupt XOR checksum -> rejected
    const bad = new Uint8Array(body);
    bad[9] ^= 0xff;
    expect(decodeV3Reply(bad, CMD_V3_READ_SETTINGS)).toBeNull();

    // Real A7 V3 Pro capture decode
    const info = decodeV3DeviceInfo(
      new Uint8Array([0x37, 0x38, 0x26, 0x40, 0x04, 0, 0, 0, 0, 0x10, 0x02, 0, 0x54, 0, 0x08, 0xe4]),
    )!;
    expect(info.batteryPercent).toBe(84);
    expect(info.profileCount).toBe(4);

    // Settings RMW preserves unknown 10 extra bytes & sensor bits
    const sRaw = new Uint8Array([
      0x00, 0x32, 0x32, 0x03, 0x00, 0x40, 0x00, 0x08, 0x08,
      0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08,
    ]);
    const s = decodeV3Settings(sRaw)!;
    expect(s.extra.length).toBe(10);
    expect(decodeV3Sensor(s.sensor).liftOffIndex).toBe(2);
    const nextSensor = encodeV3Sensor(s.sensor, { motionSync: true, glassMode: true, modeIndex: 2 });
    const decSensor = decodeV3Sensor(nextSensor);
    expect(decSensor.motionSync).toBe(true);
    expect(decSensor.glassMode).toBe(true);
    expect(decSensor.powerMode).toBe('Ultra');
    expect(decSensor.liftOffIndex).toBe(2);
    expect(encodeV3Settings({ ...s, sensor: nextSensor }).slice(9)).toEqual(s.extra);

    // DPI table
    const dpi = decodeV3DpiTable(
      new Uint8Array([
        0, 0, 6, 2, 0, 0x90, 0x01, 0x20, 0x03, 0xb0, 0x04, 0x80, 0x0c, 0x00, 0x19, 0x10, 0xa4,
      ]),
    )!;
    expect(dpi.stages).toEqual([400, 800, 1200, 3200, 6400, 42000]);
    expect(encodeV3DpiTable(dpi).length).toBe(17);

    // Buttons preserve swapped Forward(wire3) / Back(wire4) mapping
    const rawBtns = decodeV3RawButtons(
      new Uint8Array([
        0, 1, 0, 0, 2, 0, 0, 4, 0, 0, 0x10, 0, 0, 8, 0, 1, 0, 0, 0,
      ]),
    )!;
    const uiBtns = v3WireButtonsToUiMappings(rawBtns);
    expect(uiBtns[3]!.name).toContain('后退');
    expect(uiBtns[3]!.actionKind).toBe('default');
    expect(uiBtns[4]!.name).toContain('前进');
    expect(uiBtns[4]!.actionKind).toBe('default');
    expect(encodeV3RawButtons(0, rawBtns).slice(3)).toEqual([
      0, 1, 0, 0, 2, 0, 0, 4, 0, 0, 0x10, 0, 0, 8, 0, 1, 0, 0, 0,
    ]);
  });

  it('executes full read/write/verify cycle on mock A7 V3 Pro while enforcing safety guards', async () => {
    const { handle, getSettingsBytes } = createMockA7V3ProHandle();
    await handle.open();
    const profile = buildMchoseV3ProfileForDescriptor(handle.info)!;
    const proto = new MchoseV3MouseProtocol(profile);

    const cfg = await proto.readConfig(handle, { readOnly: true, pacingDelayMs: 0 });
    expect(cfg.firmwareVersion).toBe('V17');
    expect(cfg.battery?.percent).toBe(84);
    expect(cfg.pollingRateHz).toBe(1000);
    expect(cfg.lodMm).toBe(2);
    expect(cfg.dpiStages[5]!.dpiX).toBe(42000);

    // Read-only guard
    await expect(proto.setDebounce(handle, 4, { readOnly: true, pacingDelayMs: 0 })).rejects.toThrow(
      ProtocolWriteBlockedError,
    );

    // Left-click anti-lockout guard
    await expect(
      proto.setButtonMapping(
        handle,
        0,
        { actionKind: 'disabled', rawType: 0x07, rawValue: 0, label: '禁用此按键' },
        cfg.buttons,
        { readOnly: false, pacingDelayMs: 0 },
      ),
    ).rejects.toThrow(ProtocolRangeError);

    // Full writes + read-back verify
    await proto.setPollingRate(handle, 1000, 4000, { readOnly: false, pacingDelayMs: 0 });
    await proto.setSensorFlags(
      handle,
      {
        lodMm: 0.7,
        motionSync: true,
        rippleControl: false,
        angleSnapping: false,
        glassMode: true,
        powerMode: 'Ultra',
        angleTuning: -4,
      },
      { readOnly: false, pacingDelayMs: 0 },
    );
    await proto.setDebounce(handle, 2, { readOnly: false, pacingDelayMs: 0 });
    await proto.setSleepMinutes(handle, 10, { readOnly: false, pacingDelayMs: 0 });
    await proto.setButtonMapping(
      handle,
      3,
      { actionKind: 'key-combo', rawType: 0x05, rawValue: 0x000806, label: '复制 (⌘C)' },
      cfg.buttons,
      { readOnly: false, pacingDelayMs: 0 },
    );

    const after = await proto.readConfig(handle, { readOnly: true, pacingDelayMs: 0 });
    expect(after.wirelessPollingRateHz).toBe(4000);
    expect(after.lodMm).toBe(0.7);
    expect(after.motionSync).toBe(true);
    expect(after.glassMode).toBe(true);
    expect(after.powerMode).toBe('Ultra');
    expect(after.angleTuning).toBe(-4);
    expect(after.debounceMs).toBe(2);
    expect(after.sleepMinutes).toBe(10);
    expect(after.buttons[3]!.label).toBe('复制 (⌘C)');
    // Verify 10 unknown trailing bytes stayed untouched!
    expect(Array.from(getSettingsBytes().slice(9))).toEqual(new Array(10).fill(0x08));

    // Verify arbitrary custom shortcut (non-preset, e.g. Alt+G = [0x04, 0x0A]) round-trips cleanly
    await proto.setButtonMapping(
      handle,
      4,
      { actionKind: 'key-combo', rawType: 0x05, rawValue: 0x040a, label: '快捷键 (⌥G)' },
      after.buttons,
      { readOnly: false, pacingDelayMs: 0 },
    );
    const afterCustom = await proto.readConfig(handle, { readOnly: true, pacingDelayMs: 0 });
    expect(afterCustom.buttons[4]!.actionKind).toBe('key-combo');
    expect(afterCustom.buttons[4]!.rawType).toBe(0x05);
    expect(afterCustom.buttons[4]!.rawValue).toBe(0x040a);
    expect(afterCustom.buttons[4]!.label).toBe('快捷键 (⌥G)');

    // Verify V3 backup export preserves glassMode, powerMode, and angleTuning
    const backup = proto.exportBackup(afterCustom);
    expect(backup.config.glassMode).toBe(true);
    expect(backup.config.powerMode).toBe('Ultra');
    expect(backup.config.angleTuning).toBe(-4);
  });
});
