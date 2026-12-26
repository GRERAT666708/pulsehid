import type { KeyboardSideLightingState, MchoseActionBytes, SocdPriority } from '@pulsehid/hid-core';

/**
 * Clean-room codec for MCHOSE `glw` Hall-Effect magnetic switch keyboards
 * (30 models across VID 0x41E4 & 0x3837, verified on Ace 68 Air-III 0x41E4:0x2132 fw 0x0116).
 *
 * Transport: Interface 1, UsagePage 0x0001 / Usage 0x0000 (or 0xFF00 / 0x0001),
 * Report ID 0x00, 64-byte Interrupt Output Report (0x55) -> 64-byte Interrupt Input Report (0xAA).
 *
 * SAFETY: Firmware update, bootloader (FuncConfig byte 0 bit 0), factory reset (0xEE),
 * and raw magnetic calibration commands (0xA8/0xA9/0xB1) are deliberately omitted.
 */

export const PACKET_SIZE_64 = 64;
export const MAX_CHUNK_DATA = 56;
export const HOST_MAGIC = 0x55;
export const DEVICE_MAGIC = 0xaa;
export const LIVE_TRAVEL_REPORT_MAGIC = 0xa0;
export const SETTINGS_DEBUG_TRAVEL_BIT = 0x08; // FuncConfig byte[7] bit 3

export const CMD_KB_DEVICE_INFO = 0x03;
export const CMD_KB_READ_PROFILES = 0x04;
export const CMD_KB_READ_SETTINGS = 0x05;
export const CMD_KB_WRITE_SETTINGS = 0x06;
export const CMD_KB_FACTORY_KEYMAP = 0x07;
export const CMD_KB_READ_KEYMAP = 0x08;
export const CMD_KB_WRITE_KEYMAP = 0x09;
export const CMD_KB_READ_KEY_COLORS = 0x0a;
export const CMD_KB_WRITE_KEY_COLORS = 0x0b;
export const CMD_KB_READ_MACROS = 0x0c;
export const CMD_KB_WRITE_MACROS = 0x0d;
export const CMD_KB_WRITE_PROFILES = 0x0e;
export const CMD_KB_READ_TRIGGER = 0xa0;
export const CMD_KB_WRITE_TRIGGER = 0xa1;
export const CMD_KB_READ_DKS = 0xa2;
export const CMD_KB_WRITE_DKS = 0xa3;
export const CMD_KB_READ_MOD_TAP = 0xa4;
export const CMD_KB_WRITE_MOD_TAP = 0xa5;
export const CMD_KB_READ_TOGGLE = 0xa6;
export const CMD_KB_WRITE_TOGGLE = 0xa7;
/** Volatile RAM per-key RGB command (zero flash wear; auto-reverts when updates stop). */
export const CMD_KB_LIVE_KEY_COLORS = 0xdd;

export const ACTION_TYPE_KEY = 0x10;
export const ACTION_TYPE_MOUSE = 0x20;
export const ACTION_TYPE_WHEEL = 0x21;
export const ACTION_TYPE_MEDIA = 0x30;
export const ACTION_TYPE_SYSTEM = 0x40;
export const ACTION_TYPE_MACRO = 0x70;
export const ACTION_TYPE_DKS = 0x90;
export const ACTION_TYPE_TOGGLE = 0x91;
export const ACTION_TYPE_MOD_TAP = 0x92;
export const ACTION_TYPE_RS = 0x93;
export const ACTION_TYPE_SOCD = 0x94;
export const ACTION_TYPE_LT = 0x95;
export const ACTION_TYPE_SPECIAL = 0xf0;

export interface LightingEffectOption {
  id: number;
  name: string;
}

export const KB_LIGHTING_EFFECTS: readonly LightingEffectOption[] = [
  { id: 255, name: '关闭灯光' },
  { id: 0, name: '单键自定义光效' },
  { id: 3, name: '单色常亮' },
  { id: 4, name: '单色呼吸' },
  { id: 1, name: '彩虹循环' },
  { id: 2, name: '线性渐变' },
  { id: 6, name: '水平波浪' },
  { id: 7, name: '垂直波浪' },
  { id: 8, name: '中心扩散' },
  { id: 9, name: '繁星闪烁' },
  { id: 10, name: '中心旋转' },
  { id: 11, name: '自下而上' },
  { id: 12, name: '往复反弹' },
  { id: 13, name: '按键涟漪' },
  { id: 14, name: '纯色涟漪' },
  { id: 15, name: '按键尾迹' },
  { id: 16, name: '按键烟花' },
  { id: 17, name: '按键光束' },
  { id: 18, name: '斜向流动' },
  { id: 19, name: '激光雨' },
  { id: 20, name: '点阵微光' },
  { id: 21, name: '绚丽烟花' },
  { id: 22, name: '三角弹跳' },
  { id: 5, name: '律动迪斯科' },
];

export const KB_SIDE_LIGHTING_EFFECTS: readonly LightingEffectOption[] = [
  { id: 0, name: '流光溢彩' },
  { id: 1, name: '彩虹循环' },
  { id: 2, name: '呼吸渐变' },
  { id: 3, name: '单色常亮' },
  { id: 4, name: '关闭侧灯' },
];

export const HID_USAGE_LABELS: ReadonlyMap<number, string> = new Map([
  [0x00, '禁用'],
  [0x04, 'A'], [0x05, 'B'], [0x06, 'C'], [0x07, 'D'], [0x08, 'E'], [0x09, 'F'],
  [0x0a, 'G'], [0x0b, 'H'], [0x0c, 'I'], [0x0d, 'J'], [0x0e, 'K'], [0x0f, 'L'],
  [0x10, 'M'], [0x11, 'N'], [0x12, 'O'], [0x13, 'P'], [0x14, 'Q'], [0x15, 'R'],
  [0x16, 'S'], [0x17, 'T'], [0x18, 'U'], [0x19, 'V'], [0x1a, 'W'], [0x1b, 'X'],
  [0x1c, 'Y'], [0x1d, 'Z'],
  [0x1e, '1'], [0x1f, '2'], [0x20, '3'], [0x21, '4'], [0x22, '5'],
  [0x23, '6'], [0x24, '7'], [0x25, '8'], [0x26, '9'], [0x27, '0'],
  [0x28, 'ENTER'], [0x29, 'ESC'], [0x2a, 'BKSP'], [0x2b, 'TAB'], [0x2c, 'SPACE'],
  [0x2d, '-'], [0x2e, '='], [0x2f, '['], [0x30, ']'], [0x31, '\\'], [0x32, '#'],
  [0x33, ';'], [0x34, "'"], [0x35, '`'], [0x36, ','], [0x37, '.'], [0x38, '/'],
  [0x39, 'CAPS'],
  [0x3a, 'F1'], [0x3b, 'F2'], [0x3c, 'F3'], [0x3d, 'F4'], [0x3e, 'F5'], [0x3f, 'F6'],
  [0x40, 'F7'], [0x41, 'F8'], [0x42, 'F9'], [0x43, 'F10'], [0x44, 'F11'], [0x45, 'F12'],
  [0x46, 'PRTSC'], [0x47, 'SCRLK'], [0x48, 'PAUSE'],
  [0x49, 'INS'], [0x4a, 'HOME'], [0x4b, 'PGUP'], [0x4c, 'DEL'], [0x4d, 'END'], [0x4e, 'PGDN'],
  [0x4f, '→'], [0x50, '←'], [0x51, '↓'], [0x52, '↑'],
  [0x53, 'NUM'], [0x54, 'KP/'], [0x55, 'KP*'], [0x56, 'KP-'], [0x57, 'KP+'],
  [0x58, 'KPENT'], [0x59, 'KP1'], [0x5a, 'KP2'], [0x5b, 'KP3'], [0x5c, 'KP4'],
  [0x5d, 'KP5'], [0x5e, 'KP6'], [0x5f, 'KP7'], [0x60, 'KP8'], [0x61, 'KP9'],
  [0x62, 'KP0'], [0x63, 'KP.'], [0x64, '<>'], [0x65, 'MENU'],
  [0xe0, 'LCtrl'], [0xe1, 'LShift'], [0xe2, 'LOpt'], [0xe3, 'LCmd'],
  [0xe4, 'RCtrl'], [0xe5, 'RShift'], [0xe6, 'ROpt'], [0xe7, 'RCmd'],
]);

export const KEYMAP_QUICK_PRESETS: ReadonlyArray<{
  label: string;
  category: 'mac' | 'fn' | 'basic';
  rawBytes: MchoseActionBytes;
}> = [
  { label: 'ESC', category: 'basic', rawBytes: [0x10, 0x00, 0x29] },
  { label: '左 Ctrl', category: 'basic', rawBytes: [0x10, 0x01, 0x00] },
  { label: '左 Shift', category: 'basic', rawBytes: [0x10, 0x02, 0x00] },
  { label: '左 Opt (⌥)', category: 'basic', rawBytes: [0x10, 0x04, 0x00] },
  { label: '左 Cmd (⌘)', category: 'basic', rawBytes: [0x10, 0x08, 0x00] },
  { label: 'Space', category: 'basic', rawBytes: [0x10, 0x00, 0x2c] },
  { label: 'Backspace', category: 'basic', rawBytes: [0x10, 0x00, 0x2a] },
  { label: 'Delete', category: 'basic', rawBytes: [0x10, 0x00, 0x4c] },
  { label: 'Home', category: 'basic', rawBytes: [0x10, 0x00, 0x4a] },
  { label: 'End', category: 'basic', rawBytes: [0x10, 0x00, 0x4d] },
  { label: '反引号 (`/~)', category: 'basic', rawBytes: [0x10, 0x00, 0x35] },
  { label: '禁用按键', category: 'basic', rawBytes: [0x00, 0x00, 0x00] },
  { label: '复制 (⌘C)', category: 'mac', rawBytes: [0x10, 0x08, 0x06] },
  { label: '粘贴 (⌘V)', category: 'mac', rawBytes: [0x10, 0x08, 0x19] },
  { label: '截屏 (⇧⌘4)', category: 'mac', rawBytes: [0x10, 0x0a, 0x21] },
  { label: '聚焦搜索 (⌘Space)', category: 'mac', rawBytes: [0x10, 0x08, 0x2c] },
  { label: '切左桌面 (⌃←)', category: 'mac', rawBytes: [0x10, 0x01, 0x50] },
  { label: '切右桌面 (⌃→)', category: 'mac', rawBytes: [0x10, 0x01, 0x4f] },
  { label: 'F1', category: 'fn', rawBytes: [0x10, 0x00, 0x3a] },
  { label: 'F2', category: 'fn', rawBytes: [0x10, 0x00, 0x3b] },
  { label: 'F3', category: 'fn', rawBytes: [0x10, 0x00, 0x3c] },
  { label: 'F4', category: 'fn', rawBytes: [0x10, 0x00, 0x3d] },
  { label: 'F5', category: 'fn', rawBytes: [0x10, 0x00, 0x3e] },
  { label: 'F11', category: 'fn', rawBytes: [0x10, 0x00, 0x44] },
  { label: 'F12', category: 'fn', rawBytes: [0x10, 0x00, 0x45] },
  { label: '↑', category: 'fn', rawBytes: [0x10, 0x00, 0x52] },
  { label: '↓', category: 'fn', rawBytes: [0x10, 0x00, 0x51] },
  { label: '←', category: 'fn', rawBytes: [0x10, 0x00, 0x50] },
  { label: '→', category: 'fn', rawBytes: [0x10, 0x00, 0x4f] },
];

export function usageToActionBytes(hidUsage: number, modMask = 0): MchoseActionBytes {
  if (hidUsage >= 0xe0 && hidUsage <= 0xe7) {
    return [ACTION_TYPE_KEY, modMask | (1 << (hidUsage - 0xe0)), 0x00];
  }
  if (hidUsage === 0 && modMask === 0) {
    return [0x00, 0x00, 0x00];
  }
  return [ACTION_TYPE_KEY, modMask & 0xff, hidUsage & 0xff];
}

export function formatKeyEntryLabel(raw: MchoseActionBytes): string {
  const [type, c1, c2] = raw;
  if (type === 0 && c1 === 0 && c2 === 0) return '空/透传';
  if (type === ACTION_TYPE_SPECIAL && c1 === 0xff && (c2 === 0x01 || c2 === 0x00)) return 'FN';
  if (type === ACTION_TYPE_MACRO) return `宏 #${c1 + 1}`;
  if (type === ACTION_TYPE_DKS) return `DKS #${c1 + 1}`;
  if (type === ACTION_TYPE_TOGGLE) return `TGL #${c1 + 1}`;
  if (type === ACTION_TYPE_MOD_TAP) return `MT ${c2 * 10}ms`;
  if (type === ACTION_TYPE_RS) return 'RS 双切';
  if (type === ACTION_TYPE_SOCD) return 'SOCD';
  if (type === ACTION_TYPE_LT) return 'LT 反拉';
  if (type === ACTION_TYPE_MOUSE) {
    const names: Record<number, string> = { 1: '左键', 2: '右键', 4: '中键', 8: '后退', 16: '前进' };
    return `鼠标${names[c1] ?? c1}`;
  }
  if (type !== ACTION_TYPE_KEY) {
    return `0x${type.toString(16).toUpperCase()}:${c2.toString(16).toUpperCase()}`;
  }
  const mods: string[] = [];
  if (c1 & 0x01) mods.push('⌃');
  if (c1 & 0x02) mods.push('⇧');
  if (c1 & 0x04) mods.push('⌥');
  if (c1 & 0x08) mods.push('⌘');
  if (c1 & 0x10) mods.push('R⌃');
  if (c1 & 0x20) mods.push('R⇧');
  if (c1 & 0x40) mods.push('R⌥');
  if (c1 & 0x80) mods.push('R⌘');
  if (c2 === 0) {
    return mods.join('+') || '禁用';
  }
  const keyName = HID_USAGE_LABELS.get(c2) ?? `0x${c2.toString(16).toUpperCase()}`;
  return mods.length > 0 ? `${mods.join('')}${keyName}` : keyName;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return [59, 130, 246];
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [59, 130, 246];
  return [r, g, b];
}

export function decodeSideLighting(settingsBytes: ArrayLike<number>): KeyboardSideLightingState {
  const eff = settingsBytes[24] ?? 0;
  const bright = Math.max(0, Math.min(100, settingsBytes[25] ?? 80));
  const rawSpeed = settingsBytes[26] ?? 2;
  const speed = Math.max(0, Math.min(4, 4 - rawSpeed));
  const usePresetColor = (settingsBytes[27] ?? 1) !== 0;
  const colorHex = rgbToHex(
    settingsBytes[29] ?? 59,
    settingsBytes[30] ?? 130,
    settingsBytes[31] ?? 246,
  );
  return { effectId: eff, brightness: bright, speed, usePresetColor, colorHex };
}

export function applySideLightingToSettings(
  settingsBlock: Uint8Array,
  side: KeyboardSideLightingState,
): Uint8Array {
  const out = new Uint8Array(settingsBlock);
  const [r, g, b] = hexToRgb(side.colorHex);
  out[24] = side.effectId & 0xff;
  out[25] = Math.max(0, Math.min(100, Math.round(side.brightness)));
  out[26] = Math.max(0, Math.min(4, 4 - Math.round(side.speed)));
  out[27] = side.usePresetColor ? 1 : 0;
  out[29] = r;
  out[30] = g;
  out[31] = b;
  // Safety invariant: never touch bootloader bit 0 of byte 0
  out[0] &= ~0x01;
  return out;
}

export const KB_POLLING_RATE_MAP: ReadonlyMap<number, number> = new Map([
  [1, 8000],
  [2, 4000],
  [3, 2000],
  [4, 1000],
]);

export function computePacketChecksum(packet: Uint8Array): number {
  let sum = 0;
  for (let i = 4; i < Math.min(packet.length, PACKET_SIZE_64); i++) {
    sum = (sum + packet[i]) & 0xff;
  }
  return sum;
}

export function encode64Packet(
  cmd: number,
  length: number,
  offset: number,
  data: Uint8Array | number[] = [],
): Uint8Array {
  const pkt = new Uint8Array(PACKET_SIZE_64);
  pkt[0] = HOST_MAGIC;
  pkt[1] = cmd & 0xff;
  pkt[2] = 0x00;
  pkt[4] = Math.min(length, MAX_CHUNK_DATA) & 0xff;
  pkt[5] = offset & 0xff;
  pkt[6] = (offset >> 8) & 0xff;
  pkt[7] = 0x00;
  const copyLen = Math.min(data.length, MAX_CHUNK_DATA);
  for (let i = 0; i < copyLen; i++) {
    pkt[8 + i] = data[i] & 0xff;
  }
  pkt[3] = computePacketChecksum(pkt);
  return pkt;
}

export interface Decoded64Reply {
  cmd: number;
  length: number;
  offset: number;
  checksumValid: boolean;
  data: Uint8Array;
}

export function decode64Reply(raw: Uint8Array): Decoded64Reply | null {
  if (raw.length < 8 || raw[0] !== DEVICE_MAGIC) return null;
  const expectedChecksum = computePacketChecksum(raw);
  const length = Math.min(raw[4] ?? 0, Math.max(0, raw.length - 8));
  const offset = (raw[5] ?? 0) | ((raw[6] ?? 0) << 8);
  return {
    cmd: raw[1],
    length,
    offset,
    checksumValid: raw[3] === expectedChecksum,
    data: raw.slice(8, 8 + length),
  };
}

export function splitIntoChunks(
  baseOffset: number,
  data: Uint8Array,
  maxChunk = MAX_CHUNK_DATA,
): Array<{ offset: number; chunk: Uint8Array }> {
  const chunks: Array<{ offset: number; chunk: Uint8Array }> = [];
  for (let pos = 0; pos < data.length; pos += maxChunk) {
    chunks.push({
      offset: baseOffset + pos,
      chunk: data.slice(pos, Math.min(pos + maxChunk, data.length)),
    });
  }
  return chunks;
}

export interface TriggerRecordFields {
  switchType: number;
  /** glw firmware keyMode: 0 = RT off (normal), 1 = Rapid Trigger on, 2 = Continuous Rapid Trigger */
  mode: 0 | 1 | 2;
  /** Byte 1 high nibble (bits 4..7): SOCD priority (0=lastInput, 1=firstKey, 2=secondKey, 3=cancel) */
  priority?: SocdPriority;
  actuationMm: number;
  rtPressMm: number;
  rtReleaseMm: number;
  pressDeadZoneMm: number;
  releaseDeadZoneMm: number;
  pressPrecision?: number;
  releasePrecision?: number;
  /** Upper bits 5..7 of byte 3 preserved as read. */
  spareBits?: number;
}

function mmToUnit01(mm: number): number {
  return Math.max(1, Math.min(400, Math.round(mm * 100)));
}

function unit01ToMm(units: number): number {
  return Math.round(units) / 100;
}

/**
 * Encodes an 8-byte per-key Hall-Effect trigger record (`0xA1`, 0.01mm precision),
 * strictly preserving Byte 1 high nibble SOCD `priority` and Byte 3 upper spare bits.
 */
export function encodeTriggerRecord(fields: TriggerRecordFields): Uint8Array {
  const out = new Uint8Array(8);
  const act = mmToUnit01(fields.actuationMm) - 1;
  const rtPress = mmToUnit01(fields.rtPressMm) - 1;
  const rtRelease = mmToUnit01(fields.rtReleaseMm) - 1;
  const pressDz = Math.max(0, Math.min(127, Math.round(fields.pressDeadZoneMm * 100)));
  const releaseDz = Math.max(0, Math.min(127, Math.round(fields.releaseDeadZoneMm * 100)));
  const pressPrec = (fields.pressPrecision ?? 0) & 0x03;
  const releasePrec = (fields.releasePrecision ?? 0) & 0x03;
  const priority = (fields.priority ?? 0) & 0x0f;
  const spare = (fields.spareBits ?? 0) & 0x07;

  out[0] = 0xa0 | (fields.switchType & 0x0f);
  out[1] = (fields.mode & 0x0f) | (priority << 4);
  out[2] = act & 0xff;
  out[3] = ((act >> 8) & 0x01) | (releasePrec << 1) | (pressPrec << 3) | (spare << 5);
  out[4] = rtPress & 0xff;
  out[5] = ((rtPress >> 8) & 0x01) | (pressDz << 1);
  out[6] = rtRelease & 0xff;
  out[7] = ((rtRelease >> 8) & 0x01) | (releaseDz << 1);
  return out;
}

export function decodeTriggerRecord(raw: Uint8Array, offset = 0): TriggerRecordFields {
  const b0 = raw[offset] ?? 0xa0;
  const b1 = raw[offset + 1] ?? 0;
  const b2 = raw[offset + 2] ?? 149;
  const b3 = raw[offset + 3] ?? 0;
  const b4 = raw[offset + 4] ?? 29;
  const b5 = raw[offset + 5] ?? 20;
  const b6 = raw[offset + 6] ?? 29;
  const b7 = raw[offset + 7] ?? 20;

  const actUnits = (b2 | ((b3 & 0x01) << 8)) + 1;
  const rtPressUnits = (b4 | ((b5 & 0x01) << 8)) + 1;
  const rtReleaseUnits = (b6 | ((b7 & 0x01) << 8)) + 1;
  const pressDzUnits = (b5 >> 1) & 0x7f;
  const releaseDzUnits = (b7 >> 1) & 0x7f;
  const rawMode = b1 & 0x0f;
  const modeNum: 0 | 1 | 2 = rawMode === 0 ? 0 : rawMode === 2 ? 2 : 1;
  const rawPriority = (b1 >> 4) & 0x0f;
  const priority: SocdPriority =
    rawPriority === 1 || rawPriority === 2 || rawPriority === 3 ? rawPriority : 0;

  return {
    switchType: b0 & 0x0f,
    mode: modeNum,
    priority,
    actuationMm: unit01ToMm(actUnits),
    rtPressMm: unit01ToMm(rtPressUnits),
    rtReleaseMm: unit01ToMm(rtReleaseUnits),
    pressDeadZoneMm: unit01ToMm(pressDzUnits),
    releaseDeadZoneMm: unit01ToMm(releaseDzUnits),
    releasePrecision: (b3 >> 1) & 0x03,
    pressPrecision: (b3 >> 3) & 0x03,
    spareBits: (b3 >> 5) & 0x07,
  };
}

export function kbCodeToPollingRate(code: number): number {
  return KB_POLLING_RATE_MAP.get(code & 0x0f) ?? 1000;
}

export function pollingRateToKbCode(hz: number): number | undefined {
  for (const [code, rate] of KB_POLLING_RATE_MAP.entries()) {
    if (rate === hz) return code;
  }
  return undefined;
}

export interface LiveTravelSample {
  entry: MchoseActionBytes;
  rawTravel: number;
  travelMm: number;
  detailByte: number;
  direction: number;
  state: number;
}

export function decodeLiveTravelReport(raw: Uint8Array): LiveTravelSample | null {
  if (raw.length < 11 || raw[0] !== LIVE_TRAVEL_REPORT_MAGIC) return null;
  const rawTravel = ((raw[6] ?? 0) << 8) | (raw[7] ?? 0);
  if (rawTravel > 42) return null;
  const travelMm = Math.max(0, Math.min(4.0, Math.round((rawTravel / 10) * 100) / 100));
  return {
    entry: [raw[1] ?? 0, raw[2] ?? 0, raw[3] ?? 0],
    rawTravel,
    travelMm,
    detailByte: raw[8] ?? 0,
    direction: raw[9] ?? 0xff,
    state: raw[10] ?? 0,
  };
}
