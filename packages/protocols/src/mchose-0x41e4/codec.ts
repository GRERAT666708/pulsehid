/**
 * Clean-room codec for MCHOSE 0x41E4-family Hall-Effect magnetic switch keyboards
 * (e.g., Ace 68 Air-III 0x41E4:0x2132, Jet 75 II 0x41E4:0x211A, fw 0x0116).
 *
 * Transport: Interface 1, UsagePage 0x0001 / Usage 0x0000, Report ID 0x00,
 * 64-byte Interrupt Output Report (0x55) -> 64-byte Interrupt Input Report (0xAA).
 *
 * SAFETY: Firmware update, bootloader (0x41E4:0x2119), factory reset, and raw magnetic
 * calibration commands are deliberately omitted.
 */

export const PACKET_SIZE_64 = 64;
export const MAX_CHUNK_DATA = 56;
export const HOST_MAGIC = 0x55;
export const DEVICE_MAGIC = 0xaa;
export const LIVE_TRAVEL_REPORT_MAGIC = 0xa0;
export const SETTINGS_DEBUG_TRAVEL_BIT = 0x08; // settings block byte[7] bit 3

export const CMD_KB_DEVICE_INFO = 0x03;
export const CMD_KB_READ_PROFILES = 0x04;
export const CMD_KB_READ_SETTINGS = 0x05;
export const CMD_KB_WRITE_SETTINGS = 0x06;
export const CMD_KB_FACTORY_KEYMAP = 0x07;
export const CMD_KB_READ_KEYMAP = 0x08;
export const CMD_KB_WRITE_KEYMAP = 0x09;
export const CMD_KB_WRITE_PROFILES = 0x0e;
export const CMD_KB_READ_TRIGGER = 0xa0;
export const CMD_KB_WRITE_TRIGGER = 0xa1;

export interface LightingEffectOption {
  id: number;
  name: string;
}

export const KB_LIGHTING_EFFECTS: readonly LightingEffectOption[] = [
  { id: 255, name: '关闭灯光' },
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
  { id: 0, name: '自定义光效' },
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
  [0x2d, '-'], [0x2e, '='], [0x2f, '['], [0x30, ']'], [0x31, '\\'],
  [0x33, ';'], [0x34, "'"], [0x35, '`'], [0x36, ','], [0x37, '.'], [0x38, '/'],
  [0x39, 'CAPS'],
  [0x3a, 'F1'], [0x3b, 'F2'], [0x3c, 'F3'], [0x3d, 'F4'], [0x3e, 'F5'], [0x3f, 'F6'],
  [0x40, 'F7'], [0x41, 'F8'], [0x42, 'F9'], [0x43, 'F10'], [0x44, 'F11'], [0x45, 'F12'],
  [0x49, 'INS'], [0x4a, 'HOME'], [0x4b, 'PGUP'], [0x4c, 'DEL'], [0x4d, 'END'], [0x4e, 'PGDN'],
  [0x4f, '→'], [0x50, '←'], [0x51, '↓'], [0x52, '↑'],
]);

export const KEYMAP_QUICK_PRESETS: ReadonlyArray<{
  label: string;
  category: 'mac' | 'fn' | 'basic';
  rawBytes: [number, number, number];
}> = [
  { label: 'ESC', category: 'basic', rawBytes: [0x10, 0x00, 0x29] },
  { label: '左 Ctrl', category: 'basic', rawBytes: [0x10, 0x01, 0x00] },
  { label: '左 Cmd (⌘)', category: 'basic', rawBytes: [0x10, 0x08, 0x00] },
  { label: '左 Opt (⌥)', category: 'basic', rawBytes: [0x10, 0x04, 0x00] },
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

export function formatKeyEntryLabel(raw: [number, number, number]): string {
  const [type, modMask, usage] = raw;
  if (type === 0 && modMask === 0 && usage === 0) return '空/透传';
  if (type === 0xf0 && modMask === 0xff && usage === 0x01) return 'FN';
  if (type !== 0x10) {
    return `0x${type.toString(16).toUpperCase()}:${usage.toString(16).toUpperCase()}`;
  }
  const mods: string[] = [];
  if (modMask & 0x01) mods.push('⌃');
  if (modMask & 0x02) mods.push('⇧');
  if (modMask & 0x04) mods.push('⌥');
  if (modMask & 0x08) mods.push('⌘');
  if (modMask & 0x10) mods.push('R⌃');
  if (modMask & 0x20) mods.push('R⇧');
  if (modMask & 0x40) mods.push('R⌥');
  if (modMask & 0x80) mods.push('R⌘');
  if (usage === 0) {
    return mods.join('+') || '禁用';
  }
  const keyName = HID_USAGE_LABELS.get(usage) ?? `0x${usage.toString(16).toUpperCase()}`;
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
): Array<{ offset: number; chunk: Uint8Array }> {
  const chunks: Array<{ offset: number; chunk: Uint8Array }> = [];
  for (let pos = 0; pos < data.length; pos += MAX_CHUNK_DATA) {
    chunks.push({
      offset: baseOffset + pos,
      chunk: data.slice(pos, Math.min(pos + MAX_CHUNK_DATA, data.length)),
    });
  }
  return chunks;
}

export interface TriggerRecordFields {
  switchType: number;
  mode: 0 | 1 | 2;
  actuationMm: number;
  rtPressMm: number;
  rtReleaseMm: number;
  pressDeadZoneMm: number;
  releaseDeadZoneMm: number;
  pressPrecision?: number;
  releasePrecision?: number;
}

function mmToUnit01(mm: number): number {
  return Math.max(1, Math.min(400, Math.round(mm * 100)));
}

function unit01ToMm(units: number): number {
  return Math.round(units) / 100;
}

/**
 * Encodes an 8-byte per-key Hall-Effect trigger record (0.01mm precision).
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

  out[0] = 0xa0 | (fields.switchType & 0x0f);
  out[1] = fields.mode & 0x03;
  out[2] = act & 0xff;
  out[3] = ((act >> 8) & 0x01) | (releasePrec << 1) | (pressPrec << 3);
  out[4] = rtPress & 0xff;
  out[5] = ((rtPress >> 8) & 0x01) | (pressDz << 1);
  out[6] = rtRelease & 0xff;
  out[7] = ((rtRelease >> 8) & 0x01) | (releaseDz << 1);
  return out;
}

export function decodeTriggerRecord(raw: Uint8Array, offset = 0): TriggerRecordFields {
  const b0 = raw[offset] ?? 0xa0;
  const b1 = raw[offset + 1] ?? 1;
  const b2 = raw[offset + 2] ?? 119;
  const b3 = raw[offset + 3] ?? 0;
  const b4 = raw[offset + 4] ?? 14;
  const b5 = raw[offset + 5] ?? 20;
  const b6 = raw[offset + 6] ?? 14;
  const b7 = raw[offset + 7] ?? 20;

  const actUnits = (b2 | ((b3 & 0x01) << 8)) + 1;
  const rtPressUnits = (b4 | ((b5 & 0x01) << 8)) + 1;
  const rtReleaseUnits = (b6 | ((b7 & 0x01) << 8)) + 1;
  const pressDzUnits = (b5 >> 1) & 0x7f;
  const releaseDzUnits = (b7 >> 1) & 0x7f;
  const modeNum = b1 === 0 || b1 === 1 || b1 === 2 ? b1 : 1;

  return {
    switchType: b0 & 0x0f,
    mode: modeNum,
    actuationMm: unit01ToMm(actUnits),
    rtPressMm: unit01ToMm(rtPressUnits),
    rtReleaseMm: unit01ToMm(rtReleaseUnits),
    pressDeadZoneMm: unit01ToMm(pressDzUnits),
    releaseDeadZoneMm: unit01ToMm(releaseDzUnits),
    releasePrecision: (b3 >> 1) & 0x03,
    pressPrecision: (b3 >> 3) & 0x03,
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
  entry: [number, number, number];
  /** Big-endian u16 from bytes [6..7] in 0.10mm units on Ace 68 Air-III (0..40 => 0.0..4.0mm). */
  rawTravel: number;
  travelMm: number;
  /** Byte 8: 0.01mm step/delta indicator (110..250 pressing, 10..150 releasing, 0..10 idle). */
  detailByte: number;
  /** Byte 9: 0x01 when actively pressing down, 0xFF when releasing or idle. */
  direction: number;
  state: number;
}

/**
 * Decodes an asynchronous 0xA0 live key-travel input report emitted while
 * settings block byte[7] bit 3 (debug telemetry) is enabled.
 * Verified on physical Ace 68 Air-III (0x41E4:0x2132, GL8KH-PRO):
 * - bytes[1..3]: 3-byte factory key entry
 * - bytes[6..7]: big-endian u16 travel in 0.10mm units (0..40 => 0.00..4.00mm)
 * - byte[8]: 0.01mm quantized depth/delta (0..10 on idle drift keys)
 * - byte[9]: direction (0x01 = pressing, 0xFF = releasing/idle)
 * Rejects uncalibrated idle-drift readings (> 4.2mm).
 */
export function decodeLiveTravelReport(raw: Uint8Array): LiveTravelSample | null {
  if (raw.length < 11 || raw[0] !== LIVE_TRAVEL_REPORT_MAGIC) return null;
  const rawTravel = ((raw[6] ?? 0) << 8) | (raw[7] ?? 0);
  if (rawTravel > 42) return null; // Physically impossible idle baseline drift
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
