import type {
  DksActionSlot,
  DksBinding,
  HallEffectAdvancedState,
  HallEffectKeyConfig,
  KeyPairBinding,
  KeyPairBindingKind,
  KeymapEntry,
  MchoseActionBytes,
  ModTapBinding,
  OnboardMacroMode,
  OnboardMacroSlot,
  OnboardMacroStep,
  SocdPriority,
  ToggleBinding,
} from '@pulsehid/hid-core';
import {
  ACTION_TYPE_DKS,
  ACTION_TYPE_LT,
  ACTION_TYPE_MOD_TAP,
  ACTION_TYPE_RS,
  ACTION_TYPE_SOCD,
  ACTION_TYPE_TOGGLE,
  CMD_KB_LIVE_KEY_COLORS,
  encode64Packet,
  hexToRgb,
  rgbToHex,
} from './codec.js';

/**
 * Clean-room codec for MCHOSE `glw` advanced keys (`0xA2-0xA7`),
 * 16-slot onboard macros (`0x0C/0x0D`), and persistent/volatile per-key RGB (`0x0A/0x0B/0xDD`).
 *
 * Cross-verified against both `open-he-mchose/docs` (CC BY-SA 4.0) and
 * `@openmouse/keyboard-protocol` (AGPL-3.0-or-later).
 */

export const GLW_ADVANCED_SLOTS = 32;
export const GLW_DKS_RECORD_SIZE = 24;
export const GLW_DKS_PROFILE_STRIDE = 768;
export const GLW_MT_RECORD_SIZE = 6;
export const GLW_MT_PROFILE_STRIDE = 256;
export const GLW_TOGGLE_RECORD_SIZE = 3;
export const GLW_TOGGLE_PROFILE_STRIDE = 128;

export const GLW_KEY_COLORS_PROFILE_STRIDE = 512;
export const GLW_KEY_COLOR_SLOTS = 128;
export const GLW_LIVE_RGB_MAX_KEYS_PER_PACKET = 18; // 18 * 3 = 54 <= 56 bytes

export const GLW_MACRO_COUNT = 16;
export const GLW_MACRO_HEADER_SIZE = 64;
export const GLW_MACRO_MAGIC: readonly [number, number] = [0x81, 0x7e];
export const GLW_MACRO_MC_TAG: readonly [number, number] = [0x4d, 0x43];
export const GLW_MACRO_MIN_DELAY_MS = 5;
export const GLW_MACRO_NO_DELAY_RAW = 4;

const MACRO_KIND_MODIFIER = 1;
const MACRO_KIND_KEY = 2;
const MACRO_KIND_MOUSE = 3;
const MACRO_FLAG_DOWN = 0x40;
const MACRO_FLAG_END = 0x80;

export function mirrorSocdPriority(priority: SocdPriority): SocdPriority {
  if (priority === 1) return 2;
  if (priority === 2) return 1;
  return priority;
}

// ---------------------------------------------------------------------------
// 1. DKS (Dynamic Keystroke, 0xA2 / 0xA3, 24 bytes/slot, 32 slots/profile)
// ---------------------------------------------------------------------------

function barsToBits(count: number): number {
  return (count > 0 ? 1 : 0) | (count > 1 ? 2 : 0) | (count > 2 ? 4 : 0);
}

function bitsToBars(bits: number): number {
  if (bits & 4) return 3;
  if (bits & 2) return 2;
  if (bits & 1) return 1;
  return 0;
}

/**
 * Packs 4 DKS zone hold spans into the firmware's 10-bit thermometer mask.
 * Matches vendor & firmware normalization rules for spans crossing press bottom.
 */
export function packDksPhaseMask(zones: readonly [number, number, number, number]): number {
  let [downStart, downEnd, upStart, upEnd] = zones.map((v) => Math.max(0, Math.round(v)));
  if (downStart >= 4) {
    downStart = 3;
    downEnd = 3;
    upStart = 2;
  }
  if (downStart === 3) {
    downEnd = Math.max(downEnd, 2);
  }
  if (downEnd >= 3) {
    upStart = Math.max(upStart, 2);
  }
  return (
    (barsToBits(downStart) & 0x07) |
    ((barsToBits(downEnd) << 3) & 0x38) |
    ((barsToBits(upStart) << 6) & 0x1c0) |
    ((upEnd > 0 ? 1 : 0) << 9)
  );
}

export function unpackDksPhaseMask(mask: number): [number, number, number, number] {
  return [
    bitsToBars(mask & 0x07),
    bitsToBars((mask >> 3) & 0x07),
    bitsToBars((mask >> 6) & 0x07),
    (mask >> 9) & 0x01,
  ];
}

export function encodeDksRecord(
  pointsMm: readonly [number, number, number, number],
  actions: readonly [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot],
): Uint8Array {
  const out = new Uint8Array(GLW_DKS_RECORD_SIZE);
  for (let i = 0; i < 4; i++) {
    const tenths = Math.round(pointsMm[i] * 10);
    if (tenths < 1 || tenths > 40) {
      throw new RangeError(`DKS point[${i}] out of range: ${pointsMm[i]}mm (expected 0.1..4.0mm)`);
    }
    out[i] = tenths;
  }
  for (let n = 0; n < 4; n++) {
    const base = 4 + 5 * n;
    const { action, zones } = actions[n];
    const mask = packDksPhaseMask(zones);
    out[base] = action[0] & 0xff;
    out[base + 1] = action[1] & 0xff;
    out[base + 2] = action[2] & 0xff;
    out[base + 3] = mask & 0xff;
    out[base + 4] = (mask >> 8) & 0xff;
  }
  return out;
}

export function decodeDksRecord(record: ArrayLike<number>, offset = 0): {
  pointsMm: [number, number, number, number];
  actions: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot];
} {
  const at = (i: number) => record[offset + i] ?? 0;
  const p = (i: number) => {
    const v = at(i);
    return Math.round(((v >= 1 && v <= 40 ? v : i === 1 || i === 2 ? 30 : 10) / 10) * 10) / 10;
  };
  const decodeAct = (n: number): DksActionSlot => {
    const base = 4 + 5 * n;
    const mask = at(base + 3) | (at(base + 4) << 8);
    return {
      action: [at(base), at(base + 1), at(base + 2)],
      zones: unpackDksPhaseMask(mask),
    };
  };
  return {
    pointsMm: [p(0), p(1), p(2), p(3)],
    actions: [decodeAct(0), decodeAct(1), decodeAct(2), decodeAct(3)],
  };
}

// ---------------------------------------------------------------------------
// 2. Mod-Tap / RS / SOCD / LT (0xA4 / 0xA5, 6 bytes/slot) & Toggle (0xA6 / 0xA7, 3 bytes/slot)
// ---------------------------------------------------------------------------

export function encodeModTapRecord(tap: MchoseActionBytes, hold: MchoseActionBytes): Uint8Array {
  return new Uint8Array([tap[0], tap[1], tap[2], hold[0], hold[1], hold[2]]);
}

export function decodeModTapRecord(
  record: ArrayLike<number>,
  offset = 0,
): { tap: MchoseActionBytes; hold: MchoseActionBytes } {
  const at = (i: number) => record[offset + i] ?? 0;
  return {
    tap: [at(0), at(1), at(2)],
    hold: [at(3), at(4), at(5)],
  };
}

export function encodeToggleRecord(target: MchoseActionBytes): Uint8Array {
  return new Uint8Array([target[0], target[1], target[2]]);
}

export function decodeToggleRecord(record: ArrayLike<number>, offset = 0): MchoseActionBytes {
  return [record[offset] ?? 0, record[offset + 1] ?? 0, record[offset + 2] ?? 0];
}

// ---------------------------------------------------------------------------
// 3. Shared 32-Slot Allocator & Profile Advanced Binding Parser
// ---------------------------------------------------------------------------

export function allocateFreeSlot(usedSlots: Iterable<number>, maxSlots = GLW_ADVANCED_SLOTS): number {
  const used = new Set(usedSlots);
  for (let s = 0; s < maxSlots; s++) {
    if (!used.has(s)) return s;
  }
  throw new Error(`高级按键槽位已满（上限 ${maxSlots} 个），请先删除不需要的绑定`);
}

export function allocateFreePairSlots(
  usedSlots: Iterable<number>,
  maxSlots = GLW_ADVANCED_SLOTS,
): [number, number] {
  const used = new Set(usedSlots);
  const first = allocateFreeSlot(used, maxSlots);
  used.add(first);
  const second = allocateFreeSlot(used, maxSlots);
  return [first, second];
}

export function parseAdvancedBindingsFromProfile(params: {
  keys: readonly HallEffectKeyConfig[];
  keymapBase: readonly KeymapEntry[];
  keymapFn: readonly KeymapEntry[];
  dksTable: Uint8Array;
  mtTable: Uint8Array;
  toggleTable: Uint8Array;
}): HallEffectAdvancedState {
  const { keys, keymapBase, keymapFn, dksTable, mtTable, toggleTable } = params;
  const keyByMatrix = new Map(keys.map((k) => [k.matrixIndex, k]));
  const baseByMatrix = new Map(keymapBase.map((e) => [e.matrixIndex, e]));

  const usedDks = new Set<number>();
  const usedMt = new Set<number>();
  const usedToggle = new Set<number>();

  // Collect all used slots across Base and Fn layers first so allocator never collides
  for (const entry of [...keymapBase, ...keymapFn]) {
    const [type, slot] = entry.rawBytes;
    if (slot >= GLW_ADVANCED_SLOTS) continue;
    if (type === ACTION_TYPE_DKS) usedDks.add(slot);
    else if (type === ACTION_TYPE_TOGGLE) usedToggle.add(slot);
    else if (
      type === ACTION_TYPE_MOD_TAP ||
      type === ACTION_TYPE_RS ||
      type === ACTION_TYPE_SOCD ||
      type === ACTION_TYPE_LT
    ) {
      usedMt.add(slot);
    }
  }

  const dks: DksBinding[] = [];
  const modTap: ModTapBinding[] = [];
  const toggle: ToggleBinding[] = [];
  const pairs: KeyPairBinding[] = [];
  const seenPairKeys = new Set<string>();

  for (const entry of keymapBase) {
    const [type, slot, c2] = entry.rawBytes;
    if (slot >= GLW_ADVANCED_SLOTS) continue;
    const key = keyByMatrix.get(entry.matrixIndex);
    if (!key) continue;

    if (type === ACTION_TYPE_DKS) {
      const dec = decodeDksRecord(dksTable, slot * GLW_DKS_RECORD_SIZE);
      dks.push({
        matrixIndex: key.matrixIndex,
        keyCode: key.keyCode,
        label: key.label,
        slot,
        pointsMm: dec.pointsMm,
        actions: dec.actions,
      });
    } else if (type === ACTION_TYPE_TOGGLE) {
      toggle.push({
        matrixIndex: key.matrixIndex,
        keyCode: key.keyCode,
        label: key.label,
        slot,
        targetAction: decodeToggleRecord(toggleTable, slot * GLW_TOGGLE_RECORD_SIZE),
      });
    } else if (type === ACTION_TYPE_MOD_TAP) {
      const dec = decodeModTapRecord(mtTable, slot * GLW_MT_RECORD_SIZE);
      modTap.push({
        matrixIndex: key.matrixIndex,
        keyCode: key.keyCode,
        label: key.label,
        slot,
        holdMs: Math.max(10, Math.min(2550, (c2 || 20) * 10)),
        tapAction: dec.tap,
        holdAction: dec.hold,
      });
    } else if (type === ACTION_TYPE_RS || type === ACTION_TYPE_SOCD || type === ACTION_TYPE_LT) {
      const partnerMatrix = c2;
      const canonicalKey =
        key.matrixIndex < partnerMatrix
          ? `${type}:${key.matrixIndex}:${partnerMatrix}`
          : `${type}:${partnerMatrix}:${key.matrixIndex}`;
      if (seenPairKeys.has(canonicalKey)) continue;
      seenPairKeys.add(canonicalKey);

      const partnerKey = keyByMatrix.get(partnerMatrix);
      const partnerEntry = baseByMatrix.get(partnerMatrix);
      const slotB =
        partnerEntry && partnerEntry.rawBytes[0] === type ? partnerEntry.rawBytes[1] : slot;
      const recA = decodeModTapRecord(mtTable, slot * GLW_MT_RECORD_SIZE);
      const kind: KeyPairBindingKind =
        type === ACTION_TYPE_SOCD ? 'socd' : type === ACTION_TYPE_RS ? 'rs' : 'lt';

      pairs.push({
        kind,
        keyAMatrix: key.matrixIndex,
        keyBMatrix: partnerMatrix,
        keyACode: key.keyCode,
        keyBCode: partnerKey?.keyCode ?? `Slot${partnerMatrix}`,
        keyALabel: key.label,
        keyBLabel: partnerKey?.label ?? `#${partnerMatrix}`,
        slotA: slot,
        slotB,
        actionA: recA.tap,
        actionB: recA.hold,
        socdPriority: kind === 'socd' ? (key.priority ?? 0) : undefined,
      });
    }
  }

  return {
    dks,
    modTap,
    toggle,
    pairs,
    usedDksSlots: Array.from(usedDks).sort((a, b) => a - b),
    usedMtSlots: Array.from(usedMt).sort((a, b) => a - b),
    usedToggleSlots: Array.from(usedToggle).sort((a, b) => a - b),
    rawDksTable: Array.from(dksTable),
    rawMtTable: Array.from(mtTable),
    rawToggleTable: Array.from(toggleTable),
  };
}

// ---------------------------------------------------------------------------
// 4. 16-Slot Onboard Macros (0x0C / 0x0D, 4096B or 8192B shared memory)
// ---------------------------------------------------------------------------

export function decodeMacroStep(
  bytes: ArrayLike<number>,
  offset = 0,
): { step: OnboardMacroStep | null; end: boolean } {
  const delay = (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
  const flags = bytes[offset + 2] ?? 0;
  const code = bytes[offset + 3] ?? 0;
  const kind = flags & 0x3f;
  const down = (flags & MACRO_FLAG_DOWN) !== 0;
  const end = (flags & MACRO_FLAG_END) !== 0;
  const delayMs = delay >= GLW_MACRO_MIN_DELAY_MS ? delay : 0;

  if (kind === MACRO_KIND_MODIFIER) {
    const bit = Math.log2(code);
    if (!Number.isInteger(bit) || bit < 0 || bit > 7) {
      return { step: null, end };
    }
    return { step: { kind: 'key', code: 0xe0 + bit, down, delayMs }, end };
  }
  if (kind === MACRO_KIND_KEY) {
    if (code === 0 && delayMs === 0) return { step: null, end };
    return { step: { kind: 'key', code, down, delayMs }, end };
  }
  if (kind === MACRO_KIND_MOUSE) {
    return { step: { kind: 'mouse', code, down, delayMs }, end };
  }
  return { step: null, end };
}

export function encodeMacroStep(step: OnboardMacroStep, isLast: boolean): [number, number, number, number] {
  const clampedDelay = Math.max(0, Math.min(0xffff, Math.round(step.delayMs)));
  const wireDelay = clampedDelay < GLW_MACRO_MIN_DELAY_MS ? GLW_MACRO_NO_DELAY_RAW : clampedDelay;
  const isMod = step.kind === 'key' && step.code >= 0xe0 && step.code <= 0xe7;
  const kind =
    step.kind === 'mouse' ? MACRO_KIND_MOUSE : isMod ? MACRO_KIND_MODIFIER : MACRO_KIND_KEY;
  const code = isMod ? 1 << (step.code - 0xe0) : step.code & 0xff;
  const flags = kind | (step.down ? MACRO_FLAG_DOWN : 0) | (isLast ? MACRO_FLAG_END : 0);
  return [wireDelay & 0xff, (wireDelay >> 8) & 0xff, flags, code];
}

export function computeMacroRegionReadLength(header: ArrayLike<number>, maxBytes: number): number {
  let maxStart = GLW_MACRO_HEADER_SIZE;
  for (let i = 0; i < GLW_MACRO_COUNT; i++) {
    const start = (header[i * 2] ?? 0) | ((header[i * 2 + 1] ?? 0) << 8);
    if (start >= GLW_MACRO_HEADER_SIZE && start < maxBytes) {
      maxStart = Math.max(maxStart, start);
    }
  }
  // Read enough tail past the last macro's start (rounded up to 56B chunks, capped at maxBytes)
  const mcOffset =
    header[50] === GLW_MACRO_MC_TAG[0] && header[51] === GLW_MACRO_MC_TAG[1]
      ? (header[52] ?? 0) | ((header[53] ?? 0) << 8)
      : 0;
  if (mcOffset >= GLW_MACRO_HEADER_SIZE && mcOffset <= maxBytes) {
    return Math.min(maxBytes, mcOffset);
  }
  return Math.min(maxBytes, Math.max(maxStart + 256, 512));
}

export function decodeMacroRegion(region: ArrayLike<number>): OnboardMacroSlot[] {
  const hasModes = region[32] === GLW_MACRO_MAGIC[0] && region[33] === GLW_MACRO_MAGIC[1];
  const slots: OnboardMacroSlot[] = [];

  for (let index = 0; index < GLW_MACRO_COUNT; index++) {
    const start = (region[index * 2] ?? 0) | ((region[index * 2 + 1] ?? 0) << 8);
    const rawMode = hasModes ? (region[34 + index] ?? 1) : 1;
    const mode: OnboardMacroMode = rawMode === 0 ? 0 : rawMode === 255 ? 255 : 1;
    const steps: OnboardMacroStep[] = [];
    if (start >= GLW_MACRO_HEADER_SIZE && start + 4 <= region.length) {
      for (let at = start; at + 4 <= region.length; at += 4) {
        const { step, end } = decodeMacroStep(region, at);
        if (step) steps.push(step);
        if (end) break;
      }
    }
    slots.push({ index, mode, steps });
  }
  return slots;
}

export function encodeMacroRegion(
  macros: readonly OnboardMacroSlot[],
  maxBytes: 4096 | 8192 = 8192,
): Uint8Array {
  if (macros.length > GLW_MACRO_COUNT) {
    throw new RangeError(`最多支持 ${GLW_MACRO_COUNT} 个板载宏槽位`);
  }
  const header = new Uint8Array(GLW_MACRO_HEADER_SIZE);
  header[32] = GLW_MACRO_MAGIC[0];
  header[33] = GLW_MACRO_MAGIC[1];
  header[50] = GLW_MACRO_MC_TAG[0];
  header[51] = GLW_MACRO_MC_TAG[1];

  // Shared empty macro terminator at offset 64
  const body: number[] = [0x00, 0x00, MACRO_FLAG_END, 0x00];

  for (let i = 0; i < GLW_MACRO_COUNT; i++) {
    const slot = macros[i];
    const mode = slot?.mode ?? 1;
    header[34 + i] = mode & 0xff;
    let start = GLW_MACRO_HEADER_SIZE;
    if (slot && slot.steps.length > 0) {
      start = GLW_MACRO_HEADER_SIZE + body.length;
      slot.steps.forEach((step, idx) => {
        body.push(...encodeMacroStep(step, idx === slot.steps.length - 1));
      });
    }
    header[i * 2] = start & 0xff;
    header[i * 2 + 1] = (start >> 8) & 0xff;
  }

  const cloudInfoOffset = GLW_MACRO_HEADER_SIZE + body.length;
  header[52] = cloudInfoOffset & 0xff;
  header[53] = (cloudInfoOffset >> 8) & 0xff;

  const cloudInfo = new Uint8Array(GLW_MACRO_COUNT * 6); // 96 zero bytes for vendor web app compat
  const totalLen = header.length + body.length + cloudInfo.length;
  if (totalLen > maxBytes) {
    throw new RangeError(
      `宏数据总大小 ${totalLen}B 超出该机型板载宏上限 ${maxBytes}B，请精简部分宏步骤`,
    );
  }

  const region = new Uint8Array(totalLen);
  region.set(header, 0);
  region.set(body, header.length);
  region.set(cloudInfo, header.length + body.length);
  return region;
}

// ---------------------------------------------------------------------------
// 5. Per-Key RGB (Persistent 0x0A/0x0B & Volatile RAM Live Preview 0xDD)
// ---------------------------------------------------------------------------

export function decodePerKeyRgbTable(
  raw: ArrayLike<number>,
  maxSlots = GLW_KEY_COLOR_SLOTS,
): Record<number, string> {
  const out: Record<number, string> = {};
  const limit = Math.min(maxSlots, Math.floor(raw.length / 3));
  for (let slot = 0; slot < limit; slot++) {
    const r = raw[slot * 3] ?? 0;
    const g = raw[slot * 3 + 1] ?? 0;
    const b = raw[slot * 3 + 2] ?? 0;
    out[slot] = rgbToHex(r, g, b);
  }
  return out;
}

export function encodePerKeyRgbTable(
  perKeyRgb: Record<number, string>,
  baseBlock?: ArrayLike<number>,
  slotCount = GLW_KEY_COLOR_SLOTS,
): Uint8Array {
  const byteLen = Math.min(GLW_KEY_COLORS_PROFILE_STRIDE, slotCount * 3);
  const out = new Uint8Array(byteLen);
  if (baseBlock) {
    const copyLen = Math.min(baseBlock.length, byteLen);
    for (let i = 0; i < copyLen; i++) out[i] = baseBlock[i] ?? 0;
  }
  for (const [slotStr, hex] of Object.entries(perKeyRgb)) {
    const slot = Number(slotStr);
    if (!Number.isInteger(slot) || slot < 0 || slot >= slotCount) continue;
    const [r, g, b] = hexToRgb(hex);
    out[slot * 3] = r;
    out[slot * 3 + 1] = g;
    out[slot * 3 + 2] = b;
  }
  return out;
}

/**
 * Builds volatile RAM per-key RGB frames (`0xDD`, zero flash wear).
 * Up to 18 keys (54 bytes) per 64-byte HID Output Report.
 */
export function buildLiveKeyColorPackets(
  perKeyRgb: Record<number, string>,
  maxSlot = 96,
): Uint8Array[] {
  const clampedMax = Math.max(0, Math.min(GLW_KEY_COLOR_SLOTS - 1, maxSlot));
  const totalSlots = clampedMax + 1;
  const packets: Uint8Array[] = [];

  for (let startSlot = 0; startSlot < totalSlots; startSlot += GLW_LIVE_RGB_MAX_KEYS_PER_PACKET) {
    const count = Math.min(GLW_LIVE_RGB_MAX_KEYS_PER_PACKET, totalSlots - startSlot);
    const payload = new Uint8Array(count * 3);
    for (let i = 0; i < count; i++) {
      const hex = perKeyRgb[startSlot + i];
      if (hex) {
        const [r, g, b] = hexToRgb(hex);
        payload[i * 3] = r;
        payload[i * 3 + 1] = g;
        payload[i * 3 + 2] = b;
      }
    }
    packets.push(encode64Packet(CMD_KB_LIVE_KEY_COLORS, payload.length, startSlot * 3, payload));
  }
  return packets;
}
