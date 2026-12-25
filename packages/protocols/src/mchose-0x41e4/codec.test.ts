import { describe, expect, it } from 'vitest';
import {
  MockHidDeviceHandle,
  ProtocolRangeError,
  ProtocolWriteBlockedError,
} from '@pulsehid/hid-core';
import {
  CMD_KB_DEVICE_INFO,
  CMD_KB_FACTORY_KEYMAP,
  CMD_KB_READ_KEYMAP,
  CMD_KB_READ_PROFILES,
  CMD_KB_READ_SETTINGS,
  CMD_KB_READ_TRIGGER,
  CMD_KB_WRITE_KEYMAP,
  CMD_KB_WRITE_SETTINGS,
  CMD_KB_WRITE_TRIGGER,
  computePacketChecksum,
  decode64Reply,
  decodeLiveTravelReport,
  decodeTriggerRecord,
  DEVICE_MAGIC,
  encode64Packet,
  encodeTriggerRecord,
  LIVE_TRAVEL_REPORT_MAGIC,
  SETTINGS_DEBUG_TRAVEL_BIT,
  splitIntoChunks,
} from './codec.js';
import { MCHOSE_0X41E4_KEYBOARDS } from './devices.js';
import {
  ACE68_PHYSICAL_LAYOUT,
  resolveKeyCodeFromFactoryEntry,
  resolveMatrixIndicesFromFactoryMap,
} from './layout-ace68.js';
import { Mchose0x41E4HallEffectProtocol, SAFE_TYPING_ACTUATION_MM } from './protocol.js';

function createVirtualAce68Mock() {
  const profile = MCHOSE_0X41E4_KEYBOARDS[0];
  const infoBlock = new Uint8Array(56);
  infoBlock[0] = 0x16;
  infoBlock[1] = 0x01; // fw 0x0116
  new TextEncoder().encodeInto('2026-06-15', infoBlock.subarray(2));

  const profileTable = new Uint8Array(56);
  profileTable[0] = 0; // activeProfile = 0
  profileTable[1] = 4; // 4 profiles
  profileTable.set([0, 1, 2, 3], 2);

  const settings = new Uint8Array(256);
  settings[1] = 0x02 | 0x05; // macMode=true + preserve other bits (0x05)
  settings[4] = 0x01; // 8000Hz
  settings[5] = 10; // dead zone 0.10mm

  const factoryKeymap = new Uint8Array(384);
  for (const k of ACE68_PHYSICAL_LAYOUT) {
    factoryKeymap[k.defaultMatrixIndex * 3] = 0x10;
    if (k.hidUsage >= 0xe0 && k.hidUsage <= 0xe7) {
      factoryKeymap[k.defaultMatrixIndex * 3 + 1] = 1 << (k.hidUsage - 0xe0);
      factoryKeymap[k.defaultMatrixIndex * 3 + 2] = 0x00;
    } else {
      factoryKeymap[k.defaultMatrixIndex * 3 + 1] = 0x00;
      factoryKeymap[k.defaultMatrixIndex * 3 + 2] = k.hidUsage;
    }
  }

  const triggers = new Uint8Array(4096);
  for (const k of ACE68_PHYSICAL_LAYOUT) {
    const isWasd = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(k.keyCode);
    const rec = encodeTriggerRecord({
      switchType: 1,
      mode: isWasd ? 2 : 1,
      actuationMm: isWasd ? 0.3 : 1.2,
      rtPressMm: 0.15,
      rtReleaseMm: 0.15,
      pressDeadZoneMm: 0.1,
      releaseDeadZoneMm: 0.1,
    });
    triggers.set(rec, k.defaultMatrixIndex * 8);
  }

  return new MockHidDeviceHandle(
    {
      id: 'mock-ace68-air-iii',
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

      if (cmd === CMD_KB_DEVICE_INFO) {
        reply.set(infoBlock.subarray(off, off + len), 8);
      } else if (cmd === CMD_KB_READ_PROFILES) {
        reply.set(profileTable.subarray(off, off + len), 8);
      } else if (cmd === CMD_KB_READ_SETTINGS) {
        reply.set(settings.subarray(off, off + len), 8);
      } else if (cmd === CMD_KB_WRITE_SETTINGS) {
        settings.set(tx.subarray(8, 8 + len), off);
      } else if (cmd === CMD_KB_FACTORY_KEYMAP) {
        reply.set(factoryKeymap.subarray(off, off + len), 8);
      } else if (cmd === CMD_KB_READ_KEYMAP) {
        const layerOff = off % 2048;
        if (layerOff < 512) {
          reply.set(factoryKeymap.subarray(layerOff, layerOff + len), 8);
        }
      } else if (cmd === CMD_KB_WRITE_KEYMAP) {
        // accepted
      } else if (cmd === CMD_KB_READ_TRIGGER) {
        reply.set(triggers.subarray(off, off + len), 8);
      } else if (cmd === CMD_KB_WRITE_TRIGGER) {
        triggers.set(tx.subarray(8, 8 + len), off);
      }
      reply[3] = computePacketChecksum(reply);
      return { reportId: 0, data: reply };
    },
  );
}

describe('MCHOSE 0x41E4 64-byte Hall-Effect codec', () => {
  it('has exactly 68 keys and maps real Ace 68 Air-III sparse PCB slots including Fn (F0 FF 01) and INS (0x49)', () => {
    expect(ACE68_PHYSICAL_LAYOUT.length).toBe(68);
    // Real captured sparse slots from physical Ace 68 Air-III (0x41E4:0x2132, fw 0x0116)
    const sampleMap = new Uint8Array(384);
    const setSlot = (slot: number, a: number, b: number, c: number) => {
      sampleMap[slot * 3] = a;
      sampleMap[slot * 3 + 1] = b;
      sampleMap[slot * 3 + 2] = c;
    };
    setSlot(14, 0xf0, 0xff, 0x01); // Fn
    setSlot(55, 0x10, 0x00, 0x49); // INS
    setSlot(80, 0x10, 0x00, 0x16); // S
    setSlot(81, 0x10, 0x00, 0x04); // A
    setSlot(82, 0x10, 0x00, 0x07); // D
    setSlot(83, 0x10, 0x00, 0x1a); // W

    const resolved = resolveMatrixIndicesFromFactoryMap(sampleMap);
    expect(resolved.get(0x00)).toBe(14);
    expect(resolved.get(0x49)).toBe(55);
    expect(resolved.get(0x1a)).toBe(83);
    expect(resolved.get(0x04)).toBe(81);
    expect(resolved.get(0x16)).toBe(80);
    expect(resolved.get(0x07)).toBe(82);
  });

  it('encodes 64B packets with valid checksum and splits payloads into 56B chunks', () => {
    const pkt = encode64Packet(CMD_KB_DEVICE_INFO, 56, 0);
    expect(pkt.length).toBe(64);
    expect(pkt[0]).toBe(0x55);
    expect(pkt[3]).toBe(computePacketChecksum(pkt));

    const reply = new Uint8Array(pkt);
    reply[0] = DEVICE_MAGIC;
    const dec = decode64Reply(reply);
    expect(dec?.checksumValid).toBe(true);

    const chunks = splitIntoChunks(1024, new Uint8Array(120));
    expect(chunks.map((c) => [c.offset, c.chunk.length])).toEqual([
      [1024, 56],
      [1080, 56],
      [1136, 8],
    ]);
  });

  it('round-trips 8-byte per-key Hall-Effect trigger record at 0.01mm precision', () => {
    const encoded = encodeTriggerRecord({
      switchType: 2,
      mode: 2,
      actuationMm: 0.35,
      rtPressMm: 0.12,
      rtReleaseMm: 0.18,
      pressDeadZoneMm: 0.1,
      releaseDeadZoneMm: 0.15,
    });
    const decoded = decodeTriggerRecord(encoded);
    expect(decoded.switchType).toBe(2);
    expect(decoded.mode).toBe(2);
    expect(decoded.actuationMm).toBe(0.35);
    expect(decoded.rtPressMm).toBe(0.12);
    expect(decoded.rtReleaseMm).toBe(0.18);
    expect(decoded.pressDeadZoneMm).toBe(0.1);
    expect(decoded.releaseDeadZoneMm).toBe(0.15);
  });
});

describe('Mchose0x41E4HallEffectProtocol', () => {
  const profile = MCHOSE_0X41E4_KEYBOARDS[0];

  it('reads firmware 0x0116, Mac mode, 8000Hz polling, and all 68 Hall-Effect keys', async () => {
    const proto = new Mchose0x41E4HallEffectProtocol(profile);
    const handle = createVirtualAce68Mock();
    await handle.open();

    const state = await proto.readConfig(handle, { readOnly: true });
    expect(state.firmwareVersion).toBe('0x0116');
    expect(state.buildDate).toBe('2026-06-15');
    expect(state.macMode).toBe(true);
    expect(state.pollingRateHz).toBe(8000);
    expect(state.keys.length).toBe(68);
    const keyW = state.keys.find((k) => k.keyCode === 'KeyW');
    expect(keyW?.actuationMm).toBe(0.3);
    expect(keyW?.rapidTriggerEnabled).toBe(true);
  });

  it('blocks writes in readOnly mode and enforces actuation/RT safety bounds', async () => {
    const proto = new Mchose0x41E4HallEffectProtocol(profile);
    const handle = createVirtualAce68Mock();
    await handle.open();
    const state = await proto.readConfig(handle, { readOnly: true });

    await expect(
      proto.writeKeyTriggers(handle, 0, [state.keys[0]], { readOnly: true }),
    ).rejects.toThrow(ProtocolWriteBlockedError);

    const dangerousKey = { ...state.keys[0], actuationMm: 0.01 };
    await expect(
      proto.writeKeyTriggers(handle, 0, [dangerousKey], { readOnly: false }),
    ).rejects.toThrow(ProtocolRangeError);
  });

  it('preserves unrelated settings bits when toggling Mac mode and applies safe typing preset + JSON backup', async () => {
    const proto = new Mchose0x41E4HallEffectProtocol(profile);
    const handle = createVirtualAce68Mock();
    await handle.open();
    const state = await proto.readConfig(handle, { readOnly: true });

    // Toggle Mac mode off -> bit 1 cleared while bits 0x05 preserved!
    const nextRaw = await proto.setSettings(
      handle,
      0,
      state.rawSettingsBlock,
      { macMode: false },
      { readOnly: false },
    );
    expect(nextRaw[1]).toBe(0x05);

    // Apply emergency 1.50mm safe typing preset
    const safeState = await proto.applySafeTypingPreset(handle, state, { readOnly: false });
    expect(safeState.keys.every((k) => k.actuationMm === SAFE_TYPING_ACTUATION_MM && !k.rapidTriggerEnabled)).toBe(true);

    // Export & restore JSON backup
    const backup = proto.exportBackup(state);
    const restored = await proto.applyBackup(handle, backup, safeState, { readOnly: false });
    expect(restored.keys.find((k) => k.keyCode === 'KeyW')?.actuationMm).toBe(0.3);
  });

  it('updates RGB lighting via 0x06 while preserving Mac mode, and writes Base/Fn keymap at exact offsets', async () => {
    const proto = new Mchose0x41E4HallEffectProtocol(profile);
    const handle = createVirtualAce68Mock();
    await handle.open();
    const state = await proto.readConfig(handle, { readOnly: true });

    const nextSettings = await proto.setLighting(
      handle,
      0,
      state.rawSettingsBlock,
      {
        effectId: 3,
        brightness: 80,
        speed: 4,
        direction: 1,
        usePresetColor: false,
        colorHex: '#10b981',
      },
      { readOnly: false },
    );
    expect(nextSettings[1] & 0x02).toBe(0x02); // Mac mode preserved
    expect(nextSettings[8]).toBe(3); // Constant On
    expect(nextSettings[9]).toBe(80); // Brightness
    expect(nextSettings[10]).toBe(0); // 4 - speed(4) = 0
    expect(nextSettings[14]).toBe(0x10);
    expect(nextSettings[15]).toBe(0xb9);
    expect(nextSettings[16]).toBe(0x81);

    // Write Fn layer (layer=1) key binding at slot 10 for profile 1 -> offset = 1*2048 + 512 + 30 = 2590
    await proto.setKeyBinding(handle, 1, 1, 10, [0x10, 0x08, 0x06], { readOnly: false });
    const lastOut = handle.sentOutputReports[handle.sentOutputReports.length - 1]!.data;
    expect(lastOut[1]).toBe(CMD_KB_WRITE_KEYMAP);
    expect(lastOut[5] | (lastOut[6] << 8)).toBe(2590);
    expect([lastOut[8], lastOut[9], lastOut[10]]).toEqual([0x10, 0x08, 0x06]);
  });

  it('decodes 0xA0 live key-travel reports (BE 0.1mm), filters idle drift, and toggles byte[7] bit 3', async () => {
    // Real captured Ace 68 Air-III W-key deep press: A0 10 00 1A 00 B7 00 1A FA 01 FF
    const raw = new Uint8Array(64);
    raw[0] = LIVE_TRAVEL_REPORT_MAGIC;
    raw[1] = 0x10;
    raw[2] = 0x00;
    raw[3] = 0x1a; // KeyW
    raw[4] = 0x00;
    raw[5] = 0xb7;
    raw[6] = 0x00;
    raw[7] = 0x1a; // 26 => 2.60mm (big-endian 0.1mm units)
    raw[8] = 0xfa; // 250
    raw[9] = 0x01; // pressing
    raw[10] = 0xff;

    const sample = decodeLiveTravelReport(raw);
    expect(sample).not.toBeNull();
    expect(sample?.travelMm).toBe(2.6);
    expect(sample?.direction).toBe(0x01);
    expect(sample?.detailByte).toBe(0xfa);
    expect(resolveKeyCodeFromFactoryEntry(sample!.entry)).toBe('KeyW');
    expect(resolveKeyCodeFromFactoryEntry([0xf0, 0xff, 0x01])).toBe('Fn');
    expect(resolveKeyCodeFromFactoryEntry([0x10, 0x02, 0x00])).toBe('ShiftLeft');

    // Idle drift packet (e.g. '-' key with rawTravel = 0x0086 = 134 > 42) must be rejected
    const drift = new Uint8Array(64);
    drift[0] = LIVE_TRAVEL_REPORT_MAGIC;
    drift[1] = 0x10;
    drift[2] = 0x00;
    drift[3] = 0x2d;
    drift[6] = 0x00;
    drift[7] = 0x86;
    drift[8] = 0x00;
    drift[9] = 0xff;
    expect(decodeLiveTravelReport(drift)).toBeNull();

    const proto = new Mchose0x41E4HallEffectProtocol(profile);
    const handle = createVirtualAce68Mock();
    await handle.open();
    const state = await proto.readConfig(handle, { readOnly: true });

    const seededRaw = (state.rawSettingsBlock ?? new Array(64).fill(0)).slice();
    seededRaw[7] = 0x25; // unrelated bits set (debounce + stability + adaptive)

    const enabledRaw = await proto.setLiveTravelMode(handle, 0, seededRaw, true, { readOnly: false });
    expect(enabledRaw[7]).toBe(0x25 | SETTINGS_DEBUG_TRAVEL_BIT);
    expect(enabledRaw[1]).toBe(seededRaw[1]);

    const disabledRaw = await proto.setLiveTravelMode(handle, 0, enabledRaw, false, { readOnly: false });
    expect(disabledRaw[7]).toBe(0x25);
  });
});
