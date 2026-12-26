import type { MouseButtonActionKind, MouseButtonMapping } from '@pulsehid/hid-core';

/**
 * Shared HID keyboard shortcut encoder/decoder for native V2 (rawType 0x05)
 * and V3 (v3Type 0x13) mouse button remapping.
 *
 * Canonical encoding in MouseButtonMapping:
 * - actionKind: 'key-combo'
 * - rawType: 0x05
 * - rawValue: ((modifierMask & 0xff) << 8) | (hidUsage & 0xff)
 *
 * USB HID modifier bitmask:
 * - 0x01 Left Ctrl   (⌃)
 * - 0x02 Left Shift  (⇧)
 * - 0x04 Left Alt    (⌥)
 * - 0x08 Left GUI    (⌘)
 * - 0x10 Right Ctrl
 * - 0x20 Right Shift
 * - 0x40 Right Alt
 * - 0x80 Right GUI
 */

export const HID_MOD_LCTRL = 0x01;
export const HID_MOD_LSHIFT = 0x02;
export const HID_MOD_LALT = 0x04;
export const HID_MOD_LGUI = 0x08;
export const HID_MOD_RCTRL = 0x10;
export const HID_MOD_RSHIFT = 0x20;
export const HID_MOD_RALT = 0x40;
export const HID_MOD_RGUI = 0x80;

export const DOM_CODE_TO_MOUSE_HID_USAGE: Readonly<Record<string, number>> = {
  KeyA: 0x04, KeyB: 0x05, KeyC: 0x06, KeyD: 0x07, KeyE: 0x08, KeyF: 0x09,
  KeyG: 0x0a, KeyH: 0x0b, KeyI: 0x0c, KeyJ: 0x0d, KeyK: 0x0e, KeyL: 0x0f,
  KeyM: 0x10, KeyN: 0x11, KeyO: 0x12, KeyP: 0x13, KeyQ: 0x14, KeyR: 0x15,
  KeyS: 0x16, KeyT: 0x17, KeyU: 0x18, KeyV: 0x19, KeyW: 0x1a, KeyX: 0x1b,
  KeyY: 0x1c, KeyZ: 0x1d,
  Digit1: 0x1e, Digit2: 0x1f, Digit3: 0x20, Digit4: 0x21, Digit5: 0x22,
  Digit6: 0x23, Digit7: 0x24, Digit8: 0x25, Digit9: 0x26, Digit0: 0x27,
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c,
  Minus: 0x2d, Equal: 0x2e, BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31,
  Semicolon: 0x33, Quote: 0x34, Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38,
  CapsLock: 0x39,
  F1: 0x3a, F2: 0x3b, F3: 0x3c, F4: 0x3d, F5: 0x3e, F6: 0x3f,
  F7: 0x40, F8: 0x41, F9: 0x42, F10: 0x43, F11: 0x44, F12: 0x45,
  Insert: 0x49, Home: 0x4a, PageUp: 0x4b, Delete: 0x4c, End: 0x4d, PageDown: 0x4e,
  ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52,
};

const HID_USAGE_SHORT_NAMES: Readonly<Record<number, string>> = {
  0x04: 'A', 0x05: 'B', 0x06: 'C', 0x07: 'D', 0x08: 'E', 0x09: 'F',
  0x0a: 'G', 0x0b: 'H', 0x0c: 'I', 0x0d: 'J', 0x0e: 'K', 0x0f: 'L',
  0x10: 'M', 0x11: 'N', 0x12: 'O', 0x13: 'P', 0x14: 'Q', 0x15: 'R',
  0x16: 'S', 0x17: 'T', 0x18: 'U', 0x19: 'V', 0x1a: 'W', 0x1b: 'X',
  0x1c: 'Y', 0x1d: 'Z',
  0x1e: '1', 0x1f: '2', 0x20: '3', 0x21: '4', 0x22: '5',
  0x23: '6', 0x24: '7', 0x25: '8', 0x26: '9', 0x27: '0',
  0x28: '↩', 0x29: 'Esc', 0x2a: '⌫', 0x2b: '⇥', 0x2c: 'Space',
  0x2d: '-', 0x2e: '=', 0x2f: '[', 0x30: ']', 0x31: '\\',
  0x33: ';', 0x34: "'", 0x35: '`', 0x36: ',', 0x37: '.', 0x38: '/',
  0x39: 'Caps',
  0x3a: 'F1', 0x3b: 'F2', 0x3c: 'F3', 0x3d: 'F4', 0x3e: 'F5', 0x3f: 'F6',
  0x40: 'F7', 0x41: 'F8', 0x42: 'F9', 0x43: 'F10', 0x44: 'F11', 0x45: 'F12',
  0x49: 'Ins', 0x4a: 'Home', 0x4b: 'PgUp', 0x4c: 'Del', 0x4d: 'End', 0x4e: 'PgDn',
  0x4f: '→', 0x50: '←', 0x51: '↓', 0x52: '↑',
};

export function formatMouseKeyComboLabel(modMask: number, hidUsage: number): string {
  const mods: string[] = [];
  if (modMask & (HID_MOD_LCTRL | HID_MOD_RCTRL)) mods.push('⌃');
  if (modMask & (HID_MOD_LALT | HID_MOD_RALT)) mods.push('⌥');
  if (modMask & (HID_MOD_LSHIFT | HID_MOD_RSHIFT)) mods.push('⇧');
  if (modMask & (HID_MOD_LGUI | HID_MOD_RGUI)) mods.push('⌘');

  const keyName =
    hidUsage === 0
      ? ''
      : HID_USAGE_SHORT_NAMES[hidUsage] ?? `0x${hidUsage.toString(16).toUpperCase().padStart(2, '0')}`;

  if (mods.length === 0 && !keyName) return '未设置';
  return `${mods.join('')}${keyName}`;
}

export function encodeMouseKeyCombo(
  modMask: number,
  hidUsage: number,
  customLabel?: string,
): Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'> {
  const cleanMod = modMask & 0xff;
  const cleanKey = hidUsage & 0xff;
  if (cleanMod === 0 && cleanKey === 0) {
    throw new RangeError('Custom mouse key combo requires at least a modifier or primary key');
  }
  const comboLabel = formatMouseKeyComboLabel(cleanMod, cleanKey);
  return {
    actionKind: 'key-combo',
    rawType: 0x05,
    rawValue: (cleanMod << 8) | cleanKey,
    label: customLabel ?? `快捷键 (${comboLabel})`,
  };
}

export function decodeMouseKeyComboRawValue(rawValue: number): {
  modMask: number;
  hidUsage: number;
  label: string;
} {
  const modMask = (rawValue >> 8) & 0xff;
  const hidUsage = rawValue & 0xff;
  return {
    modMask,
    hidUsage,
    label: formatMouseKeyComboLabel(modMask, hidUsage),
  };
}

export interface MouseButtonPresetOption {
  category: 'mouse' | 'macos';
  actionKind: MouseButtonActionKind;
  label: string;
  rawType: number;
  rawValue: number;
}

export const MOUSE_BUTTON_PRESET_GROUPS: readonly MouseButtonPresetOption[] = [
  // Basic mouse hardware actions
  { category: 'mouse', actionKind: 'default', label: '恢复出厂默认', rawType: 0x00, rawValue: 0x000000 },
  { category: 'mouse', actionKind: 'left-click', label: '鼠标左键', rawType: 0x01, rawValue: 0x000001 },
  { category: 'mouse', actionKind: 'right-click', label: '鼠标右键', rawType: 0x01, rawValue: 0x000002 },
  { category: 'mouse', actionKind: 'middle-click', label: '鼠标中键', rawType: 0x01, rawValue: 0x000004 },
  { category: 'mouse', actionKind: 'back', label: '浏览器后退', rawType: 0x01, rawValue: 0x000008 },
  { category: 'mouse', actionKind: 'forward', label: '浏览器前进', rawType: 0x01, rawValue: 0x000010 },
  { category: 'mouse', actionKind: 'dpi-cycle', label: 'DPI 循环切换', rawType: 0x02, rawValue: 0x000001 },
  { category: 'mouse', actionKind: 'disabled', label: '禁用此按键', rawType: 0x07, rawValue: 0x000000 },

  // macOS productivity shortcuts (universal across V2 0x05 & V3 0x13)
  { category: 'macos', actionKind: 'key-combo', label: '调度中心 (⌃↑)', rawType: 0x05, rawValue: 0x000152 },
  { category: 'macos', actionKind: 'key-combo', label: '应用窗口 (⌃↓)', rawType: 0x05, rawValue: 0x000151 },
  { category: 'macos', actionKind: 'key-combo', label: '左切桌面 (⌃←)', rawType: 0x05, rawValue: 0x000150 },
  { category: 'macos', actionKind: 'key-combo', label: '右切桌面 (⌃→)', rawType: 0x05, rawValue: 0x00014f },
  { category: 'macos', actionKind: 'key-combo', label: '复制 (⌘C)', rawType: 0x05, rawValue: 0x000806 },
  { category: 'macos', actionKind: 'key-combo', label: '粘贴 (⌘V)', rawType: 0x05, rawValue: 0x000819 },
  { category: 'macos', actionKind: 'key-combo', label: '关闭标签 (⌘W)', rawType: 0x05, rawValue: 0x00081a },
  { category: 'macos', actionKind: 'key-combo', label: '区域截图 (⌘⇧4)', rawType: 0x05, rawValue: 0x000a21 },
];
