import {
  formatBytes,
  ProtocolRangeError,
  ProtocolWriteBlockedError,
  type DeviceProfileDefinition,
  type HallEffectCapabilities,
  type HallEffectConfigBackupV1,
  type HallEffectConfigState,
  type HallEffectKeyConfig,
  type HidDeviceHandle,
  type KeyboardLightingState,
  type KeymapEntry,
  type ProtocolSessionOptions,
} from '@pulsehid/hid-core';
import {
  CMD_KB_DEVICE_INFO,
  CMD_KB_FACTORY_KEYMAP,
  CMD_KB_READ_KEYMAP,
  CMD_KB_READ_PROFILES,
  CMD_KB_READ_SETTINGS,
  CMD_KB_READ_TRIGGER,
  CMD_KB_WRITE_KEYMAP,
  CMD_KB_WRITE_PROFILES,
  CMD_KB_WRITE_SETTINGS,
  CMD_KB_WRITE_TRIGGER,
  decode64Reply,
  decodeTriggerRecord,
  encode64Packet,
  encodeTriggerRecord,
  formatKeyEntryLabel,
  hexToRgb,
  kbCodeToPollingRate,
  MAX_CHUNK_DATA,
  pollingRateToKbCode,
  rgbToHex,
  SETTINGS_DEBUG_TRAVEL_BIT,
  splitIntoChunks,
} from './codec.js';
import { ACE68_PHYSICAL_LAYOUT, resolveMatrixIndicesFromFactoryMap } from './layout-ace68.js';

export const SAFE_TYPING_ACTUATION_MM = 1.5;
export const BULK_LOW_ACTUATION_WARNING_MM = 0.15;

export class Mchose0x41E4HallEffectProtocol {
  public readonly protocolId = 'mchose-0x41e4-hall-effect';
  public readonly profile: DeviceProfileDefinition;
  private readonly caps: HallEffectCapabilities;

  constructor(profile: DeviceProfileDefinition) {
    if (profile.capabilities.kind !== 'hall-effect-keyboard') {
      throw new Error(`Profile ${profile.id} is not a Hall-Effect keyboard profile.`);
    }
    this.profile = profile;
    this.caps = profile.capabilities;
  }

  private assertWritable(commandName: string, opts?: ProtocolSessionOptions): void {
    if (opts?.readOnly) {
      throw new ProtocolWriteBlockedError(commandName);
    }
  }

  private validateKeyTrigger(key: Pick<
    HallEffectKeyConfig,
    'keyCode' | 'actuationMm' | 'rtPressMm' | 'rtReleaseMm' | 'topDeadZoneMm' | 'bottomDeadZoneMm'
  >): void {
    if (key.actuationMm < this.caps.actuationMinMm || key.actuationMm > this.caps.actuationMaxMm) {
      throw new ProtocolRangeError(
        `${key.keyCode}.actuationMm`,
        key.actuationMm,
        `${this.caps.actuationMinMm}..${this.caps.actuationMaxMm}`,
      );
    }
    for (const [label, v] of [
      ['rtPressMm', key.rtPressMm],
      ['rtReleaseMm', key.rtReleaseMm],
    ] as const) {
      if (v < this.caps.rtMinMm || v > this.caps.rtMaxMm) {
        throw new ProtocolRangeError(`${key.keyCode}.${label}`, v, `${this.caps.rtMinMm}..${this.caps.rtMaxMm}`);
      }
    }
    for (const [label, v] of [
      ['topDeadZoneMm', key.topDeadZoneMm],
      ['bottomDeadZoneMm', key.bottomDeadZoneMm],
    ] as const) {
      if (v < 0 || v > 1.0) {
        throw new ProtocolRangeError(`${key.keyCode}.${label}`, v, '0.00..1.00');
      }
    }
  }

  private async transactChunk(
    handle: HidDeviceHandle,
    cmd: number,
    offset: number,
    length: number,
    data: Uint8Array,
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<Uint8Array> {
    const pkt = encode64Packet(cmd, length, offset, data);
    opts?.onLog?.({
      timestamp: Date.now(),
      direction: 'tx-output',
      reportId: 0,
      rawHex: formatBytes(pkt.subarray(0, 16)),
      summary: `${summary} (cmd=0x${cmd.toString(16).toUpperCase().padStart(2, '0')} off=${offset} len=${length})`,
    });

    await handle.sendOutputReport(0, pkt);

    // Allow skipping interleaved 0xA0 live travel reports while waiting for the 0xAA reply
    for (let tries = 0; tries < 24; tries++) {
      const reply = await handle.readInputReport(500, 64);
      if (!reply) break;
      const decoded = decode64Reply(reply.data);
      if (decoded && decoded.cmd === cmd) {
        if (!decoded.checksumValid) {
          throw new Error(`Checksum mismatch in 0xAA reply for cmd 0x${cmd.toString(16)}`);
        }
        opts?.onLog?.({
          timestamp: Date.now(),
          direction: 'rx-input',
          reportId: reply.reportId,
          rawHex: formatBytes(decoded.data.subarray(0, 16)),
          summary: `${summary} ok (${decoded.length}B)`,
        });
        return decoded.data;
      }
    }
    throw new Error(`No valid 0xAA reply for cmd 0x${cmd.toString(16).toUpperCase().padStart(2, '0')}`);
  }

  private async readBlock(
    handle: HidDeviceHandle,
    cmd: number,
    baseOffset: number,
    totalBytes: number,
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<Uint8Array> {
    const out = new Uint8Array(totalBytes);
    for (let pos = 0; pos < totalBytes; pos += MAX_CHUNK_DATA) {
      const len = Math.min(MAX_CHUNK_DATA, totalBytes - pos);
      const chunk = await this.transactChunk(
        handle,
        cmd,
        baseOffset + pos,
        len,
        new Uint8Array(0),
        summary,
        opts,
      );
      out.set(chunk.subarray(0, len), pos);
    }
    return out;
  }

  private async writeBlock(
    handle: HidDeviceHandle,
    cmd: number,
    baseOffset: number,
    data: Uint8Array,
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    for (const { offset, chunk } of splitIntoChunks(baseOffset, data)) {
      await this.transactChunk(handle, cmd, offset, chunk.length, chunk, summary, opts);
    }
  }

  async readConfig(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<HallEffectConfigState> {
    // 1. Device info (0x03)
    const infoBytes = await this.readBlock(handle, CMD_KB_DEVICE_INFO, 0, 56, 'Read KB Device Info', opts);
    const fwNum = (infoBytes[0] ?? 0) | ((infoBytes[1] ?? 0) << 8);
    const firmwareVersion = `0x${fwNum.toString(16).toUpperCase().padStart(4, '0')}`;
    const buildDate = new TextDecoder()
      .decode(infoBytes.subarray(2))
      .replace(/\0+$/g, '')
      .trim();

    // 2. Profile table (0x04)
    const profBytes = await this.readBlock(handle, CMD_KB_READ_PROFILES, 0, 16, 'Read KB Profiles', opts);
    const activeProfile = Math.min(3, profBytes[0] ?? 0);
    const profileCount = Math.max(1, Math.min(4, profBytes[1] ?? 4));
    const profileOrder = [
      profBytes[2] ?? 0,
      profBytes[3] ?? 1,
      profBytes[4] ?? 2,
      profBytes[5] ?? 3,
    ];

    // 3. Settings block for active profile (0x05)
    const settingsBytes = await this.readBlock(
      handle,
      CMD_KB_READ_SETTINGS,
      activeProfile * 64,
      64,
      `Read KB Settings P${activeProfile}`,
      opts,
    );
    const macMode = ((settingsBytes[1] ?? 0) & 0x02) !== 0;
    const pollingRateHz = kbCodeToPollingRate(settingsBytes[4] ?? 4);
    const globalDeadZone = settingsBytes[5] ?? 10;
    const lighting: KeyboardLightingState = {
      effectId: settingsBytes[8] ?? 6,
      brightness: Math.max(0, Math.min(100, settingsBytes[9] ?? 60)),
      speed: Math.max(0, Math.min(4, 4 - (settingsBytes[10] ?? 2))),
      direction: settingsBytes[11] ?? 0,
      usePresetColor: (settingsBytes[12] ?? 1) === 1,
      colorHex: rgbToHex(settingsBytes[14] ?? 59, settingsBytes[15] ?? 130, settingsBytes[16] ?? 246),
    };

    // 4. Factory keymap (0x07) to resolve real physical matrix indices
    let usageToMatrix = new Map<number, number>();
    let factoryMap: Uint8Array = new Uint8Array(0);
    try {
      factoryMap = await this.readBlock(handle, CMD_KB_FACTORY_KEYMAP, 0, 384, 'Read Factory Keymap', opts);
      usageToMatrix = resolveMatrixIndicesFromFactoryMap(factoryMap);
    } catch {
      // Fallback to default sequential matrix order if factory keymap is unavailable
    }

    // 5. Per-key 8-byte trigger records (0xA0): read enough slots to cover all mapped keys
    const resolvedKeys = ACE68_PHYSICAL_LAYOUT.map((def) => ({
      def,
      matrixIndex:
        def.hidUsage > 0 && usageToMatrix.has(def.hidUsage)
          ? usageToMatrix.get(def.hidUsage)!
          : def.hidUsage === 0 && usageToMatrix.has(0)
            ? usageToMatrix.get(0)!
            : def.defaultMatrixIndex,
    }));
    const maxSlot = resolvedKeys.reduce((m, k) => Math.max(m, k.matrixIndex), 67);
    const triggerBytes = await this.readBlock(
      handle,
      CMD_KB_READ_TRIGGER,
      activeProfile * 1024,
      (maxSlot + 1) * 8,
      `Read KB Triggers P${activeProfile}`,
      opts,
    );

    // 6. Read Base Layer (layer 0) & Fn Layer (layer 1) keymaps (0x08)
    const keymapLen = (maxSlot + 1) * 3;
    let baseMapBytes: Uint8Array = factoryMap;
    let fnMapBytes: Uint8Array = new Uint8Array(keymapLen);
    try {
      baseMapBytes = await this.readBlock(
        handle,
        CMD_KB_READ_KEYMAP,
        activeProfile * 2048,
        keymapLen,
        `Read KB Base Keymap P${activeProfile}`,
        opts,
      );
      fnMapBytes = await this.readBlock(
        handle,
        CMD_KB_READ_KEYMAP,
        activeProfile * 2048 + 512,
        keymapLen,
        `Read KB Fn Keymap P${activeProfile}`,
        opts,
      );
    } catch {
      // Fallback to factory map if device does not return custom keymap block
    }

    const extractLayerEntries = (layerBytes: Uint8Array, compareWithFactory: boolean): KeymapEntry[] =>
      resolvedKeys.map(({ def, matrixIndex }) => {
        const off = matrixIndex * 3;
        const rawBytes: [number, number, number] = [
          layerBytes[off] ?? 0,
          layerBytes[off + 1] ?? 0,
          layerBytes[off + 2] ?? 0,
        ];
        const isModified =
          compareWithFactory && factoryMap.length >= off + 3
            ? rawBytes[0] !== factoryMap[off] ||
              rawBytes[1] !== factoryMap[off + 1] ||
              rawBytes[2] !== factoryMap[off + 2]
            : !compareWithFactory && (rawBytes[0] !== 0 || rawBytes[1] !== 0 || rawBytes[2] !== 0);
        return {
          matrixIndex,
          keyCode: def.keyCode,
          rawBytes,
          displayLabel: formatKeyEntryLabel(rawBytes),
          isModified,
        };
      });

    const keys: HallEffectKeyConfig[] = resolvedKeys.map(({ def, matrixIndex }) => {
      const rec = decodeTriggerRecord(triggerBytes, matrixIndex * 8);
      return {
        keyCode: def.keyCode,
        label: def.label,
        hidUsage: def.hidUsage,
        matrixIndex,
        row: def.row,
        widthU: def.widthU,
        switchType: rec.switchType,
        mode: rec.mode,
        actuationMm: rec.actuationMm,
        rapidTriggerEnabled: rec.mode === 2,
        rtPressMm: rec.rtPressMm,
        rtReleaseMm: rec.rtReleaseMm,
        continuousRt: false,
        topDeadZoneMm: rec.pressDeadZoneMm,
        bottomDeadZoneMm: rec.releaseDeadZoneMm,
      };
    });

    return {
      firmwareVersion,
      buildDate: buildDate || undefined,
      activeProfile,
      profileCount,
      profileOrder,
      macMode,
      pollingRateHz,
      globalDeadZone,
      lighting,
      keymapBase: extractLayerEntries(baseMapBytes, true),
      keymapFn: extractLayerEntries(fnMapBytes, false),
      factoryKeymapBytes: factoryMap.length > 0 ? Array.from(factoryMap) : undefined,
      rawSettingsBlock: Array.from(settingsBytes),
      socdPairs: [{ id: 'socd-ad', keyA: 'A', keyB: 'D', mode: 'last-input' }],
      keys,
    };
  }

  async switchProfile(
    handle: HidDeviceHandle,
    profileIndex: number,
    currentState: Pick<HallEffectConfigState, 'profileCount' | 'profileOrder'>,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('switchProfile', opts);
    if (!Number.isInteger(profileIndex) || profileIndex < 0 || profileIndex >= this.caps.maxProfiles) {
      throw new ProtocolRangeError('activeProfile', profileIndex, `0..${this.caps.maxProfiles - 1}`);
    }
    const payload = new Uint8Array(6);
    payload[0] = profileIndex;
    payload[1] = currentState.profileCount;
    for (let i = 0; i < 4; i++) {
      payload[2 + i] = currentState.profileOrder[i] ?? i;
    }
    await this.writeBlock(handle, CMD_KB_WRITE_PROFILES, 0, payload, `Switch KB Profile ${profileIndex + 1}`, opts);
  }

  async setSettings(
    handle: HidDeviceHandle,
    profileIndex: number,
    rawSettingsBlock: number[] | undefined,
    patch: { macMode?: boolean; pollingRateHz?: number; globalDeadZone?: number },
    opts?: ProtocolSessionOptions,
  ): Promise<number[]> {
    this.assertWritable('setSettings', opts);
    const block = new Uint8Array(64);
    if (rawSettingsBlock && rawSettingsBlock.length >= 64) {
      block.set(rawSettingsBlock.slice(0, 64));
    }
    if (patch.macMode !== undefined) {
      if (patch.macMode) {
        block[1] |= 0x02;
      } else {
        block[1] &= ~0x02;
      }
    }
    if (patch.pollingRateHz !== undefined) {
      const code = pollingRateToKbCode(patch.pollingRateHz);
      if (code === undefined) {
        throw new ProtocolRangeError('pollingRateHz', patch.pollingRateHz, this.caps.pollingRatesHz.join(', '));
      }
      block[4] = (block[4] & 0xf0) | (code & 0x0f);
    }
    if (patch.globalDeadZone !== undefined) {
      if (!Number.isInteger(patch.globalDeadZone) || patch.globalDeadZone < 0 || patch.globalDeadZone > 100) {
        throw new ProtocolRangeError('globalDeadZone', patch.globalDeadZone, '0..100');
      }
      block[5] = patch.globalDeadZone;
    }
    await this.writeBlock(handle, CMD_KB_WRITE_SETTINGS, profileIndex * 64, block, 'Write KB Settings', opts);
    return Array.from(block);
  }

  /**
   * Toggles the volatile live key-travel telemetry bit (settings block byte[7] bit 3).
   * Completely independent of factory magnetic calibration; preserves all other bytes.
   */
  async setLiveTravelMode(
    handle: HidDeviceHandle,
    profileIndex: number,
    rawSettingsBlock: number[] | undefined,
    enabled: boolean,
    opts?: ProtocolSessionOptions,
  ): Promise<number[]> {
    this.assertWritable('setLiveTravelMode', opts);
    const block = new Uint8Array(64);
    if (rawSettingsBlock && rawSettingsBlock.length >= 64) {
      block.set(rawSettingsBlock.slice(0, 64));
    } else {
      const current = await this.readBlock(
        handle,
        CMD_KB_READ_SETTINGS,
        profileIndex * 64,
        64,
        `Read KB Settings P${profileIndex}`,
        opts,
      );
      block.set(current.subarray(0, 64));
    }
    if (enabled) {
      block[7] |= SETTINGS_DEBUG_TRAVEL_BIT;
    } else {
      block[7] &= ~SETTINGS_DEBUG_TRAVEL_BIT;
    }
    await this.writeBlock(
      handle,
      CMD_KB_WRITE_SETTINGS,
      profileIndex * 64,
      block,
      enabled ? 'Enable Live Travel Telemetry' : 'Disable Live Travel Telemetry',
      opts,
    );
    return Array.from(block);
  }

  async setLighting(
    handle: HidDeviceHandle,
    profileIndex: number,
    rawSettingsBlock: number[] | undefined,
    lighting: KeyboardLightingState,
    opts?: ProtocolSessionOptions,
  ): Promise<number[]> {
    this.assertWritable('setLighting', opts);
    if (!Number.isInteger(lighting.brightness) || lighting.brightness < 0 || lighting.brightness > 100) {
      throw new ProtocolRangeError('lighting.brightness', lighting.brightness, '0..100');
    }
    if (!Number.isInteger(lighting.speed) || lighting.speed < 0 || lighting.speed > 4) {
      throw new ProtocolRangeError('lighting.speed', lighting.speed, '0..4');
    }
    const block = new Uint8Array(64);
    if (rawSettingsBlock && rawSettingsBlock.length >= 64) {
      block.set(rawSettingsBlock.slice(0, 64));
    }
    const [r, g, b] = hexToRgb(lighting.colorHex);
    block[8] = lighting.effectId & 0xff;
    block[9] = lighting.brightness & 0xff;
    block[10] = (4 - lighting.speed) & 0xff;
    block[11] = lighting.direction & 0xff;
    block[12] = lighting.usePresetColor ? 1 : 0;
    block[14] = r;
    block[15] = g;
    block[16] = b;
    await this.writeBlock(handle, CMD_KB_WRITE_SETTINGS, profileIndex * 64, block, 'Write KB RGB Lighting', opts);
    return Array.from(block);
  }

  async setKeyBinding(
    handle: HidDeviceHandle,
    profileIndex: number,
    layer: 0 | 1,
    matrixIndex: number,
    rawBytes: [number, number, number],
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setKeyBinding', opts);
    if (!Number.isInteger(matrixIndex) || matrixIndex < 0 || matrixIndex >= 128) {
      throw new ProtocolRangeError('matrixIndex', matrixIndex, '0..127');
    }
    const offset = profileIndex * 2048 + layer * 512 + matrixIndex * 3;
    await this.writeBlock(
      handle,
      CMD_KB_WRITE_KEYMAP,
      offset,
      new Uint8Array(rawBytes),
      `Write Keymap L${layer} slot ${matrixIndex} -> ${formatKeyEntryLabel(rawBytes)}`,
      opts,
    );
  }

  async resetKeyToFactory(
    handle: HidDeviceHandle,
    profileIndex: number,
    layer: 0 | 1,
    matrixIndex: number,
    factoryKeymapBytes: number[] | undefined,
    opts?: ProtocolSessionOptions,
  ): Promise<[number, number, number]> {
    this.assertWritable('resetKeyToFactory', opts);
    const off = matrixIndex * 3;
    const targetBytes: [number, number, number] =
      layer === 0 && factoryKeymapBytes && factoryKeymapBytes.length >= off + 3
        ? [factoryKeymapBytes[off], factoryKeymapBytes[off + 1], factoryKeymapBytes[off + 2]]
        : [0x00, 0x00, 0x00];
    await this.setKeyBinding(handle, profileIndex, layer, matrixIndex, targetBytes, opts);
    return targetBytes;
  }

  async writeKeyTriggers(
    handle: HidDeviceHandle,
    profileIndex: number,
    keys: HallEffectKeyConfig[],
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('writeKeyTriggers', opts);
    for (const k of keys) {
      this.validateKeyTrigger(k);
    }
    for (const k of keys) {
      const record = encodeTriggerRecord({
        switchType: k.switchType,
        mode: k.rapidTriggerEnabled ? 2 : 1,
        actuationMm: k.actuationMm,
        rtPressMm: k.rtPressMm,
        rtReleaseMm: k.rtReleaseMm,
        pressDeadZoneMm: k.topDeadZoneMm,
        releaseDeadZoneMm: k.bottomDeadZoneMm,
      });
      await this.writeBlock(
        handle,
        CMD_KB_WRITE_TRIGGER,
        profileIndex * 1024 + k.matrixIndex * 8,
        record,
        `Write Trigger ${k.label} (${k.actuationMm.toFixed(2)}mm)`,
        opts,
      );
    }
  }

  async applySafeTypingPreset(
    handle: HidDeviceHandle,
    currentState: HallEffectConfigState,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('applySafeTypingPreset', opts);
    const safeKeys: HallEffectKeyConfig[] = currentState.keys.map((k) => ({
      ...k,
      mode: 1,
      actuationMm: SAFE_TYPING_ACTUATION_MM,
      rapidTriggerEnabled: false,
      rtPressMm: 0.3,
      rtReleaseMm: 0.3,
      topDeadZoneMm: 0.1,
      bottomDeadZoneMm: 0.1,
    }));
    await this.writeKeyTriggers(handle, currentState.activeProfile, safeKeys, opts);
    return {
      ...currentState,
      keys: safeKeys,
    };
  }

  exportBackup(state: HallEffectConfigState): HallEffectConfigBackupV1 {
    return {
      schemaVersion: 1,
      deviceId: this.profile.id,
      deviceName: this.profile.displayName,
      exportedAt: new Date().toISOString(),
      config: {
        activeProfile: state.activeProfile,
        macMode: state.macMode,
        pollingRateHz: state.pollingRateHz,
        globalDeadZone: state.globalDeadZone,
        socdPairs: state.socdPairs,
        keys: state.keys.map((k) => ({
          keyCode: k.keyCode,
          matrixIndex: k.matrixIndex,
          mode: k.mode,
          actuationMm: k.actuationMm,
          rapidTriggerEnabled: k.rapidTriggerEnabled,
          rtPressMm: k.rtPressMm,
          rtReleaseMm: k.rtReleaseMm,
          topDeadZoneMm: k.topDeadZoneMm,
          bottomDeadZoneMm: k.bottomDeadZoneMm,
        })),
      },
    };
  }

  async applyBackup(
    handle: HidDeviceHandle,
    backup: HallEffectConfigBackupV1,
    currentState: HallEffectConfigState,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('applyBackup', opts);
    if (backup.schemaVersion !== 1) {
      throw new ProtocolRangeError('schemaVersion', String(backup.schemaVersion), '1');
    }
    const byCode = new Map(backup.config.keys.map((k) => [k.keyCode, k]));
    const mergedKeys = currentState.keys.map((k) => {
      const saved = byCode.get(k.keyCode);
      if (!saved) return k;
      return {
        ...k,
        mode: saved.mode,
        actuationMm: saved.actuationMm,
        rapidTriggerEnabled: saved.rapidTriggerEnabled,
        rtPressMm: saved.rtPressMm,
        rtReleaseMm: saved.rtReleaseMm,
        topDeadZoneMm: saved.topDeadZoneMm,
        bottomDeadZoneMm: saved.bottomDeadZoneMm,
      };
    });
    for (const k of mergedKeys) {
      this.validateKeyTrigger(k);
    }

    const updatedRaw = await this.setSettings(
      handle,
      currentState.activeProfile,
      currentState.rawSettingsBlock,
      {
        macMode: backup.config.macMode,
        globalDeadZone: backup.config.globalDeadZone,
      },
      opts,
    );
    await this.writeKeyTriggers(handle, currentState.activeProfile, mergedKeys, opts);

    return {
      ...currentState,
      macMode: backup.config.macMode,
      globalDeadZone: backup.config.globalDeadZone,
      rawSettingsBlock: updatedRaw,
      socdPairs: backup.config.socdPairs,
      keys: mergedKeys,
    };
  }
}
