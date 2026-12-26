import {
  formatBytes,
  ProtocolRangeError,
  ProtocolWriteBlockedError,
  type BatteryStatus,
  type DeviceProfileDefinition,
  type DpiStage,
  type HidDeviceHandle,
  type MouseButtonActionKind,
  type MouseButtonMapping,
  type MouseCapabilities,
  type MouseConfigBackupV1,
  type MouseConfigState,
  type MouseProtocolAdapter,
  type MouseSensorFlagsUpdate,
  type ProtocolSessionOptions,
  type WirelessLinkState,
} from '@pulsehid/hid-core';
import {
  decodeInvertedPayload,
  decodeSensorFlags,
  decodeU16LE,
  encodeInvertedPayload,
  encodeU16LE,
  indexToPollingRate,
  lodMmToIndex,
  LONG_PAYLOAD_LENGTH,
  pollingRateToIndex,
  REPORT_ID_LONG,
  REPORT_ID_SHORT,
  SHORT_PAYLOAD_LENGTH,
} from './codec.js';
import {
  decodeMouseKeyComboRawValue,
  MOUSE_BUTTON_PRESET_GROUPS,
} from '../mouse-key-combo.js';

// Verified read commands
export const CMD_READ_STATUS = 0x03;
export const CMD_READ_VERSION = 0x04;
export const CMD_READ_BATTERY = 0x06;
export const CMD_READ_FULL_CONFIG = 0x67;

// Verified write commands
export const CMD_WRITE_SLEEP = 0x0a;
export const CMD_WRITE_DPI = 0x40;
export const CMD_WRITE_POLLING_RATE = 0x41;
export const CMD_WRITE_SENSOR_FLAGS = 0x42;
export const CMD_WRITE_DEBOUNCE = 0x43;
export const CMD_WRITE_BUTTON = 0x52;
export const CMD_SELECT_PROFILE = 0x58;

export const MOUSE_BUTTON_NAMES = ['左键', '右键', '滚轮中键', '侧键 · 后退', '侧键 · 前进', '底部 DPI 键'] as const;

export const MOUSE_BUTTON_PRESETS: ReadonlyArray<{
  actionKind: MouseButtonActionKind;
  label: string;
  rawType: number;
  rawValue: number;
}> = [
  { actionKind: 'default', label: '恢复出厂默认', rawType: 0x00, rawValue: 0x000000 },
  { actionKind: 'left-click', label: '鼠标左键', rawType: 0x01, rawValue: 0x000001 },
  { actionKind: 'right-click', label: '鼠标右键', rawType: 0x01, rawValue: 0x000002 },
  { actionKind: 'middle-click', label: '鼠标中键', rawType: 0x01, rawValue: 0x000004 },
  { actionKind: 'back', label: '浏览器后退', rawType: 0x01, rawValue: 0x000008 },
  { actionKind: 'forward', label: '浏览器前进', rawType: 0x01, rawValue: 0x000010 },
  { actionKind: 'dpi-cycle', label: 'DPI 循环切换', rawType: 0x02, rawValue: 0x000001 },
  { actionKind: 'key-combo', label: '复制 (⌘C)', rawType: 0x05, rawValue: 0x000806 },
  { actionKind: 'key-combo', label: '粘贴 (⌘V)', rawType: 0x05, rawValue: 0x000819 },
  { actionKind: 'key-combo', label: '左切桌面 (⌃←)', rawType: 0x05, rawValue: 0x000150 },
  { actionKind: 'key-combo', label: '右切桌面 (⌃→)', rawType: 0x05, rawValue: 0x00014f },
  { actionKind: 'disabled', label: '禁用此按键', rawType: 0x07, rawValue: 0x000000 },
];

export function decodeMouseButtons(configBytes: Uint8Array): MouseButtonMapping[] {
  const buttons: MouseButtonMapping[] = [];
  for (let i = 0; i < 6; i++) {
    const off = 21 + i * 4;
    const head = configBytes[off] ?? (i << 4);
    const rawType = head & 0x0f;
    const rawValue =
      (configBytes[off + 1] ?? 0) |
      ((configBytes[off + 2] ?? 0) << 8) |
      ((configBytes[off + 3] ?? 0) << 16);

    const matched =
      MOUSE_BUTTON_PRESETS.find((p) => p.rawType === rawType && p.rawValue === rawValue) ??
      MOUSE_BUTTON_PRESET_GROUPS.find((p) => p.rawType === rawType && p.rawValue === rawValue);
    const defaultLabel = MOUSE_BUTTON_NAMES[i] ?? `按键 ${i + 1}`;
    let fallbackLabel = `自定义 (T${rawType}:0x${rawValue.toString(16).toUpperCase()})`;
    if (rawType === 0x05 && rawValue !== 0) {
      fallbackLabel = `快捷键 (${decodeMouseKeyComboRawValue(rawValue).label})`;
    }
    buttons.push({
      index: i,
      name: defaultLabel,
      actionKind: rawType === 0 && rawValue === 0 ? 'default' : matched?.actionKind ?? 'key-combo',
      rawType,
      rawValue,
      label:
        rawType === 0 && rawValue === 0
          ? `${defaultLabel}（默认）`
          : matched?.label ?? fallbackLabel,
    });
  }
  return buttons;
}

const DEFAULT_STAGE_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];

const DEFAULT_PACING_MS = 25;
const MAX_READ_RETRIES = 6;

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isAllZeroPayload(bytes: Uint8Array): boolean {
  for (let i = 1; i < bytes.length; i++) {
    if (bytes[i] !== 0) return false;
  }
  return true;
}

export class Realtek0x3837MouseProtocol implements MouseProtocolAdapter {
  public readonly protocolId = 'realtek-0x3837-mouse';
  public readonly profile: DeviceProfileDefinition;
  private readonly caps: MouseCapabilities;
  private lastTransactionAt = 0;

  constructor(profile: DeviceProfileDefinition) {
    if (profile.capabilities.kind !== 'mouse') {
      throw new Error(`Profile ${profile.id} is not a mouse profile.`);
    }
    this.profile = profile;
    this.caps = profile.capabilities;
  }

  private assertWritable(commandName: string, opts?: ProtocolSessionOptions): void {
    if (opts?.readOnly) {
      throw new ProtocolWriteBlockedError(commandName);
    }
  }

  private async pace(opts?: ProtocolSessionOptions): Promise<void> {
    const floorMs = opts?.pacingDelayMs ?? DEFAULT_PACING_MS;
    if (floorMs <= 0) return;
    const elapsed = Date.now() - this.lastTransactionAt;
    if (elapsed < floorMs) {
      await sleepMs(floorMs - elapsed);
    }
    this.lastTransactionAt = Date.now();
  }

  private async transact(
    handle: HidDeviceHandle,
    reportId: number,
    payloadLength: number,
    command: number,
    args: number[],
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<Uint8Array> {
    await this.pace(opts);
    const tx = encodeInvertedPayload(command, args, payloadLength);

    opts?.onLog?.({
      timestamp: Date.now(),
      direction: 'tx-feature',
      reportId,
      rawHex: formatBytes(tx),
      summary: `${summary} (cmd=0x${command.toString(16).toUpperCase().padStart(2, '0')})`,
    });

    if (handle.transactFeatureReport) {
      const rxRaw = await handle.transactFeatureReport(
        reportId,
        tx,
        payloadLength,
        MAX_READ_RETRIES,
      );
      const rxDecoded = decodeInvertedPayload(rxRaw);
      if (rxDecoded[0] === command) {
        opts?.onLog?.({
          timestamp: Date.now(),
          direction: 'rx-feature',
          reportId,
          rawHex: formatBytes(rxRaw),
          summary: `${summary} ok (decoded: ${formatBytes(rxDecoded.subarray(0, 12))})`,
        });
        return rxDecoded;
      }
      throw new Error(
        `HID response echo mismatch for cmd 0x${command.toString(16).toUpperCase().padStart(2, '0')} after ${MAX_READ_RETRIES} retries.`,
      );
    }

    await handle.sendFeatureReport(reportId, tx);

    const retryDelayMs = opts?.pacingDelayMs === 0 ? 0 : 20;
    for (let attempt = 0; attempt < MAX_READ_RETRIES; attempt++) {
      await sleepMs(retryDelayMs);
      const rxRaw = await handle.receiveFeatureReport(reportId, payloadLength);
      const rxDecoded = decodeInvertedPayload(rxRaw);

      if (rxDecoded[0] === command) {
        opts?.onLog?.({
          timestamp: Date.now(),
          direction: 'rx-feature',
          reportId,
          rawHex: formatBytes(rxRaw),
          summary: `${summary} ok (decoded: ${formatBytes(rxDecoded.subarray(0, 12))})`,
        });
        return rxDecoded;
      }
    }

    throw new Error(
      `HID response echo mismatch for cmd 0x${command.toString(16).toUpperCase().padStart(2, '0')} after ${MAX_READ_RETRIES} retries.`,
    );
  }

  async readFirmwareVersion(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<string> {
    const d = await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_READ_VERSION,
      [],
      'Read Firmware Version',
      opts,
    );
    const len = Math.min(d[1] ?? 0, Math.max(0, d.length - 2));
    if (len === 0) return 'unknown';
    return new TextDecoder().decode(d.subarray(2, 2 + len));
  }

  private parseBatteryFrame(d: Uint8Array, handle: HidDeviceHandle): { battery: BatteryStatus; innerPid: number } {
    const innerPid = decodeU16LE(d, 3);
    const flags = d[9] ?? 0;
    const connectMode = flags & 0x07; // 0=wired, 1=2.4G, 2=BT
    const connectStatus = (flags >> 3) & 0x01; // 1=online, 0=sleeping/disconnected
    const percent = Math.max(0, Math.min(100, d[10] ?? 0));
    const charging = (d[11] ?? 0) === 1;

    let linkState: WirelessLinkState = 'unknown';
    if (connectMode === 0) {
      linkState = 'wired';
    } else if (connectMode === 1) {
      linkState = connectStatus === 1 ? 'online' : 'sleeping';
    } else if (connectMode === 2) {
      linkState = 'bluetooth';
    }

    return {
      innerPid,
      battery: {
        percent,
        charging,
        linkState,
        source: handle.info.transportType === 'bluetooth' ? 'bluetooth-standard' : 'hid',
        updatedAt: Date.now(),
      },
    };
  }

  async readBattery(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<BatteryStatus> {
    const d = await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_READ_BATTERY,
      [],
      'Read Battery & Link',
      opts,
    );
    return this.parseBatteryFrame(d, handle).battery;
  }

  async readConfig(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<MouseConfigState> {
    // HID Feature Reports share a single command/response slot: always transact sequentially!
    const firmwareVersion = await this.readFirmwareVersion(handle, opts);
    const batteryFrame = await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_READ_BATTERY,
      [],
      'Read Battery & Link',
      opts,
    );
    const { battery, innerPid } = this.parseBatteryFrame(batteryFrame, handle);

    let d = await this.transact(
      handle,
      REPORT_ID_LONG,
      LONG_PAYLOAD_LENGTH,
      CMD_READ_FULL_CONFIG,
      [],
      'Read Full Config (0x67)',
      opts,
    );

    // Hardware quirk: if 0x12 0x67 returns all zeroes (wedged long-report channel), unwedge via 0x11 0x58
    if (isAllZeroPayload(d) && !opts?.readOnly) {
      await this.transact(
        handle,
        REPORT_ID_SHORT,
        SHORT_PAYLOAD_LENGTH,
        CMD_SELECT_PROFILE,
        [0x00],
        'Unwedge Config Channel (Select Profile 0)',
        opts,
      );
      d = await this.transact(
        handle,
        REPORT_ID_LONG,
        LONG_PAYLOAD_LENGTH,
        CMD_READ_FULL_CONFIG,
        [],
        'Retry Full Config (0x67)',
        opts,
      );
    }

    const profileIndex = d[1] ?? 0;
    const wiredByte = d[2] ?? 0x20;
    const wirelessByte = d[3] ?? 0x20;
    const rawReservedByte = d[4] ?? 0x00;

    const wiredRateIdx = (wiredByte >> 4) & 0x0f;
    const wiredDpiStage = wiredByte & 0x0f;
    const wirelessRateIdx = (wirelessByte >> 4) & 0x0f;
    const wirelessDpiStage = wirelessByte & 0x0f;

    const dpiStageCount = Math.max(1, Math.min(this.caps.maxDpiStages, d[17] || 6));
    const dpiStages: DpiStage[] = [];
    for (let i = 0; i < this.caps.maxDpiStages; i++) {
      const dpiX = decodeU16LE(d, 5 + i * 2) || 800;
      const dpiYRaw = decodeU16LE(d, 52 + i * 2);
      const dpiY = dpiYRaw > 0 ? dpiYRaw : dpiX;
      dpiStages.push({
        index: i,
        dpiX,
        dpiY,
        colorHex: DEFAULT_STAGE_COLORS[i % DEFAULT_STAGE_COLORS.length],
      });
    }

    const rawSensorByte = d[18] ?? 0;
    const sensorFlags = decodeSensorFlags(rawSensorByte);
    const debounceMs = Math.min(this.caps.debounceMaxMs, d[19] ?? 4);
    const sleepMinutes = d[20] ?? 3;

    const wiredPollingRateHz = indexToPollingRate(wiredRateIdx);
    const wirelessPollingRateHz = indexToPollingRate(wirelessRateIdx);
    const isWired = battery.linkState === 'wired';

    return {
      profileIndex,
      activeDpiStage: isWired ? wiredDpiStage : wirelessDpiStage,
      wiredDpiStage,
      wirelessDpiStage,
      dpiStageCount,
      dpiStages,
      wiredPollingRateHz,
      wirelessPollingRateHz,
      pollingRateHz: isWired ? wiredPollingRateHz : wirelessPollingRateHz,
      lodMm: 1,
      debounceMs,
      motionSync: sensorFlags.motionSync,
      rippleControl: sensorFlags.rippleControl,
      angleSnapping: sensorFlags.angleSnapping,
      sleepMinutes,
      buttons: decodeMouseButtons(d),
      rawReservedByte,
      rawSensorByte,
      battery,
      firmwareVersion,
      innerPid,
    };
  }

  async setPollingRate(
    handle: HidDeviceHandle,
    wiredHz: number,
    wirelessHz: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setPollingRate', opts);
    const wiredIdx = pollingRateToIndex(wiredHz);
    const wirelessIdx = pollingRateToIndex(wirelessHz);
    if (wiredIdx === undefined) {
      throw new ProtocolRangeError('wiredPollingRateHz', wiredHz, this.caps.pollingRatesHz.join(', '));
    }
    if (wirelessIdx === undefined) {
      throw new ProtocolRangeError('wirelessPollingRateHz', wirelessHz, this.caps.pollingRatesHz.join(', '));
    }
    await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_WRITE_POLLING_RATE,
      [wiredIdx, wirelessIdx],
      `Set Polling Rate (wired=${wiredHz}Hz, 2.4G=${wirelessHz}Hz)`,
      opts,
    );
  }

  async setDpiConfig(
    handle: HidDeviceHandle,
    config: Pick<
      MouseConfigState,
      'wiredDpiStage' | 'wirelessDpiStage' | 'dpiStageCount' | 'dpiStages' | 'rawReservedByte'
    >,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setDpiConfig', opts);
    if (
      !Number.isInteger(config.dpiStageCount) ||
      config.dpiStageCount < 1 ||
      config.dpiStageCount > this.caps.maxDpiStages
    ) {
      throw new ProtocolRangeError('dpiStageCount', config.dpiStageCount, `1..${this.caps.maxDpiStages}`);
    }
    for (const [label, stage] of [
      ['wiredDpiStage', config.wiredDpiStage],
      ['wirelessDpiStage', config.wirelessDpiStage],
    ] as const) {
      if (!Number.isInteger(stage) || stage < 0 || stage >= config.dpiStageCount) {
        throw new ProtocolRangeError(label, stage, `0..${config.dpiStageCount - 1}`);
      }
    }
    if (config.dpiStages.length !== this.caps.maxDpiStages) {
      throw new ProtocolRangeError('dpiStages.length', config.dpiStages.length, `${this.caps.maxDpiStages}`);
    }

    let hasIndependentY = false;
    const xBytes: number[] = [];
    const yBytes: number[] = [];
    for (const stage of config.dpiStages) {
      for (const [axis, val] of [
        ['dpiX', stage.dpiX],
        ['dpiY', stage.dpiY],
      ] as const) {
        if (val < this.caps.dpiMin || val > this.caps.dpiMax || val % this.caps.dpiStep !== 0) {
          throw new ProtocolRangeError(
            `${axis}[${stage.index}]`,
            val,
            `${this.caps.dpiMin}..${this.caps.dpiMax} step ${this.caps.dpiStep}`,
          );
        }
      }
      if (stage.dpiX !== stage.dpiY) hasIndependentY = true;
      const [xLo, xHi] = encodeU16LE(stage.dpiX);
      const [yLo, yHi] = encodeU16LE(stage.dpiY);
      xBytes.push(xLo, xHi);
      yBytes.push(yLo, yHi);
    }

    const baseArgs = [
      config.wiredDpiStage & 0xff,
      config.wirelessDpiStage & 0xff,
      (config.rawReservedByte ?? 0x00) & 0xff,
      ...xBytes,
      config.dpiStageCount & 0xff,
    ];

    if (hasIndependentY) {
      await this.transact(
        handle,
        REPORT_ID_LONG,
        LONG_PAYLOAD_LENGTH,
        CMD_WRITE_DPI,
        [...baseArgs, 0x01, ...yBytes],
        `Set Per-Axis DPI Config (stage=${config.wirelessDpiStage + 1}/${config.dpiStageCount})`,
        opts,
      );
    } else {
      await this.transact(
        handle,
        REPORT_ID_SHORT,
        SHORT_PAYLOAD_LENGTH,
        CMD_WRITE_DPI,
        baseArgs,
        `Set DPI Config (stage=${config.wirelessDpiStage + 1}/${config.dpiStageCount})`,
        opts,
      );
    }
  }

  async setSensorFlags(
    handle: HidDeviceHandle,
    flags: MouseSensorFlagsUpdate,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setSensorFlags', opts);
    const lodIdx = lodMmToIndex(flags.lodMm);
    if (lodIdx === undefined) {
      throw new ProtocolRangeError('lodMm', flags.lodMm, this.caps.lodOptionsMm.join(', '));
    }
    await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_WRITE_SENSOR_FLAGS,
      [
        lodIdx,
        flags.rippleControl ? 1 : 0,
        flags.angleSnapping ? 1 : 0,
        flags.motionSync ? 1 : 0,
        0,
        0,
        0,
        0,
        0,
      ],
      `Set Sensor Flags (LOD=${flags.lodMm}mm, MS=${flags.motionSync ? 'on' : 'off'})`,
      opts,
    );
  }

  async setDebounce(handle: HidDeviceHandle, ms: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setDebounce', opts);
    if (!Number.isInteger(ms) || ms < this.caps.debounceMinMs || ms > this.caps.debounceMaxMs) {
      throw new ProtocolRangeError('debounceMs', ms, `${this.caps.debounceMinMs}..${this.caps.debounceMaxMs}`);
    }
    await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_WRITE_DEBOUNCE,
      [ms],
      `Set Debounce ${ms}ms`,
      opts,
    );
  }

  async setSleepMinutes(handle: HidDeviceHandle, minutes: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setSleepMinutes', opts);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 60) {
      throw new ProtocolRangeError('sleepMinutes', minutes, '0..60');
    }
    const enabled = minutes > 0 ? 1 : 0;
    await this.transact(
      handle,
      REPORT_ID_SHORT,
      SHORT_PAYLOAD_LENGTH,
      CMD_WRITE_SLEEP,
      [enabled, minutes],
      minutes > 0 ? `Set Sleep Timer ${minutes} min` : 'Disable Sleep Timer',
      opts,
    );
  }

  async setButtonMapping(
    handle: HidDeviceHandle,
    buttonIndex: number,
    mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
    allButtons: MouseButtonMapping[],
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setButtonMapping', opts);
    if (!Number.isInteger(buttonIndex) || buttonIndex < 0 || buttonIndex >= 6) {
      throw new ProtocolRangeError('buttonIndex', buttonIndex, '0..5');
    }
    // Safety guard: never allow removing the last Left Click binding!
    if (buttonIndex === 0 && mapping.actionKind !== 'default' && mapping.actionKind !== 'left-click') {
      const hasOtherLeftClick = allButtons.some(
        (b) => b.index !== 0 && b.actionKind === 'left-click',
      );
      if (!hasOtherLeftClick) {
        throw new ProtocolRangeError(
          'button[0]',
          mapping.actionKind,
          'left-click or default (at least one button must remain Left Click)',
        );
      }
    }

    const v0 = mapping.rawValue & 0xff;
    const v1 = (mapping.rawValue >> 8) & 0xff;
    const v2 = (mapping.rawValue >> 16) & 0xff;
    await this.transact(
      handle,
      REPORT_ID_LONG,
      LONG_PAYLOAD_LENGTH,
      CMD_WRITE_BUTTON,
      [buttonIndex & 0xff, 0x00, mapping.rawType & 0xff, v0, v1, v2],
      `Remap Mouse Button ${buttonIndex + 1} -> ${mapping.label}`,
      opts,
    );
  }

  async resetDefaultButtons(
    handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseButtonMapping[]> {
    this.assertWritable('resetDefaultButtons', opts);
    const defaults: MouseButtonMapping[] = [];
    for (let i = 0; i < 6; i++) {
      await this.transact(
        handle,
        REPORT_ID_LONG,
        LONG_PAYLOAD_LENGTH,
        CMD_WRITE_BUTTON,
        [i, 0x00, 0x00, 0x00, 0x00, 0x00],
        `Reset Mouse Button ${i + 1} to Default`,
        opts,
      );
      defaults.push({
        index: i,
        name: MOUSE_BUTTON_NAMES[i],
        actionKind: 'default',
        rawType: 0,
        rawValue: 0,
        label: `${MOUSE_BUTTON_NAMES[i]}（默认）`,
      });
    }
    return defaults;
  }

  exportBackup(config: MouseConfigState): MouseConfigBackupV1 {
    return {
      schemaVersion: 1,
      deviceId: this.profile.id,
      deviceName: this.profile.displayName,
      exportedAt: new Date().toISOString(),
      config: {
        activeDpiStage: config.activeDpiStage,
        dpiStageCount: config.dpiStageCount,
        dpiStages: config.dpiStages.map((s) => ({ dpiX: s.dpiX, dpiY: s.dpiY })),
        wiredPollingRateHz: config.wiredPollingRateHz,
        wirelessPollingRateHz: config.wirelessPollingRateHz,
        lodMm: config.lodMm,
        debounceMs: config.debounceMs,
        motionSync: config.motionSync,
        rippleControl: config.rippleControl,
        angleSnapping: config.angleSnapping,
        sleepMinutes: config.sleepMinutes,
      },
    };
  }

  async applyBackup(
    handle: HidDeviceHandle,
    backup: MouseConfigBackupV1,
    currentConfig: MouseConfigState,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseConfigState> {
    this.assertWritable('applyBackup', opts);
    if (backup.schemaVersion !== 1) {
      throw new ProtocolRangeError('schemaVersion', String(backup.schemaVersion), '1');
    }
    const c = backup.config;
    const stages: DpiStage[] = c.dpiStages.map((s, idx) => ({
      index: idx,
      dpiX: s.dpiX,
      dpiY: s.dpiY,
      colorHex: DEFAULT_STAGE_COLORS[idx % DEFAULT_STAGE_COLORS.length],
    }));

    // Validate & apply sequentially with built-in >= 25ms pacing
    await this.setDpiConfig(
      handle,
      {
        wiredDpiStage: c.activeDpiStage,
        wirelessDpiStage: c.activeDpiStage,
        dpiStageCount: c.dpiStageCount,
        dpiStages: stages,
        rawReservedByte: currentConfig.rawReservedByte,
      },
      opts,
    );
    await this.setPollingRate(handle, c.wiredPollingRateHz, c.wirelessPollingRateHz, opts);
    await this.setSensorFlags(
      handle,
      {
        lodMm: c.lodMm,
        rippleControl: c.rippleControl,
        angleSnapping: c.angleSnapping,
        motionSync: c.motionSync,
      },
      opts,
    );
    await this.setDebounce(handle, c.debounceMs, opts);
    await this.setSleepMinutes(handle, c.sleepMinutes, opts);

    return {
      ...currentConfig,
      activeDpiStage: c.activeDpiStage,
      wiredDpiStage: c.activeDpiStage,
      wirelessDpiStage: c.activeDpiStage,
      dpiStageCount: c.dpiStageCount,
      dpiStages: stages,
      wiredPollingRateHz: c.wiredPollingRateHz,
      wirelessPollingRateHz: c.wirelessPollingRateHz,
      pollingRateHz:
        currentConfig.battery?.linkState === 'wired' ? c.wiredPollingRateHz : c.wirelessPollingRateHz,
      lodMm: c.lodMm,
      debounceMs: c.debounceMs,
      motionSync: c.motionSync,
      rippleControl: c.rippleControl,
      angleSnapping: c.angleSnapping,
      sleepMinutes: c.sleepMinutes,
    };
  }
}
