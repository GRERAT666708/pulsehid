import {
  formatBytes,
  ProtocolRangeError,
  ProtocolWriteBlockedError,
  type DeviceProfileDefinition,
  type DksActionSlot,
  type HallEffectAdvancedState,
  type HallEffectCapabilities,
  type HallEffectConfigBackupV1,
  type HallEffectConfigState,
  type HallEffectKeyConfig,
  type HidDeviceHandle,
  type KeyboardLightingState,
  type KeyboardSideLightingState,
  type KeymapEntry,
  type KeyPairBindingKind,
  type MchoseActionBytes,
  type OnboardMacroMode,
  type OnboardMacroSlot,
  type ProtocolSessionOptions,
  type SocdPairConfig,
  type SocdPriority,
} from '@pulsehid/hid-core';
import {
  ACTION_TYPE_DKS,
  ACTION_TYPE_LT,
  ACTION_TYPE_MACRO,
  ACTION_TYPE_MOD_TAP,
  ACTION_TYPE_RS,
  ACTION_TYPE_SOCD,
  ACTION_TYPE_TOGGLE,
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
  CMD_KB_WRITE_PROFILES,
  CMD_KB_WRITE_SETTINGS,
  CMD_KB_WRITE_TOGGLE,
  CMD_KB_WRITE_TRIGGER,
  decode64Reply,
  decodeSideLighting,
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
  usageToActionBytes,
} from './codec.js';
import {
  allocateFreePairSlots,
  allocateFreeSlot,
  buildLiveKeyColorPackets,
  computeMacroRegionReadLength,
  decodeMacroRegion,
  decodePerKeyRgbTable,
  encodeDksRecord,
  encodeMacroRegion,
  encodeModTapRecord,
  encodePerKeyRgbTable,
  encodeToggleRecord,
  GLW_DKS_PROFILE_STRIDE,
  GLW_DKS_RECORD_SIZE,
  GLW_KEY_COLOR_SLOTS,
  GLW_KEY_COLORS_PROFILE_STRIDE,
  GLW_MACRO_COUNT,
  GLW_MACRO_HEADER_SIZE,
  GLW_MT_PROFILE_STRIDE,
  GLW_MT_RECORD_SIZE,
  GLW_TOGGLE_PROFILE_STRIDE,
  GLW_TOGGLE_RECORD_SIZE,
  mirrorSocdPriority,
  parseAdvancedBindingsFromProfile,
} from './advanced-codec.js';
import { getGlwLayout, resolveMatrixIndicesFromFactoryMap } from './layouts-glw.js';

export const SAFE_TYPING_ACTUATION_MM = 1.5;
export const BULK_LOW_ACTUATION_WARNING_MM = 0.15;

function createEmptyAdvancedState(): HallEffectAdvancedState {
  return {
    dks: [],
    modTap: [],
    toggle: [],
    pairs: [],
    usedDksSlots: [],
    usedMtSlots: [],
    usedToggleSlots: [],
  };
}

function createEmptyMacroSlots(): OnboardMacroSlot[] {
  return Array.from({ length: GLW_MACRO_COUNT }, (_, index) => ({
    index,
    mode: 1 as OnboardMacroMode,
    steps: [],
  }));
}

function socdPriorityToLegacyMode(p: SocdPriority): SocdPairConfig['mode'] {
  if (p === 1) return 'first-priority';
  if (p === 2) return 'second-priority';
  if (p === 3) return 'neutral';
  return 'last-input';
}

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

  private validateKeyTrigger(
    key: Pick<
      HallEffectKeyConfig,
      'keyCode' | 'actuationMm' | 'rtPressMm' | 'rtReleaseMm' | 'topDeadZoneMm' | 'bottomDeadZoneMm'
    >,
  ): void {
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
        throw new ProtocolRangeError(
          `${key.keyCode}.${label}`,
          v,
          `${this.caps.rtMinMm}..${this.caps.rtMaxMm}`,
        );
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

    for (let tries = 0; tries < 24; tries++) {
      const reply = await handle.readInputReport(500, 64);
      if (!reply) break;
      const decoded = decode64Reply(reply.data);
      if (decoded && decoded.cmd === cmd && decoded.offset === offset) {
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

  private resolveFactoryActionForMatrix(
    state: Pick<HallEffectConfigState, 'factoryKeymapBytes' | 'keys'>,
    matrixIndex: number,
  ): MchoseActionBytes {
    const off = matrixIndex * 3;
    if (state.factoryKeymapBytes && state.factoryKeymapBytes.length >= off + 3) {
      const candidate: MchoseActionBytes = [
        state.factoryKeymapBytes[off],
        state.factoryKeymapBytes[off + 1],
        state.factoryKeymapBytes[off + 2],
      ];
      if (candidate[0] !== 0 || candidate[1] !== 0 || candidate[2] !== 0) {
        return candidate;
      }
    }
    const key = state.keys.find((k) => k.matrixIndex === matrixIndex);
    if (key) return usageToActionBytes(key.hidUsage);
    return [0x10, 0x00, 0x04];
  }

  async readConfig(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<HallEffectConfigState> {
    const macroMemoryBytes: 4096 | 8192 = this.caps.macroMemoryBytes ?? 8192;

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
    const sideLight = this.caps.supportsSideLight ? decodeSideLighting(settingsBytes) : undefined;
    const lighting: KeyboardLightingState = {
      effectId: settingsBytes[8] ?? 6,
      brightness: Math.max(0, Math.min(100, settingsBytes[9] ?? 60)),
      speed: Math.max(0, Math.min(4, 4 - (settingsBytes[10] ?? 2))),
      direction: settingsBytes[11] ?? 0,
      usePresetColor: (settingsBytes[12] ?? 1) === 1,
      colorHex: rgbToHex(settingsBytes[14] ?? 59, settingsBytes[15] ?? 130, settingsBytes[16] ?? 246),
      sideLight,
    };

    // 4. Factory keymap (0x07) to resolve real physical matrix indices for any glw layout
    let usageToMatrix = new Map<number, number>();
    let factoryMap: Uint8Array = new Uint8Array(0);
    try {
      factoryMap = await this.readBlock(handle, CMD_KB_FACTORY_KEYMAP, 0, 384, 'Read Factory Keymap', opts);
      usageToMatrix = resolveMatrixIndicesFromFactoryMap(factoryMap);
    } catch {
      // Fallback to static default slot order
    }

    const layoutDefs = getGlwLayout(this.caps.layoutId ?? 'ace68');
    const resolvedKeys = layoutDefs.map((def) => ({
      def,
      matrixIndex:
        def.hidUsage > 0 && usageToMatrix.has(def.hidUsage)
          ? usageToMatrix.get(def.hidUsage)!
          : def.hidUsage === 0 && usageToMatrix.has(0)
            ? usageToMatrix.get(0)!
            : def.defaultMatrixIndex,
    }));
    const maxSlot = resolvedKeys.reduce((m, k) => Math.max(m, k.matrixIndex), layoutDefs.length - 1);

    // 5. Per-key 8-byte trigger records (0xA0)
    const triggerBytes = await this.readBlock(
      handle,
      CMD_KB_READ_TRIGGER,
      activeProfile * 1024,
      (maxSlot + 1) * 8,
      `Read KB Triggers P${activeProfile}`,
      opts,
    );

    // 6. Base Layer (layer 0) & Fn Layer (layer 1) keymaps (0x08)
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
        const rawBytes: MchoseActionBytes = [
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

    const keymapBase = extractLayerEntries(baseMapBytes, true);
    const keymapFn = extractLayerEntries(fnMapBytes, false);

    const keys: HallEffectKeyConfig[] = resolvedKeys.map(({ def, matrixIndex }) => {
      const rec = decodeTriggerRecord(triggerBytes, matrixIndex * 8);
      return {
        keyCode: def.keyCode,
        label: def.label,
        hidUsage: def.hidUsage,
        matrixIndex,
        row: def.row,
        widthU: def.widthU,
        gapBeforeU: def.gapBeforeU,
        switchType: rec.switchType,
        mode: rec.mode,
        priority: rec.priority ?? 0,
        actuationMm: rec.actuationMm,
        rapidTriggerEnabled: rec.mode === 1 || rec.mode === 2,
        continuousRt: rec.mode === 2,
        rtPressMm: rec.rtPressMm,
        rtReleaseMm: rec.rtReleaseMm,
        topDeadZoneMm: rec.pressDeadZoneMm,
        bottomDeadZoneMm: rec.releaseDeadZoneMm,
        pressPrecision: rec.pressPrecision,
        releasePrecision: rec.releasePrecision,
        spareBits: rec.spareBits,
      };
    });

    // 7. Per-key persistent RGB colors (0x0A, 384B covers 128 slots)
    let perKeyRgb: Record<number, string> = {};
    let rawKeyColorsBlock: number[] | undefined;
    try {
      const colorBytes = await this.readBlock(
        handle,
        CMD_KB_READ_KEY_COLORS,
        activeProfile * GLW_KEY_COLORS_PROFILE_STRIDE,
        (maxSlot + 1) * 3,
        `Read Per-Key RGB P${activeProfile}`,
        opts,
      );
      perKeyRgb = decodePerKeyRgbTable(colorBytes, maxSlot + 1);
      rawKeyColorsBlock = Array.from(colorBytes);
    } catch {
      // Optional on older variants
    }

    // 8. Advanced key tables (DKS 0xA2, MT/RS/SOCD/LT 0xA4, Toggle 0xA6)
    let advanced: HallEffectAdvancedState = createEmptyAdvancedState();
    try {
      const dksTable = await this.readBlock(
        handle,
        CMD_KB_READ_DKS,
        activeProfile * GLW_DKS_PROFILE_STRIDE,
        GLW_DKS_PROFILE_STRIDE,
        `Read DKS Table P${activeProfile}`,
        opts,
      );
      const mtTable = await this.readBlock(
        handle,
        CMD_KB_READ_MOD_TAP,
        activeProfile * GLW_MT_PROFILE_STRIDE,
        GLW_MT_RECORD_SIZE * 32,
        `Read MT/SOCD Table P${activeProfile}`,
        opts,
      );
      const toggleTable = await this.readBlock(
        handle,
        CMD_KB_READ_TOGGLE,
        activeProfile * GLW_TOGGLE_PROFILE_STRIDE,
        GLW_TOGGLE_RECORD_SIZE * 32,
        `Read Toggle Table P${activeProfile}`,
        opts,
      );
      advanced = parseAdvancedBindingsFromProfile({
        keys,
        keymapBase,
        keymapFn,
        dksTable,
        mtTable,
        toggleTable,
      });
    } catch {
      advanced = createEmptyAdvancedState();
    }

    // 9. 16-slot shared onboard macros (0x0C): read 64B header first, then only active tail
    let macros: OnboardMacroSlot[] = createEmptyMacroSlots();
    try {
      const header = await this.readBlock(
        handle,
        CMD_KB_READ_MACROS,
        0,
        GLW_MACRO_HEADER_SIZE,
        'Read Macro Header',
        opts,
      );
      const readLen = computeMacroRegionReadLength(header, macroMemoryBytes);
      const fullRegion = new Uint8Array(readLen);
      fullRegion.set(header.subarray(0, Math.min(header.length, readLen)), 0);
      if (readLen > GLW_MACRO_HEADER_SIZE) {
        const tail = await this.readBlock(
          handle,
          CMD_KB_READ_MACROS,
          GLW_MACRO_HEADER_SIZE,
          readLen - GLW_MACRO_HEADER_SIZE,
          'Read Macro Body',
          opts,
        );
        fullRegion.set(tail, GLW_MACRO_HEADER_SIZE);
      }
      macros = decodeMacroRegion(fullRegion);
    } catch {
      macros = createEmptyMacroSlots();
    }

    const socdPairs: SocdPairConfig[] = advanced.pairs
      .filter((p) => p.kind === 'socd')
      .map((p) => ({
        id: `socd-${p.keyAMatrix}-${p.keyBMatrix}`,
        keyA: p.keyALabel,
        keyB: p.keyBLabel,
        mode: socdPriorityToLegacyMode(p.socdPriority ?? 0),
      }));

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
      perKeyRgb,
      rawKeyColorsBlock,
      keymapBase,
      keymapFn,
      factoryKeymapBytes: factoryMap.length > 0 ? Array.from(factoryMap) : undefined,
      rawSettingsBlock: Array.from(settingsBytes),
      socdPairs,
      advanced,
      macros,
      macroMemoryBytes,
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
    block[0] &= ~0x01; // Never set bootloader flag
    if (patch.macMode !== undefined) {
      if (patch.macMode) block[1] |= 0x02;
      else block[1] &= ~0x02;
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
    block[0] &= ~0x01;
    if (enabled) block[7] |= SETTINGS_DEBUG_TRAVEL_BIT;
    else block[7] &= ~SETTINGS_DEBUG_TRAVEL_BIT;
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
    block[0] &= ~0x01;
    const [r, g, b] = hexToRgb(lighting.colorHex);
    block[8] = lighting.effectId & 0xff;
    block[9] = lighting.brightness & 0xff;
    block[10] = (4 - lighting.speed) & 0xff;
    block[11] = lighting.direction & 0xff;
    block[12] = lighting.usePresetColor ? 1 : 0;
    block[14] = r;
    block[15] = g;
    block[16] = b;
    const finalBlock = lighting.sideLight
      ? applySideLightingToSettings(block, lighting.sideLight)
      : block;
    await this.writeBlock(handle, CMD_KB_WRITE_SETTINGS, profileIndex * 64, finalBlock, 'Write KB RGB Lighting', opts);
    return Array.from(finalBlock);
  }

  async setSideLighting(
    handle: HidDeviceHandle,
    profileIndex: number,
    rawSettingsBlock: number[] | undefined,
    sideLight: KeyboardSideLightingState,
    opts?: ProtocolSessionOptions,
  ): Promise<number[]> {
    this.assertWritable('setSideLighting', opts);
    const block = new Uint8Array(64);
    if (rawSettingsBlock && rawSettingsBlock.length >= 64) {
      block.set(rawSettingsBlock.slice(0, 64));
    }
    const nextBlock = applySideLightingToSettings(block, sideLight);
    await this.writeBlock(handle, CMD_KB_WRITE_SETTINGS, profileIndex * 64, nextBlock, 'Write KB Side Light-Box', opts);
    return Array.from(nextBlock);
  }

  /**
   * Volatile RAM per-key RGB live preview (`0xDD`): zero flash wear, auto-reverts when stopped.
   */
  async previewLivePerKeyRgb(
    handle: HidDeviceHandle,
    perKeyRgb: Record<number, string>,
    maxSlot: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('previewLivePerKeyRgb', opts);
    const packets = buildLiveKeyColorPackets(perKeyRgb, maxSlot);
    for (const pkt of packets) {
      await handle.sendOutputReport(0, pkt);
      const reply = await handle.readInputReport(250, 64);
      if (reply) {
        const dec = decode64Reply(reply.data);
        if (dec && dec.cmd === CMD_KB_LIVE_KEY_COLORS) {
          continue;
        }
      }
    }
  }

  /**
   * Persists per-key RGB color table (`0x0B`) to onboard flash and optionally activates
   * the Custom Per-Key effect (`effectId = 0`).
   */
  async writePerKeyRgb(
    handle: HidDeviceHandle,
    profileIndex: number,
    perKeyRgb: Record<number, string>,
    baseBlock: number[] | undefined,
    maxSlot: number,
    opts?: ProtocolSessionOptions,
  ): Promise<number[]> {
    this.assertWritable('writePerKeyRgb', opts);
    const slotCount = Math.min(GLW_KEY_COLOR_SLOTS, Math.max(maxSlot + 1, 68));
    const table = encodePerKeyRgbTable(perKeyRgb, baseBlock, slotCount);
    await this.writeBlock(
      handle,
      CMD_KB_WRITE_KEY_COLORS,
      profileIndex * GLW_KEY_COLORS_PROFILE_STRIDE,
      table,
      `Write Per-Key RGB P${profileIndex}`,
      opts,
    );
    return Array.from(table);
  }

  async setKeyBinding(
    handle: HidDeviceHandle,
    profileIndex: number,
    layer: 0 | 1,
    matrixIndex: number,
    rawBytes: MchoseActionBytes,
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
  ): Promise<MchoseActionBytes> {
    this.assertWritable('resetKeyToFactory', opts);
    const off = matrixIndex * 3;
    const targetBytes: MchoseActionBytes =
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
      const mode: 0 | 1 | 2 = !k.rapidTriggerEnabled ? 0 : k.continuousRt ? 2 : 1;
      const record = encodeTriggerRecord({
        switchType: k.switchType,
        mode,
        priority: k.priority ?? 0,
        actuationMm: k.actuationMm,
        rtPressMm: k.rtPressMm,
        rtReleaseMm: k.rtReleaseMm,
        pressDeadZoneMm: k.topDeadZoneMm,
        releaseDeadZoneMm: k.bottomDeadZoneMm,
        pressPrecision: k.pressPrecision,
        releasePrecision: k.releasePrecision,
        spareBits: k.spareBits,
      });
      await this.writeBlock(
        handle,
        CMD_KB_WRITE_TRIGGER,
        profileIndex * 1024 + k.matrixIndex * 8,
        record,
        `Write Trigger ${k.label} (${k.actuationMm.toFixed(2)}mm, mode=${mode})`,
        opts,
      );
    }
  }

  // -------------------------------------------------------------------------
  // True Hardware Advanced Keys (SOCD / RS / LT / Mod-Tap / Toggle / DKS)
  // -------------------------------------------------------------------------

  async savePairBinding(
    handle: HidDeviceHandle,
    state: HallEffectConfigState,
    kind: KeyPairBindingKind,
    keyAMatrix: number,
    keyBMatrix: number,
    socdPriority: SocdPriority = 0,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('savePairBinding', opts);
    if (keyAMatrix === keyBMatrix) {
      throw new ProtocolRangeError('pair', `${keyAMatrix}=${keyBMatrix}`, '必须选择两颗不同的物理按键');
    }
    const keyA = state.keys.find((k) => k.matrixIndex === keyAMatrix);
    const keyB = state.keys.find((k) => k.matrixIndex === keyBMatrix);
    if (!keyA || !keyB) {
      throw new Error('选中的配对按键不在当前配列中');
    }

    // Reuse existing slots if editing the exact same pair, else allocate 2 free MT slots
    const existing = state.advanced.pairs.find(
      (p) =>
        (p.keyAMatrix === keyAMatrix && p.keyBMatrix === keyBMatrix) ||
        (p.keyAMatrix === keyBMatrix && p.keyBMatrix === keyAMatrix),
    );
    const [slotA, slotB] = existing
      ? [existing.slotA, existing.slotB]
      : allocateFreePairSlots(state.advanced.usedMtSlots);

    const actionA = this.resolveFactoryActionForMatrix(state, keyAMatrix);
    const actionB = this.resolveFactoryActionForMatrix(state, keyBMatrix);

    // 1. Write both MT table entries (0xA5): keyA -> {A, B}, keyB -> {B, A}
    await this.writeBlock(
      handle,
      CMD_KB_WRITE_MOD_TAP,
      state.activeProfile * GLW_MT_PROFILE_STRIDE + slotA * GLW_MT_RECORD_SIZE,
      encodeModTapRecord(actionA, actionB),
      `Write ${kind.toUpperCase()} MT slot ${slotA}`,
      opts,
    );
    await this.writeBlock(
      handle,
      CMD_KB_WRITE_MOD_TAP,
      state.activeProfile * GLW_MT_PROFILE_STRIDE + slotB * GLW_MT_RECORD_SIZE,
      encodeModTapRecord(actionB, actionA),
      `Write ${kind.toUpperCase()} MT slot ${slotB}`,
      opts,
    );

    // 2. Bind both keys on Base Layer keymap (0x09)
    const actionType =
      kind === 'socd' ? ACTION_TYPE_SOCD : kind === 'rs' ? ACTION_TYPE_RS : ACTION_TYPE_LT;
    await this.setKeyBinding(
      handle,
      state.activeProfile,
      0,
      keyAMatrix,
      [actionType, slotA, keyBMatrix],
      opts,
    );
    await this.setKeyBinding(
      handle,
      state.activeProfile,
      0,
      keyBMatrix,
      [actionType, slotB, keyAMatrix],
      opts,
    );

    // 3. For SOCD, write hardware priority & mirrored priority into Byte 1 high nibble of triggers
    if (kind === 'socd') {
      const updatedA: HallEffectKeyConfig = { ...keyA, priority: socdPriority };
      const updatedB: HallEffectKeyConfig = { ...keyB, priority: mirrorSocdPriority(socdPriority) };
      await this.writeKeyTriggers(handle, state.activeProfile, [updatedA, updatedB], opts);
    }

    return this.readConfig(handle, { readOnly: true, onLog: opts?.onLog });
  }

  async saveModTapBinding(
    handle: HidDeviceHandle,
    state: HallEffectConfigState,
    matrixIndex: number,
    tapAction: MchoseActionBytes,
    holdAction: MchoseActionBytes,
    holdMs: number,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('saveModTapBinding', opts);
    const holdUnits = Math.max(1, Math.min(255, Math.round(holdMs / 10)));
    const existing = state.advanced.modTap.find((m) => m.matrixIndex === matrixIndex);
    const slot = existing ? existing.slot : allocateFreeSlot(state.advanced.usedMtSlots);

    await this.writeBlock(
      handle,
      CMD_KB_WRITE_MOD_TAP,
      state.activeProfile * GLW_MT_PROFILE_STRIDE + slot * GLW_MT_RECORD_SIZE,
      encodeModTapRecord(tapAction, holdAction),
      `Write Mod-Tap slot ${slot}`,
      opts,
    );
    await this.setKeyBinding(
      handle,
      state.activeProfile,
      0,
      matrixIndex,
      [ACTION_TYPE_MOD_TAP, slot, holdUnits],
      opts,
    );
    return this.readConfig(handle, { readOnly: true, onLog: opts?.onLog });
  }

  async saveToggleBinding(
    handle: HidDeviceHandle,
    state: HallEffectConfigState,
    matrixIndex: number,
    targetAction: MchoseActionBytes,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('saveToggleBinding', opts);
    const existing = state.advanced.toggle.find((t) => t.matrixIndex === matrixIndex);
    const slot = existing ? existing.slot : allocateFreeSlot(state.advanced.usedToggleSlots);

    await this.writeBlock(
      handle,
      CMD_KB_WRITE_TOGGLE,
      state.activeProfile * GLW_TOGGLE_PROFILE_STRIDE + slot * GLW_TOGGLE_RECORD_SIZE,
      encodeToggleRecord(targetAction),
      `Write Toggle slot ${slot}`,
      opts,
    );
    await this.setKeyBinding(
      handle,
      state.activeProfile,
      0,
      matrixIndex,
      [ACTION_TYPE_TOGGLE, slot, 0x00],
      opts,
    );
    return this.readConfig(handle, { readOnly: true, onLog: opts?.onLog });
  }

  async saveDksBinding(
    handle: HidDeviceHandle,
    state: HallEffectConfigState,
    matrixIndex: number,
    pointsMm: [number, number, number, number],
    actions: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot],
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('saveDksBinding', opts);
    const existing = state.advanced.dks.find((d) => d.matrixIndex === matrixIndex);
    const slot = existing ? existing.slot : allocateFreeSlot(state.advanced.usedDksSlots);
    const record = encodeDksRecord(pointsMm, actions);

    await this.writeBlock(
      handle,
      CMD_KB_WRITE_DKS,
      state.activeProfile * GLW_DKS_PROFILE_STRIDE + slot * GLW_DKS_RECORD_SIZE,
      record,
      `Write DKS slot ${slot}`,
      opts,
    );
    await this.setKeyBinding(
      handle,
      state.activeProfile,
      0,
      matrixIndex,
      [ACTION_TYPE_DKS, slot, 0x00],
      opts,
    );
    return this.readConfig(handle, { readOnly: true, onLog: opts?.onLog });
  }

  async removeAdvancedBinding(
    handle: HidDeviceHandle,
    state: HallEffectConfigState,
    matrixIndex: number,
    partnerMatrixIndex?: number,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('removeAdvancedBinding', opts);
    const targets = partnerMatrixIndex !== undefined ? [matrixIndex, partnerMatrixIndex] : [matrixIndex];
    const keysToClearPriority: HallEffectKeyConfig[] = [];

    for (const m of targets) {
      await this.resetKeyToFactory(handle, state.activeProfile, 0, m, state.factoryKeymapBytes, opts);
      const k = state.keys.find((x) => x.matrixIndex === m);
      if (k && (k.priority ?? 0) !== 0) {
        keysToClearPriority.push({ ...k, priority: 0 });
      }
    }
    if (keysToClearPriority.length > 0) {
      await this.writeKeyTriggers(handle, state.activeProfile, keysToClearPriority, opts);
    }
    return this.readConfig(handle, { readOnly: true, onLog: opts?.onLog });
  }

  // -------------------------------------------------------------------------
  // 16-Slot Shared Onboard Macros (0x0C / 0x0D)
  // -------------------------------------------------------------------------

  async writeMacros(
    handle: HidDeviceHandle,
    macros: OnboardMacroSlot[],
    macroMemoryBytes: 4096 | 8192,
    opts?: ProtocolSessionOptions,
  ): Promise<OnboardMacroSlot[]> {
    this.assertWritable('writeMacros', opts);
    const region = encodeMacroRegion(macros, macroMemoryBytes);
    await this.writeBlock(handle, CMD_KB_WRITE_MACROS, 0, region, `Write Onboard Macros (${region.length}B)`, opts);
    // Read back header to verify flash write succeeded
    const verifyHeader = await this.readBlock(
      handle,
      CMD_KB_READ_MACROS,
      0,
      GLW_MACRO_HEADER_SIZE,
      'Verify Macro Header',
      opts,
    );
    if (verifyHeader[32] !== 0x81 || verifyHeader[33] !== 0x7e) {
      throw new Error('板载宏写入校验失败（魔数未匹配）');
    }
    return decodeMacroRegion(region);
  }

  async bindMacroToKey(
    handle: HidDeviceHandle,
    profileIndex: number,
    layer: 0 | 1,
    matrixIndex: number,
    macroIndex: number,
    mode: OnboardMacroMode,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('bindMacroToKey', opts);
    if (!Number.isInteger(macroIndex) || macroIndex < 0 || macroIndex >= GLW_MACRO_COUNT) {
      throw new ProtocolRangeError('macroIndex', macroIndex, '0..15');
    }
    await this.setKeyBinding(
      handle,
      profileIndex,
      layer,
      matrixIndex,
      [ACTION_TYPE_MACRO, macroIndex, mode],
      opts,
    );
  }

  async applySafeTypingPreset(
    handle: HidDeviceHandle,
    currentState: HallEffectConfigState,
    opts?: ProtocolSessionOptions,
  ): Promise<HallEffectConfigState> {
    this.assertWritable('applySafeTypingPreset', opts);
    const safeKeys: HallEffectKeyConfig[] = currentState.keys.map((k) => ({
      ...k,
      mode: 0,
      actuationMm: SAFE_TYPING_ACTUATION_MM,
      rapidTriggerEnabled: false,
      continuousRt: false,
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
      schemaVersion: 2,
      deviceId: this.profile.id,
      deviceName: this.profile.displayName,
      exportedAt: new Date().toISOString(),
      config: {
        activeProfile: state.activeProfile,
        macMode: state.macMode,
        pollingRateHz: state.pollingRateHz,
        globalDeadZone: state.globalDeadZone,
        socdPairs: state.socdPairs,
        perKeyRgb: state.perKeyRgb,
        sideLight: state.lighting.sideLight,
        macros: state.macros,
        keys: state.keys.map((k) => ({
          keyCode: k.keyCode,
          matrixIndex: k.matrixIndex,
          mode: k.mode,
          priority: k.priority,
          actuationMm: k.actuationMm,
          rapidTriggerEnabled: k.rapidTriggerEnabled,
          continuousRt: k.continuousRt,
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
    if (backup.schemaVersion !== 1 && backup.schemaVersion !== 2) {
      throw new ProtocolRangeError('schemaVersion', String(backup.schemaVersion), '1 or 2');
    }
    const byCode = new Map(backup.config.keys.map((k) => [k.keyCode, k]));
    const mergedKeys = currentState.keys.map((k) => {
      const saved = byCode.get(k.keyCode);
      if (!saved) return k;
      return {
        ...k,
        mode: saved.mode,
        priority: saved.priority ?? k.priority ?? 0,
        actuationMm: saved.actuationMm,
        rapidTriggerEnabled: saved.rapidTriggerEnabled,
        continuousRt: saved.continuousRt ?? saved.mode === 2,
        rtPressMm: saved.rtPressMm,
        rtReleaseMm: saved.rtReleaseMm,
        topDeadZoneMm: saved.topDeadZoneMm,
        bottomDeadZoneMm: saved.bottomDeadZoneMm,
      };
    });
    for (const k of mergedKeys) {
      this.validateKeyTrigger(k);
    }

    let updatedRaw = await this.setSettings(
      handle,
      currentState.activeProfile,
      currentState.rawSettingsBlock,
      {
        macMode: backup.config.macMode,
        globalDeadZone: backup.config.globalDeadZone,
      },
      opts,
    );
    if (backup.config.sideLight && this.caps.supportsSideLight) {
      updatedRaw = await this.setSideLighting(
        handle,
        currentState.activeProfile,
        updatedRaw,
        backup.config.sideLight,
        opts,
      );
    }
    await this.writeKeyTriggers(handle, currentState.activeProfile, mergedKeys, opts);

    let nextPerKeyRgb = currentState.perKeyRgb;
    let nextRawKeyColors = currentState.rawKeyColorsBlock;
    if (backup.config.perKeyRgb && Object.keys(backup.config.perKeyRgb).length > 0) {
      const maxSlot = mergedKeys.reduce((m, k) => Math.max(m, k.matrixIndex), 67);
      nextRawKeyColors = await this.writePerKeyRgb(
        handle,
        currentState.activeProfile,
        backup.config.perKeyRgb,
        currentState.rawKeyColorsBlock,
        maxSlot,
        opts,
      );
      nextPerKeyRgb = backup.config.perKeyRgb;
    }

    return {
      ...currentState,
      macMode: backup.config.macMode,
      globalDeadZone: backup.config.globalDeadZone,
      lighting: {
        ...currentState.lighting,
        sideLight: backup.config.sideLight ?? currentState.lighting.sideLight,
      },
      perKeyRgb: nextPerKeyRgb,
      rawKeyColorsBlock: nextRawKeyColors,
      rawSettingsBlock: updatedRaw,
      socdPairs: backup.config.socdPairs,
      keys: mergedKeys,
    };
  }
}
