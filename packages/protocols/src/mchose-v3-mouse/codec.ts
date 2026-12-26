import type { MouseButtonActionKind, MouseButtonMapping } from '@pulsehid/hid-core';
import { formatMouseKeyComboLabel } from '../mouse-key-combo.js';
import { MCHOSE_V3_POWER_MODES } from './devices.js';

/**
 * Clean-room codec for MCHOSE V3 generation mice (A7 V3 / A7 V3 Pro / A7 V3 Ultra+ / A5 V3 / K7 V2 / K5 / R7 / V7 / G3 V3).
 *
 * Empirically verified against MCHOSE A7 V3 Pro (VID 0x3837, PID 0x1018, fw V17) on macOS IOKit:
 * - Transport: UsagePage 0xFF01 / Usage 0x0001 (composite with 0xFF0B), Report ID 0x4D (63-byte body, 64B wire)
 * - Output Report 0x4D -> Input Report 0x4D
 * - Framing: [ver=0x01, flags=0x01, len, cmdLo, cmdHi, biz=0, seq=0, ...data, xor(body[1..6+len])]
 * - SAFETY: Factory reset (0x0105) and firmware update commands are permanently omitted.
 */

export const MCHOSE_V3_REPORT_ID = 0x4d;
export const MCHOSE_V3_BODY_LENGTH = 63;

export const CMD_V3_READ_BUTTONS = 0x0001;
export const CMD_V3_READ_SETTINGS = 0x0002;
export const CMD_V3_READ_DPI = 0x0003;
export const CMD_V3_READ_LIFTOFF = 0x0009;
export const CMD_V3_READ_DEVICE_INFO = 0x0900;
export const CMD_V3_READ_VERSION = 0x0901;

export const CMD_V3_WRITE_BUTTONS = 0x0101;
export const CMD_V3_WRITE_SETTINGS = 0x0102;
export const CMD_V3_WRITE_DPI = 0x0103;
export const CMD_V3_WRITE_LIFTOFF = 0x0109;

const PROTOCOL_VERSION = 0x01;
const FLAG_CHECKSUM = 0x01;
const DATA_OFFSET = 7;

export const V3_SENSOR_MODE_MASK = 0x03;
export const V3_SENSOR_RIPPLE_BIT = 0x04;
export const V3_SENSOR_ANGLE_SNAP_BIT = 0x08;
export const V3_SENSOR_MOTION_SYNC_BIT = 0x10;
export const V3_SENSOR_LOD_MASK = 0x60;
export const V3_SENSOR_LOD_SHIFT = 5;
export const V3_SENSOR_GLASS_BIT = 0x80;

export const V3_DPI_STAGES = 6;
export const V3_DPI_MIN = 200;
export const V3_DPI_STEP = 50;

/**
 * UI button order matches PulseHID MouseVisualizerSvg:
 *   0=Left, 1=Right, 2=Middle, 3=Back, 4=Forward, 5=DPI
 * V3 wire order is:
 *   0=Left, 1=Right, 2=Middle, 3=Forward, 4=Back, 5=DPI
 */
export const V3_UI_TO_WIRE_BUTTON_SLOT: readonly number[] = [0, 1, 2, 4, 3, 5];
export const V3_WIRE_TO_UI_BUTTON_SLOT: readonly number[] = [0, 1, 2, 4, 3, 5];

export const V3_UI_BUTTON_NAMES = [
  '左键',
  '右键',
  '滚轮中键',
  '侧键 · 后退',
  '侧键 · 前进',
  '底部 DPI 键',
] as const;

export interface V3RawButtonAssignment {
  type: number;
  /** Canonical byte order matching M HUB action table (already un-reversed for LE types). */
  value: number[];
}

export interface V3ButtonPreset {
  actionKind: MouseButtonActionKind;
  label: string;
  v3Type: number;
  v3Value: readonly number[];
  /** Packed into MouseButtonMapping.rawType/rawValue so UI preset pills match seamlessly. */
  rawType: number;
  rawValue: number;
}

function packV3Value(bytes: readonly number[]): number {
  let out = 0;
  for (let i = 0; i < Math.min(bytes.length, 3); i++) {
    out = (out << 8) | (bytes[i]! & 0xff);
  }
  return out;
}

const V3_WIRE_DEFAULT_VALUES: readonly (readonly number[])[] = [
  [0x00, 0x01], // wire 0: Left
  [0x00, 0x02], // wire 1: Right
  [0x00, 0x04], // wire 2: Middle
  [0x00, 0x10], // wire 3: Forward
  [0x00, 0x08], // wire 4: Back
  [0x00, 0x00, 0x00], // wire 5: DPI switch (type 0x01)
];

const V3_WIRE_DEFAULT_TYPES: readonly number[] = [0x00, 0x00, 0x00, 0x00, 0x00, 0x01];

export const V3_MOUSE_BUTTON_PRESETS: readonly V3ButtonPreset[] = [
  { actionKind: 'default', label: '恢复出厂默认', v3Type: 0x00, v3Value: [], rawType: 0x00, rawValue: 0x000000 },
  { actionKind: 'left-click', label: '鼠标左键', v3Type: 0x00, v3Value: [0x00, 0x01], rawType: 0x01, rawValue: 0x000001 },
  { actionKind: 'right-click', label: '鼠标右键', v3Type: 0x00, v3Value: [0x00, 0x02], rawType: 0x01, rawValue: 0x000002 },
  { actionKind: 'middle-click', label: '鼠标中键', v3Type: 0x00, v3Value: [0x00, 0x04], rawType: 0x01, rawValue: 0x000004 },
  { actionKind: 'back', label: '浏览器后退', v3Type: 0x00, v3Value: [0x00, 0x08], rawType: 0x01, rawValue: 0x000008 },
  { actionKind: 'forward', label: '浏览器前进', v3Type: 0x00, v3Value: [0x00, 0x10], rawType: 0x01, rawValue: 0x000010 },
  { actionKind: 'dpi-cycle', label: 'DPI 循环切换', v3Type: 0x01, v3Value: [0x00, 0x00, 0x00], rawType: 0x02, rawValue: 0x000001 },
  { actionKind: 'key-combo', label: '复制 (⌘C)', v3Type: 0x13, v3Value: [0x08, 0x06], rawType: 0x05, rawValue: 0x000806 },
  { actionKind: 'key-combo', label: '粘贴 (⌘V)', v3Type: 0x13, v3Value: [0x08, 0x19], rawType: 0x05, rawValue: 0x000819 },
  { actionKind: 'key-combo', label: '关闭标签 (⌘W)', v3Type: 0x13, v3Value: [0x08, 0x1a], rawType: 0x05, rawValue: 0x00081a },
  { actionKind: 'key-combo', label: '区域截图 (⌘⇧4)', v3Type: 0x13, v3Value: [0x0a, 0x21], rawType: 0x05, rawValue: 0x000a21 },
  { actionKind: 'key-combo', label: '调度中心 (⌃↑)', v3Type: 0x13, v3Value: [0x01, 0x52], rawType: 0x05, rawValue: 0x000152 },
  { actionKind: 'key-combo', label: '应用窗口 (⌃↓)', v3Type: 0x13, v3Value: [0x01, 0x51], rawType: 0x05, rawValue: 0x000151 },
  { actionKind: 'key-combo', label: '左切桌面 (⌃←)', v3Type: 0x13, v3Value: [0x01, 0x50], rawType: 0x05, rawValue: 0x000150 },
  { actionKind: 'key-combo', label: '右切桌面 (⌃→)', v3Type: 0x13, v3Value: [0x01, 0x4f], rawType: 0x05, rawValue: 0x00014f },
  { actionKind: 'disabled', label: '禁用此按键', v3Type: 0xfe, v3Value: [0x00, 0x00], rawType: 0x07, rawValue: 0x000000 },
];

const V3_BUTTON_VALUE_WIDTH: Readonly<Record<number, number>> = {
  0x01: 3,
  0x22: 3,
  0x23: 7,
  0x24: 7,
};

const V3_BUTTON_BIG_ENDIAN_TYPES = new Set([0x13, 0x16]);

export function computeV3Xor(body: ArrayLike<number>, from: number, to: number): number {
  let acc = 0;
  for (let i = from; i <= to; i++) {
    acc ^= (body[i] ?? 0) & 0xff;
  }
  return acc & 0xff;
}

export function encodeV3Body(command: number, data: readonly number[] = []): Uint8Array {
  if (DATA_OFFSET + data.length + 1 > MCHOSE_V3_BODY_LENGTH) {
    throw new RangeError(`MCHOSE V3 payload too large: ${data.length} bytes`);
  }
  const body = new Uint8Array(MCHOSE_V3_BODY_LENGTH);
  body[0] = PROTOCOL_VERSION;
  body[1] = FLAG_CHECKSUM;
  body[2] = data.length & 0xff;
  body[3] = command & 0xff;
  body[4] = (command >> 8) & 0xff;
  body[5] = 0x00;
  body[6] = 0x00;
  for (let i = 0; i < data.length; i++) {
    body[DATA_OFFSET + i] = data[i]! & 0xff;
  }
  body[DATA_OFFSET + data.length] = computeV3Xor(body, 1, 6 + data.length);
  return body;
}

export type V3ReplyFrame =
  | { kind: 'payload'; command: number; payload: Uint8Array }
  | { kind: 'busy'; command: number }
  | { kind: 'rejected' }
  | null;

export function decodeV3Reply(rawBody: Uint8Array, expectedCommand: number): V3ReplyFrame {
  const body =
    rawBody.length === MCHOSE_V3_BODY_LENGTH + 1 && rawBody[0] === MCHOSE_V3_REPORT_ID
      ? rawBody.subarray(1)
      : rawBody;
  if (body.length < 8) return null;

  const command = (body[3]! | (body[4]! << 8)) & 0xffff;
  const flags = body[1]!;
  const len = body[2]!;

  if (command === 0x0000 && flags === 0x00 && len === 0x00) {
    return { kind: 'rejected' };
  }
  if (command !== expectedCommand || DATA_OFFSET + len > body.length) {
    return null;
  }
  if (flags === FLAG_CHECKSUM) {
    if (DATA_OFFSET + len >= body.length) return null;
    const expected = computeV3Xor(body, 1, 6 + len);
    if (body[DATA_OFFSET + len] !== expected) {
      return null;
    }
  }
  const payload = body.slice(DATA_OFFSET, DATA_OFFSET + len);
  if (payload.length === 1 && payload[0] === 0xff) {
    return { kind: 'busy', command };
  }
  return { kind: 'payload', command, payload };
}

export interface V3DeviceInfo {
  vendorId: number;
  innerProductId: number;
  profileCount: number;
  connectStatus: number;
  chargeStatus: number;
  batteryPercent: number;
  gameMode: number;
}

export function decodeV3DeviceInfo(data: Uint8Array): V3DeviceInfo | null {
  if (data.length < 14) return null;
  return {
    vendorId: data[0]! | (data[1]! << 8),
    innerProductId: data[2]! | (data[3]! << 8),
    profileCount: Math.max(1, Math.min(4, data[4]! || 4)),
    connectStatus: data[10]!,
    chargeStatus: data[11]!,
    batteryPercent: Math.max(0, Math.min(100, data[12]!)),
    gameMode: data[13]!,
  };
}

/** Firmware skips hidden slot 1 in its rate index table. */
export function v3DeviceRateIdxToOption(deviceIdx: number): number {
  return deviceIdx > 1 ? deviceIdx - 1 : deviceIdx;
}

export function v3OptionToDeviceRateIdx(optionIdx: number): number {
  return optionIdx > 0 ? optionIdx + 1 : optionIdx;
}

export interface V3SettingsBlock {
  profileIndex: number;
  dpiIndex: number;
  wiredRateOption: number;
  wirelessRateOption: number;
  sleepMinutes: number;
  sleepMode: number;
  sensor: number;
  angleTuning: number;
  leftDebounceMs: number;
  rightDebounceMs: number;
  /** Preserved unknown trailing bytes (10 bytes on A7 V3 Pro). */
  extra: number[];
}

export function decodeV3Settings(data: Uint8Array): V3SettingsBlock | null {
  if (data.length < 9) return null;
  const wired = data[1]!;
  const wireless = data[2]!;
  const rawAngle = data[6]!;
  const angleTuning = rawAngle >= 128 ? rawAngle - 256 : rawAngle;
  return {
    profileIndex: data[0]!,
    dpiIndex: wired & 0x0f,
    wiredRateOption: v3DeviceRateIdxToOption((wired >> 4) & 0x0f),
    wirelessRateOption: v3DeviceRateIdxToOption((wireless >> 4) & 0x0f),
    sleepMinutes: data[3]!,
    sleepMode: data[4]! & 0x01,
    sensor: data[5]!,
    angleTuning,
    leftDebounceMs: data[7]!,
    rightDebounceMs: data[8]!,
    extra: Array.from(data.slice(9)),
  };
}

export function encodeV3Settings(s: V3SettingsBlock): number[] {
  const wired =
    ((v3OptionToDeviceRateIdx(s.wiredRateOption) & 0x0f) << 4) | (s.dpiIndex & 0x0f);
  const wireless =
    ((v3OptionToDeviceRateIdx(s.wirelessRateOption) & 0x0f) << 4) | (s.dpiIndex & 0x0f);
  const extra = s.extra.length > 0 ? s.extra.map((b) => b & 0xff) : new Array<number>(10).fill(0);
  return [
    s.profileIndex & 0xff,
    wired & 0xff,
    wireless & 0xff,
    s.sleepMinutes & 0xff,
    s.sleepMode & 0xff,
    s.sensor & 0xff,
    s.angleTuning & 0xff,
    s.leftDebounceMs & 0xff,
    s.rightDebounceMs & 0xff,
    ...extra,
  ];
}

export interface V3SensorFields {
  modeIndex: number;
  powerMode: string;
  rippleControl: boolean;
  angleSnapping: boolean;
  motionSync: boolean;
  liftOffIndex: number;
  glassMode: boolean;
}

export function decodeV3Sensor(sensor: number): V3SensorFields {
  const modeIndex = sensor & V3_SENSOR_MODE_MASK;
  return {
    modeIndex,
    powerMode: MCHOSE_V3_POWER_MODES[modeIndex] ?? MCHOSE_V3_POWER_MODES[0],
    rippleControl: (sensor & V3_SENSOR_RIPPLE_BIT) !== 0,
    angleSnapping: (sensor & V3_SENSOR_ANGLE_SNAP_BIT) !== 0,
    motionSync: (sensor & V3_SENSOR_MOTION_SYNC_BIT) !== 0,
    liftOffIndex: (sensor & V3_SENSOR_LOD_MASK) >> V3_SENSOR_LOD_SHIFT,
    glassMode: (sensor & V3_SENSOR_GLASS_BIT) !== 0,
  };
}

export function encodeV3Sensor(
  currentSensor: number,
  patch: Partial<{
    modeIndex: number;
    rippleControl: boolean;
    angleSnapping: boolean;
    motionSync: boolean;
    liftOffIndex: number;
    glassMode: boolean;
  }>,
): number {
  let out = currentSensor & 0xff;
  const setBit = (mask: number, on: boolean) => {
    out = on ? out | mask : out & ~mask & 0xff;
  };
  if (patch.modeIndex !== undefined) {
    out = (out & ~V3_SENSOR_MODE_MASK) | (patch.modeIndex & V3_SENSOR_MODE_MASK);
  }
  if (patch.rippleControl !== undefined) setBit(V3_SENSOR_RIPPLE_BIT, patch.rippleControl);
  if (patch.angleSnapping !== undefined) setBit(V3_SENSOR_ANGLE_SNAP_BIT, patch.angleSnapping);
  if (patch.motionSync !== undefined) setBit(V3_SENSOR_MOTION_SYNC_BIT, patch.motionSync);
  if (patch.liftOffIndex !== undefined) {
    out =
      (out & ~V3_SENSOR_LOD_MASK) |
      ((patch.liftOffIndex << V3_SENSOR_LOD_SHIFT) & V3_SENSOR_LOD_MASK);
  }
  if (patch.glassMode !== undefined) setBit(V3_SENSOR_GLASS_BIT, patch.glassMode);
  return out & 0xff;
}

export interface V3DpiTable {
  profileIndex: number;
  axis: number;
  stageCount: number;
  activeStage: number;
  hasSeparateY: boolean;
  stages: number[];
}

export function decodeV3DpiTable(data: Uint8Array): V3DpiTable | null {
  if (data.length < 5 + V3_DPI_STAGES * 2) return null;
  const stages: number[] = [];
  for (let i = 0; i < V3_DPI_STAGES; i++) {
    stages.push(data[5 + i * 2]! | (data[6 + i * 2]! << 8));
  }
  return {
    profileIndex: data[0]!,
    axis: data[1]!,
    stageCount: Math.max(1, Math.min(V3_DPI_STAGES, data[2]! || V3_DPI_STAGES)),
    activeStage: Math.max(0, Math.min(V3_DPI_STAGES - 1, data[3]!)),
    hasSeparateY: data[4] === 1,
    stages,
  };
}

export function encodeV3DpiTable(table: V3DpiTable): number[] {
  const out: number[] = [
    table.profileIndex & 0xff,
    table.axis & 0xff,
    table.hasSeparateY ? 1 : 0,
    table.stageCount & 0xff,
    table.activeStage & 0xff,
  ];
  for (let i = 0; i < V3_DPI_STAGES; i++) {
    const val = Math.round(table.stages[i] ?? 800);
    out.push(val & 0xff, (val >> 8) & 0xff);
  }
  return out;
}

export function decodeV3RawButtons(data: Uint8Array): V3RawButtonAssignment[] | null {
  const wireButtons: V3RawButtonAssignment[] = [];
  let offset = 0;
  for (let slot = 0; slot < 6; slot++) {
    if (offset >= data.length) return null;
    const type = data[offset]!;
    const width = V3_BUTTON_VALUE_WIDTH[type] ?? 2;
    if (offset + 1 + width > data.length) return null;
    const raw = Array.from(data.slice(offset + 1, offset + 1 + width));
    wireButtons.push({
      type,
      value: V3_BUTTON_BIG_ENDIAN_TYPES.has(type) ? raw : raw.reverse(),
    });
    offset += 1 + width;
  }
  return wireButtons;
}

export function encodeV3RawButtonEntry(btn: V3RawButtonAssignment): number[] {
  const width = V3_BUTTON_VALUE_WIDTH[btn.type] ?? 2;
  if (btn.value.length !== width) {
    throw new RangeError(`V3 button type 0x${btn.type.toString(16)} expects ${width}B value`);
  }
  const wireBytes = V3_BUTTON_BIG_ENDIAN_TYPES.has(btn.type)
    ? [...btn.value]
    : [...btn.value].reverse();
  return [btn.type & 0xff, ...wireBytes.map((b) => b & 0xff)];
}

/**
 * Encodes a 0x0101 button write payload starting at `startSlot`.
 *
 * Empirically verified on physical MCHOSE A7 V3 Pro (0x3837:0x1018, fw V17):
 * - Header is `[profileIndex, startSlot, 19]` followed by a 19-byte buffer containing
 *   serialized entries starting at `startSlot` (firmware writes up to 2 consecutive
 *   slots per frame, so passing `wireButtons.slice(startSlot)` preserves adjacent slots).
 */
export function encodeV3RawButtonsAtSlot(
  profileIndex: number,
  startSlot: number,
  wireButtons: readonly V3RawButtonAssignment[],
): number[] {
  if (wireButtons.length !== 6) {
    throw new RangeError(`Expected 6 V3 wire buttons, got ${wireButtons.length}`);
  }
  const slot = Math.max(0, Math.min(5, startSlot));
  const body: number[] = [];
  for (let i = slot; i < 6; i++) {
    body.push(...encodeV3RawButtonEntry(wireButtons[i]!));
  }
  const fixedLen = 19;
  const buf = new Array<number>(fixedLen).fill(0);
  for (let i = 0; i < Math.min(body.length, fixedLen); i++) {
    buf[i] = body[i]!;
  }
  return [profileIndex & 0xff, slot & 0xff, fixedLen, ...buf];
}

export function encodeV3RawButtons(
  profileIndex: number,
  wireButtons: readonly V3RawButtonAssignment[],
): number[] {
  return encodeV3RawButtonsAtSlot(profileIndex, 0, wireButtons);
}

function sameBytes(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function getV3FactoryWireButton(wireSlot: number): V3RawButtonAssignment {
  return {
    type: V3_WIRE_DEFAULT_TYPES[wireSlot] ?? 0x00,
    value: [...(V3_WIRE_DEFAULT_VALUES[wireSlot] ?? [0x00, 0x00])],
  };
}

export function v3WireButtonsToUiMappings(
  wireButtons: readonly V3RawButtonAssignment[],
): MouseButtonMapping[] {
  return V3_UI_TO_WIRE_BUTTON_SLOT.map((wireSlot, uiIndex) => {
    const raw = wireButtons[wireSlot] ?? getV3FactoryWireButton(wireSlot);
    const factory = getV3FactoryWireButton(wireSlot);
    const name = V3_UI_BUTTON_NAMES[uiIndex] ?? `按键 ${uiIndex + 1}`;

    if (raw.type === factory.type && sameBytes(raw.value, factory.value)) {
      return {
        index: uiIndex,
        name,
        actionKind: 'default',
        rawType: 0x00,
        rawValue: 0x000000,
        label: `${name}（默认）`,
      };
    }

    const preset = V3_MOUSE_BUTTON_PRESETS.find(
      (p) => p.actionKind !== 'default' && p.v3Type === raw.type && sameBytes(p.v3Value, raw.value),
    );
    if (preset) {
      return {
        index: uiIndex,
        name,
        actionKind: preset.actionKind,
        rawType: preset.rawType,
        rawValue: preset.rawValue,
        label: preset.label,
      };
    }

    if (raw.type === 0xff) {
      return {
        index: uiIndex,
        name,
        actionKind: 'disabled',
        rawType: 0x07,
        rawValue: 0x000000,
        label: '未分配',
      };
    }

    if (raw.type === 0x13 && raw.value.length === 2) {
      const modMask = raw.value[0]! & 0xff;
      const hidUsage = raw.value[1]! & 0xff;
      return {
        index: uiIndex,
        name,
        actionKind: 'key-combo',
        rawType: 0x05,
        rawValue: (modMask << 8) | hidUsage,
        label: `快捷键 (${formatMouseKeyComboLabel(modMask, hidUsage)})`,
      };
    }

    const hexVal = raw.value.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return {
      index: uiIndex,
      name,
      actionKind: 'key-combo',
      rawType: raw.type,
      rawValue: packV3Value(raw.value),
      label: `自定义 (0x${raw.type.toString(16).toUpperCase()}:${hexVal})`,
    };
  });
}

export function uiMappingToV3WireButton(
  uiIndex: number,
  mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
): V3RawButtonAssignment {
  const wireSlot = V3_UI_TO_WIRE_BUTTON_SLOT[uiIndex] ?? uiIndex;
  if (mapping.actionKind === 'default') {
    return getV3FactoryWireButton(wireSlot);
  }
  const preset = V3_MOUSE_BUTTON_PRESETS.find(
    (p) =>
      p.actionKind !== 'default' &&
      ((p.rawType === mapping.rawType && p.rawValue === mapping.rawValue) ||
        p.label === mapping.label),
  );
  if (preset) {
    return { type: preset.v3Type, value: [...preset.v3Value] };
  }
  if (mapping.actionKind === 'key-combo' && (mapping.rawType === 0x05 || mapping.rawType === 0x13)) {
    const modMask = (mapping.rawValue >> 8) & 0xff;
    const hidUsage = mapping.rawValue & 0xff;
    if (modMask === 0 && hidUsage === 0) {
      throw new RangeError('V3 快捷键映射不能为空');
    }
    return { type: 0x13, value: [modMask, hidUsage] };
  }
  throw new Error(`不支持的 V3 鼠标按键动作：「${mapping.label}」`);
}
