import { describe, expect, it } from 'vitest';
import { MockHidDeviceHandle } from '@pulsehid/hid-core';
import {
  applySideLightingToSettings,
  CMD_KB_DEVICE_INFO,
  CMD_KB_FACTORY_KEYMAP,
  CMD_KB_LIVE_KEY_COLORS,
  CMD_KB_READ_DKS,
  CMD_KB_READ_KEY_COLORS,
  CMD_KB_READ_KEYMAP,
  CMD_KB_READ_MACROS,
  CMD_KB_READ_MOD_TAP,
  CMD_KB_READ_PROFILES,
  CMD_KB_READ_SETTINGS,
  CMD_KB_READ_TOGGLE,
  CMD_KB_READ_TRIGGER,
  CMD_KB_WRITE_DKS,
  CMD_KB_WRITE_KEY_COLORS,
  CMD_KB_WRITE_KEYMAP,
  CMD_KB_WRITE_MACROS,
  CMD_KB_WRITE_MOD_TAP,
  CMD_KB_WRITE_SETTINGS,
  CMD_KB_WRITE_TOGGLE,
  CMD_KB_WRITE_TRIGGER,
  computePacketChecksum,
  decodeSideLighting,
  decodeTriggerRecord,
  DEVICE_MAGIC,
  encodeTriggerRecord,
} from './codec.js';
import {
  allocateFreePairSlots,
  allocateFreeSlot,
  buildLiveKeyColorPackets,
  decodeDksRecord,
  decodeMacroRegion,
  decodeModTapRecord,
  decodePerKeyRgbTable,
  decodeToggleRecord,
  encodeDksRecord,
  encodeMacroRegion,
  encodeModTapRecord,
  encodePerKeyRgbTable,
  encodeToggleRecord,
  mirrorSocdPriority,
  packDksPhaseMask,
  unpackDksPhaseMask,
} from './advanced-codec.js';
import {
  findUnsupportedQhwDevice,
  MCHOSE_0X41E4_KEYBOARDS,
  UNSUPPORTED_QHW_MCHOSE_DEVICES,
} from './devices.js';
import { ACE68_PHYSICAL_LAYOUT, GLW_LAYOUTS } from './layouts-glw.js';
import { Mchose0x41E4HallEffectProtocol } from './protocol.js';

function createFullGlwMock() {
  const profile = MCHOSE_0X41E4_KEYBOARDS[0];
  const infoBlock = new Uint8Array(56);
  infoBlock[0] = 0x16;
  infoBlock[1] = 0x01;
  new TextEncoder().encodeInto('Nov  8 2025,16:25:57GL8KH-PRO', infoBlock.subarray(2));

  const profileTable = new Uint8Array(56);
  profileTable[0] = 0;
  profileTable[1] = 4;
  profileTable.set([0, 1, 2, 3], 2);

  const settings = new Uint8Array(256);
  settings[1] = 0x02;
  settings[2] = 0xaa;
  settings[3] = 0xbb;
  settings[4] = 0x01;
  settings[24] = 3; // Side constant on
  settings[25] = 80;
  settings[26] = 2;
  settings[27] = 0;
  settings[29] = 0x10;
  settings[30] = 0xb9;
  settings[31] = 0x81;

  const factoryKeymap = new Uint8Array(384);
  const customKeymap = new Uint8Array(8192);
  for (const k of ACE68_PHYSICAL_LAYOUT) {
    const off = k.defaultMatrixIndex * 3;
    if (k.hidUsage === 0) factoryKeymap.set([0xf0, 0xff, 0x01], off);
    else if (k.hidUsage >= 0xe0 && k.hidUsage <= 0xe7)
      factoryKeymap.set([0x10, 1 << (k.hidUsage - 0xe0), 0x00], off);
    else factoryKeymap.set([0x10, 0x00, k.hidUsage], off);
  }
  customKeymap.set(factoryKeymap, 0);

  const triggers = new Uint8Array(4096);
  for (const k of ACE68_PHYSICAL_LAYOUT) {
    triggers.set(
      encodeTriggerRecord({
        switchType: 0,
        mode: 0,
        priority: 0,
        actuationMm: 1.5,
        rtPressMm: 0.2,
        rtReleaseMm: 0.2,
        pressDeadZoneMm: 0.1,
        releaseDeadZoneMm: 0.1,
      }),
      k.defaultMatrixIndex * 8,
    );
  }

  const keyColors = new Uint8Array(2048);
  const dksMem = new Uint8Array(3072);
  const mtMem = new Uint8Array(1024);
  const toggleMem = new Uint8Array(512);
  const macroMem = new Uint8Array(8192);
  macroMem.set(encodeMacroRegion([], 8192), 0);

  const liveColorPackets: Uint8Array[] = [];

  const handle = new MockHidDeviceHandle(
    {
      id: 'mock-glw-full',
      vendorId: profile.vendorId,
      productId: profile.productId,
      productName: profile.displayName,
      usagePage: profile.usagePage,
      usage: profile.usage ?? 0x0000,
      interfaceNumber: 1,
      transportType: 'usb',
    },
    undefined,
    (_reportId, tx) => {
      const cmd = tx[1];
      const len = tx[4];
      const off = tx[5] | (tx[6] << 8);
      const reply = new Uint8Array(64);
      reply[0] = DEVICE_MAGIC;
      reply[1] = cmd;
      reply[4] = len;
      reply[5] = tx[5];
      reply[6] = tx[6];

      if (cmd === CMD_KB_DEVICE_INFO) reply.set(infoBlock.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_READ_PROFILES) reply.set(profileTable.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_READ_SETTINGS) reply.set(settings.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_SETTINGS) settings.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_FACTORY_KEYMAP) reply.set(factoryKeymap.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_READ_KEYMAP) reply.set(customKeymap.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_KEYMAP) customKeymap.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_TRIGGER) reply.set(triggers.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_TRIGGER) triggers.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_KEY_COLORS) reply.set(keyColors.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_KEY_COLORS) keyColors.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_LIVE_KEY_COLORS) liveColorPackets.push(new Uint8Array(tx));
      else if (cmd === CMD_KB_READ_DKS) reply.set(dksMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_DKS) dksMem.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_MOD_TAP) reply.set(mtMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_MOD_TAP) mtMem.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_TOGGLE) reply.set(toggleMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_TOGGLE) toggleMem.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_MACROS) reply.set(macroMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_MACROS) macroMem.set(tx.subarray(8, 8 + len), off);

      reply[3] = computePacketChecksum(reply);
      return { reportId: 0, data: reply };
    },
  );
  return { handle, liveColorPackets };
}

describe('MCHOSE 30-model glw catalog & 6 parametric layouts', () => {
  it('registers all 30 unique glw keyboards plus 2 explicit qhw unsupported notices', () => {
    expect(MCHOSE_0X41E4_KEYBOARDS.length).toBe(30);
    const seen = new Set<string>();
    for (const dev of MCHOSE_0X41E4_KEYBOARDS) {
      const key = `${dev.vendorId.toString(16)}:${dev.productId.toString(16)}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(dev.capabilities.kind).toBe('hall-effect-keyboard');
      if (dev.capabilities.kind === 'hall-effect-keyboard') {
        expect(GLW_LAYOUTS[dev.capabilities.layoutId!].length).toBe(dev.capabilities.keyCount);
      }
    }
    expect(MCHOSE_0X41E4_KEYBOARDS[0].verificationTier).toBe('verified');
    expect(
      MCHOSE_0X41E4_KEYBOARDS.slice(1).every((d) => d.verificationTier === 'family'),
    ).toBe(true);

    expect(UNSUPPORTED_QHW_MCHOSE_DEVICES.length).toBe(2);
    expect(findUnsupportedQhwDevice(0x3837, 0x2025)?.displayName).toContain('G98 V3');
    expect(findUnsupportedQhwDevice(0x3837, 0x2023)?.displayName).toContain('K87 V3');
    expect(findUnsupportedQhwDevice(0x41e4, 0x2132)).toBeUndefined();
  });

  it('provides expected key counts across 60%/60% ISO/68%/75%/87% TKL/99% layouts', () => {
    expect(GLW_LAYOUTS.ace60.length).toBe(61);
    expect(GLW_LAYOUTS['ace60-iso'].length).toBe(62);
    expect(GLW_LAYOUTS.ace68.length).toBe(68);
    expect(GLW_LAYOUTS.ace75.length).toBe(82);
    expect(GLW_LAYOUTS.tkl87.length).toBe(87);
    expect(GLW_LAYOUTS.k99.length).toBe(99);
  });
});

describe('glw advanced keys, macros, per-key RGB & trigger priority codecs', () => {
  it('preserves Byte 1 SOCD priority nibble and Byte 3 spare bits in trigger records', () => {
    const raw = encodeTriggerRecord({
      switchType: 1,
      mode: 2,
      priority: 3,
      actuationMm: 0.45,
      rtPressMm: 0.1,
      rtReleaseMm: 0.15,
      pressDeadZoneMm: 0.1,
      releaseDeadZoneMm: 0.15,
      pressPrecision: 1,
      releasePrecision: 2,
      spareBits: 5,
    });
    expect(raw[1]).toBe((3 << 4) | 2);
    const dec = decodeTriggerRecord(raw);
    expect(dec.mode).toBe(2);
    expect(dec.priority).toBe(3);
    expect(dec.spareBits).toBe(5);
    expect(dec.actuationMm).toBe(0.45);
  });

  it('round-trips DKS thermometer phase masks and 24-byte DKS records', () => {
    const maskFullHold = packDksPhaseMask([4, 0, 0, 0]);
    expect(unpackDksPhaseMask(maskFullHold)).toEqual([3, 3, 2, 0]);

    const rec = encodeDksRecord(
      [1.0, 3.0, 3.0, 1.0],
      [
        { action: [0x10, 0x00, 0x1a], zones: [1, 0, 0, 0] },
        { action: [0x10, 0x00, 0x08], zones: [0, 1, 0, 0] },
        { action: [0x10, 0x00, 0x15], zones: [0, 0, 1, 0] },
        { action: [0x10, 0x00, 0x17], zones: [0, 0, 0, 1] },
      ],
    );
    expect(rec.length).toBe(24);
    const dec = decodeDksRecord(rec);
    expect(dec.pointsMm).toEqual([1.0, 3.0, 3.0, 1.0]);
    expect(dec.actions[0].action).toEqual([0x10, 0x00, 0x1a]);
    expect(dec.actions[3].zones).toEqual([0, 0, 0, 1]);
  });

  it('round-trips Mod-Tap, Toggle, SOCD mirror priority, and 32-slot allocators', () => {
    expect(mirrorSocdPriority(0)).toBe(0);
    expect(mirrorSocdPriority(1)).toBe(2);
    expect(mirrorSocdPriority(2)).toBe(1);
    expect(mirrorSocdPriority(3)).toBe(3);

    const mt = encodeModTapRecord([0x10, 0x00, 0x29], [0x10, 0x01, 0x00]);
    expect(decodeModTapRecord(mt)).toEqual({
      tap: [0x10, 0x00, 0x29],
      hold: [0x10, 0x01, 0x00],
    });
    const tgl = encodeToggleRecord([0x10, 0x00, 0x05]);
    expect(decodeToggleRecord(tgl)).toEqual([0x10, 0x00, 0x05]);

    expect(allocateFreeSlot([0, 1, 3])).toBe(2);
    expect(allocateFreePairSlots([0, 2])).toEqual([1, 3]);
  });

  it('round-trips 16-slot onboard macros and enforces 4096B model memory limit', () => {
    const region = encodeMacroRegion(
      [
        {
          index: 0,
          mode: 1,
          steps: [
            { kind: 'key', code: 0xe1, down: true, delayMs: 20 },
            { kind: 'key', code: 0x05, down: true, delayMs: 20 },
            { kind: 'key', code: 0x05, down: false, delayMs: 20 },
            { kind: 'key', code: 0xe1, down: false, delayMs: 0 },
          ],
        },
        {
          index: 1,
          mode: 255,
          steps: [
            { kind: 'mouse', code: 1, down: true, delayMs: 15 },
            { kind: 'mouse', code: 1, down: false, delayMs: 15 },
          ],
        },
      ],
      8192,
    );
    const decoded = decodeMacroRegion(region);
    expect(decoded.length).toBe(16);
    expect(decoded[0].mode).toBe(1);
    expect(decoded[0].steps).toEqual([
      { kind: 'key', code: 0xe1, down: true, delayMs: 20 },
      { kind: 'key', code: 0x05, down: true, delayMs: 20 },
      { kind: 'key', code: 0x05, down: false, delayMs: 20 },
      { kind: 'key', code: 0xe1, down: false, delayMs: 0 },
    ]);
    expect(decoded[1].mode).toBe(255);
    expect(decoded[1].steps[0]).toEqual({ kind: 'mouse', code: 1, down: true, delayMs: 15 });
    expect(decoded[2].steps).toEqual([]);

    // Overflowing 4096B memory throws RangeError
    const hugeSteps = Array.from({ length: 1100 }, () => ({
      kind: 'key' as const,
      code: 0x04,
      down: true,
      delayMs: 10,
    }));
    expect(() =>
      encodeMacroRegion([{ index: 0, mode: 1, steps: hugeSteps }], 4096),
    ).toThrow(RangeError);
  });

  it('encodes per-key RGB persistent tables, 0xDD live RAM packets, and side light-box safely', () => {
    const tbl = encodePerKeyRgbTable({ 0: '#ff0000', 5: '#00ff88' }, undefined, 16);
    const dec = decodePerKeyRgbTable(tbl, 16);
    expect(dec[0]).toBe('#ff0000');
    expect(dec[5]).toBe('#00ff88');

    const livePkts = buildLiveKeyColorPackets({ 0: '#ff0000', 35: '#3b82f6' }, 35);
    expect(livePkts.length).toBe(2); // 36 slots / 18 per packet
    expect(livePkts[0][1]).toBe(CMD_KB_LIVE_KEY_COLORS);
    expect(livePkts[0][4]).toBe(54);

    // Side light-box must clear bootloader bit 0 of byte 0 and preserve magic bytes 2-3
    const baseSettings = new Uint8Array(64);
    baseSettings[0] = 0x01;
    baseSettings[2] = 0xaa;
    baseSettings[3] = 0xbb;
    const nextSettings = applySideLightingToSettings(baseSettings, {
      effectId: 2,
      brightness: 90,
      speed: 3,
      usePresetColor: false,
      colorHex: '#f59e0b',
    });
    expect(nextSettings[0] & 0x01).toBe(0);
    expect([nextSettings[2], nextSettings[3]]).toEqual([0xaa, 0xbb]);
    const decSide = decodeSideLighting(nextSettings);
    expect(decSide).toEqual({
      effectId: 2,
      brightness: 90,
      speed: 3,
      usePresetColor: false,
      colorHex: '#f59e0b',
    });
  });

  it('executes full end-to-end protocol writes for SOCD, Mod-Tap, Toggle, DKS, Macros & Per-Key RGB', async () => {
    const proto = new Mchose0x41E4HallEffectProtocol(MCHOSE_0X41E4_KEYBOARDS[0]);
    const { handle, liveColorPackets } = createFullGlwMock();
    await handle.open();

    let state = await proto.readConfig(handle, { readOnly: true });
    expect(state.lighting.sideLight?.effectId).toBe(3);

    const keyA = state.keys.find((k) => k.keyCode === 'KeyA')!;
    const keyD = state.keys.find((k) => k.keyCode === 'KeyD')!;
    const caps = state.keys.find((k) => k.keyCode === 'CapsLock')!;
    const keyB = state.keys.find((k) => k.keyCode === 'KeyB')!;
    const keyF = state.keys.find((k) => k.keyCode === 'KeyF')!;

    // 1. SOCD A <-> D (firstKey priority -> A gets 1, D gets mirrored 2)
    state = await proto.savePairBinding(handle, state, 'socd', keyA.matrixIndex, keyD.matrixIndex, 1, {
      readOnly: false,
    });
    expect(state.advanced.pairs.length).toBe(1);
    expect(state.advanced.pairs[0].kind).toBe('socd');
    expect(state.advanced.pairs[0].socdPriority).toBe(1);
    expect(state.keys.find((k) => k.keyCode === 'KeyD')?.priority).toBe(2);

    // 2. Mod-Tap CapsLock -> tap ESC / hold LCtrl (200ms)
    state = await proto.saveModTapBinding(
      handle,
      state,
      caps.matrixIndex,
      [0x10, 0x00, 0x29],
      [0x10, 0x01, 0x00],
      200,
      { readOnly: false },
    );
    expect(state.advanced.modTap.length).toBe(1);
    expect(state.advanced.modTap[0].holdMs).toBe(200);
    // Shared MT table: SOCD used 2 slots + Mod-Tap used 1 slot = 3 distinct slots!
    expect(state.advanced.usedMtSlots.length).toBe(3);

    // 3. Toggle on B
    state = await proto.saveToggleBinding(handle, state, keyB.matrixIndex, [0x10, 0x00, 0x05], {
      readOnly: false,
    });
    expect(state.advanced.toggle.length).toBe(1);

    // 4. DKS on F
    state = await proto.saveDksBinding(
      handle,
      state,
      keyF.matrixIndex,
      [0.8, 2.8, 2.8, 0.8],
      [
        { action: [0x10, 0x00, 0x1a], zones: [2, 0, 0, 0] },
        { action: [0x10, 0x02, 0x00], zones: [0, 2, 0, 0] },
        { action: [0x00, 0x00, 0x00], zones: [0, 0, 0, 0] },
        { action: [0x00, 0x00, 0x00], zones: [0, 0, 0, 0] },
      ],
      { readOnly: false },
    );
    expect(state.advanced.dks.length).toBe(1);
    expect(state.advanced.dks[0].pointsMm).toEqual([0.8, 2.8, 2.8, 0.8]);

    // 5. Remove SOCD cleanly restores factory keys and clears priority
    state = await proto.removeAdvancedBinding(handle, state, keyA.matrixIndex, keyD.matrixIndex, {
      readOnly: false,
    });
    expect(state.advanced.pairs.length).toBe(0);
    expect(state.keys.find((k) => k.keyCode === 'KeyA')?.priority).toBe(0);
    expect(state.keys.find((k) => k.keyCode === 'KeyD')?.priority).toBe(0);

    // 6. Write macros & read back
    const savedMacros = await proto.writeMacros(
      handle,
      [
        {
          index: 0,
          mode: 1,
          steps: [
            { kind: 'key', code: 0x04, down: true, delayMs: 25 },
            { kind: 'key', code: 0x04, down: false, delayMs: 0 },
          ],
        },
      ],
      8192,
      { readOnly: false },
    );
    expect(savedMacros[0].steps.length).toBe(2);

    // 7. Live 0xDD preview + persistent 0x0B per-key RGB
    await proto.previewLivePerKeyRgb(handle, { [keyA.matrixIndex]: '#ff2244' }, 67, { readOnly: false });
    expect(liveColorPackets.length).toBe(4); // 68 slots -> 4 packets of <=18 keys
    await proto.writePerKeyRgb(
      handle,
      0,
      { [keyA.matrixIndex]: '#ff2244', [keyD.matrixIndex]: '#22ff88' },
      state.rawKeyColorsBlock,
      67,
      { readOnly: false },
    );
    const reloaded = await proto.readConfig(handle, { readOnly: true });
    expect(reloaded.perKeyRgb[keyA.matrixIndex]).toBe('#ff2244');
    expect(reloaded.perKeyRgb[keyD.matrixIndex]).toBe('#22ff88');
  });

  it('rejects exhausted 32-slot allocations and filters mismatched offset or corrupted checksum replies', async () => {
    // 1. Exhausted 32-slot allocator must throw a clear user-facing error
    const all32 = Array.from({ length: 32 }, (_, i) => i);
    expect(() => allocateFreeSlot(all32)).toThrow(/槽位已满/);
    expect(() => allocateFreePairSlots(all32.slice(0, 31))).toThrow(/槽位已满/);

    // 2. Protocol rejects corrupted checksum on matching cmd + offset
    const profile = MCHOSE_0X41E4_KEYBOARDS[0];
    const proto = new Mchose0x41E4HallEffectProtocol(profile);
    const badHandle = new MockHidDeviceHandle(
      {
        id: 'corrupt-ace68',
        vendorId: profile.vendorId,
        productId: profile.productId,
        productName: profile.displayName,
        usagePage: profile.usagePage,
        usage: 0,
        interfaceNumber: 1,
        transportType: 'usb',
      },
      undefined,
      (_rid, tx) => {
        const reply = new Uint8Array(64);
        reply[0] = DEVICE_MAGIC;
        reply[1] = tx[1];
        reply[4] = tx[4];
        reply[5] = tx[5];
        reply[6] = tx[6];
        reply[3] = (computePacketChecksum(reply) + 1) & 0xff; // intentionally corrupted
        return { reportId: 0, data: reply };
      },
    );
    await badHandle.open();
    await expect(proto.readConfig(badHandle, { readOnly: true })).rejects.toThrow(
      /Checksum mismatch/,
    );

    // 3. Protocol rejects mismatched offset reply (prevents cross-chunk corruption)
    const wrongOffsetHandle = new MockHidDeviceHandle(
      {
        id: 'wrong-offset-ace68',
        vendorId: profile.vendorId,
        productId: profile.productId,
        productName: profile.displayName,
        usagePage: profile.usagePage,
        usage: 0,
        interfaceNumber: 1,
        transportType: 'usb',
      },
      undefined,
      (_rid, tx) => {
        const reply = new Uint8Array(64);
        reply[0] = DEVICE_MAGIC;
        reply[1] = tx[1];
        reply[4] = tx[4];
        // Intentionally reply with a different offset (+56)
        const badOff = ((tx[5] | (tx[6] << 8)) + 56) & 0xffff;
        reply[5] = badOff & 0xff;
        reply[6] = (badOff >> 8) & 0xff;
        reply[3] = computePacketChecksum(reply);
        return { reportId: 0, data: reply };
      },
    );
    await wrongOffsetHandle.open();
    await expect(proto.readConfig(wrongOffsetHandle, { readOnly: true })).rejects.toThrow(
      /No valid 0xAA reply/,
    );
  });
});
