import { describe, expect, it } from 'vitest';
import {
  decodeMouseKeyComboRawValue,
  encodeMouseKeyCombo,
  formatMouseKeyComboLabel,
  HID_MOD_LCTRL,
  HID_MOD_LGUI,
  HID_MOD_LSHIFT,
  MOUSE_BUTTON_PRESET_GROUPS,
} from './mouse-key-combo.js';

describe('Mouse custom key-combo codec', () => {
  it('encodes and decodes macOS shortcut combinations cleanly', () => {
    const screenshot = encodeMouseKeyCombo(HID_MOD_LGUI | HID_MOD_LSHIFT, 0x21);
    expect(screenshot.actionKind).toBe('key-combo');
    expect(screenshot.rawType).toBe(0x05);
    expect(screenshot.rawValue).toBe(0x0a21);
    expect(screenshot.label).toBe('快捷键 (⇧⌘4)');

    const decoded = decodeMouseKeyComboRawValue(screenshot.rawValue);
    expect(decoded.modMask).toBe(HID_MOD_LGUI | HID_MOD_LSHIFT);
    expect(decoded.hidUsage).toBe(0x21);
    expect(decoded.label).toBe('⇧⌘4');

    const missionCtrl = formatMouseKeyComboLabel(HID_MOD_LCTRL, 0x52);
    expect(missionCtrl).toBe('⌃↑');

    const singleKey = encodeMouseKeyCombo(0, 0x2c);
    expect(singleKey.rawValue).toBe(0x002c);
    expect(singleKey.label).toBe('快捷键 (Space)');
  });

  it('rejects empty modifier + usage and provides grouped macOS presets', () => {
    expect(() => encodeMouseKeyCombo(0, 0)).toThrow(RangeError);
    expect(MOUSE_BUTTON_PRESET_GROUPS.some((p) => p.category === 'mouse')).toBe(true);
    expect(MOUSE_BUTTON_PRESET_GROUPS.some((p) => p.category === 'macos')).toBe(true);
  });
});
