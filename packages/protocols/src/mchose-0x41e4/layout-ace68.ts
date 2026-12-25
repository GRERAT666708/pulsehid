/**
 * 100% original parametric 68-key ANSI physical layout definition for Ace 68 Air-III
 * and compatible 65% Hall-Effect magnetic switch keyboards.
 */

export interface PhysicalKeyDef {
  keyCode: string;
  label: string;
  hidUsage: number;
  defaultMatrixIndex: number;
  row: number;
  widthU: number;
}

const RAW_ROWS: Array<Array<[string, string, number, number]>> = [
  // Row 0 (15 keys)
  [
    ['Escape', 'ESC', 0x29, 1],
    ['Digit1', '1', 0x1e, 1],
    ['Digit2', '2', 0x1f, 1],
    ['Digit3', '3', 0x20, 1],
    ['Digit4', '4', 0x21, 1],
    ['Digit5', '5', 0x22, 1],
    ['Digit6', '6', 0x23, 1],
    ['Digit7', '7', 0x24, 1],
    ['Digit8', '8', 0x25, 1],
    ['Digit9', '9', 0x26, 1],
    ['Digit0', '0', 0x27, 1],
    ['Minus', '-', 0x2d, 1],
    ['Equal', '=', 0x2e, 1],
    ['Backspace', 'BKSP', 0x2a, 2],
    ['Delete', 'DEL', 0x4c, 1],
  ],
  // Row 1 (15 keys)
  [
    ['Tab', 'TAB', 0x2b, 1.5],
    ['KeyQ', 'Q', 0x14, 1],
    ['KeyW', 'W', 0x1a, 1],
    ['KeyE', 'E', 0x08, 1],
    ['KeyR', 'R', 0x15, 1],
    ['KeyT', 'T', 0x17, 1],
    ['KeyY', 'Y', 0x1c, 1],
    ['KeyU', 'U', 0x18, 1],
    ['KeyI', 'I', 0x0c, 1],
    ['KeyO', 'O', 0x12, 1],
    ['KeyP', 'P', 0x13, 1],
    ['BracketLeft', '[', 0x2f, 1],
    ['BracketRight', ']', 0x30, 1],
    ['Backslash', '\\', 0x31, 1.5],
    ['PageUp', 'PGUP', 0x4b, 1],
  ],
  // Row 2 (14 keys)
  [
    ['CapsLock', 'CAPS', 0x39, 1.75],
    ['KeyA', 'A', 0x04, 1],
    ['KeyS', 'S', 0x16, 1],
    ['KeyD', 'D', 0x07, 1],
    ['KeyF', 'F', 0x09, 1],
    ['KeyG', 'G', 0x0a, 1],
    ['KeyH', 'H', 0x0b, 1],
    ['KeyJ', 'J', 0x0d, 1],
    ['KeyK', 'K', 0x0e, 1],
    ['KeyL', 'L', 0x0f, 1],
    ['Semicolon', ';', 0x33, 1],
    ['Quote', "'", 0x34, 1],
    ['Enter', 'ENTER', 0x28, 2.25],
    ['PageDown', 'PGDN', 0x4e, 1],
  ],
  // Row 3 (14 keys)
  [
    ['ShiftLeft', 'SHIFT', 0xe1, 2.25],
    ['KeyZ', 'Z', 0x1d, 1],
    ['KeyX', 'X', 0x1b, 1],
    ['KeyC', 'C', 0x06, 1],
    ['KeyV', 'V', 0x19, 1],
    ['KeyB', 'B', 0x05, 1],
    ['KeyN', 'N', 0x11, 1],
    ['KeyM', 'M', 0x10, 1],
    ['Comma', ',', 0x36, 1],
    ['Period', '.', 0x37, 1],
    ['Slash', '/', 0x38, 1],
    ['ShiftRight', 'RSHIFT', 0xe5, 1.75],
    ['ArrowUp', '↑', 0x52, 1],
    ['Insert', 'INS', 0x49, 1],
  ],
  // Row 4 (10 keys) => Total 15+15+14+14+10 = 68 keys!
  [
    ['ControlLeft', 'CTRL', 0xe0, 1.25],
    ['MetaLeft', 'CMD', 0xe3, 1.25],
    ['AltLeft', 'OPT', 0xe2, 1.25],
    ['Space', 'SPACE', 0x2c, 6.25],
    ['AltRight', 'ROPT', 0xe6, 1],
    ['Fn', 'FN', 0x00, 1],
    ['ControlRight', 'RCTRL', 0xe4, 1],
    ['ArrowLeft', '←', 0x50, 1],
    ['ArrowDown', '↓', 0x51, 1],
    ['ArrowRight', '→', 0x4f, 1],
  ],
];

export const ACE68_PHYSICAL_LAYOUT: readonly PhysicalKeyDef[] = (() => {
  const keys: PhysicalKeyDef[] = [];
  let idx = 0;
  for (let row = 0; row < RAW_ROWS.length; row++) {
    for (const [keyCode, label, hidUsage, widthU] of RAW_ROWS[row]) {
      keys.push({
        keyCode,
        label,
        hidUsage,
        defaultMatrixIndex: idx++,
        row,
        widthU,
      });
    }
  }
  return keys;
})();

/**
 * Matches a factory keymap dump (3 bytes per matrix slot: [0x10, modMask, usage])
 * back onto our 68-key layout so physical writes always hit the verified matrix index.
 */
export function resolveMatrixIndicesFromFactoryMap(factoryMap: Uint8Array): Map<number, number> {
  const usageToSlot = new Map<number, number>();
  const slotCount = Math.floor(factoryMap.length / 3);
  for (let slot = 0; slot < slotCount; slot++) {
    const type = factoryMap[slot * 3];
    const modMask = factoryMap[slot * 3 + 1];
    const usage = factoryMap[slot * 3 + 2];
    if (type === 0xf0 && modMask === 0xff && usage === 0x01) {
      if (!usageToSlot.has(0x00)) usageToSlot.set(0x00, slot);
      continue;
    }
    if (type !== 0x10) continue;
    if (usage > 0 && !usageToSlot.has(usage)) {
      usageToSlot.set(usage, slot);
    } else if (usage === 0 && modMask > 0) {
      // Modifier bit mask: bit b corresponds to HID usage 0xE0 + b
      for (let bit = 0; bit < 8; bit++) {
        if (modMask === 1 << bit) {
          const modUsage = 0xe0 + bit;
          if (!usageToSlot.has(modUsage)) usageToSlot.set(modUsage, slot);
        }
      }
    }
  }
  return usageToSlot;
}

const USAGE_TO_KEY_CODE: ReadonlyMap<number, string> = new Map(
  ACE68_PHYSICAL_LAYOUT.map((k) => [k.hidUsage, k.keyCode]),
);

/**
 * Resolves a 3-byte factory key entry from a 0xA0 live travel report back to its
 * DOM/layout keyCode (e.g. [0x10, 0x00, 0x1A] -> 'KeyW', [0xF0, 0xFF, 0x01] -> 'Fn').
 */
export function resolveKeyCodeFromFactoryEntry(entry: [number, number, number]): string | null {
  const [type, modMask, usage] = entry;
  if (type === 0xf0 && modMask === 0xff && usage === 0x01) {
    return USAGE_TO_KEY_CODE.get(0x00) ?? 'Fn';
  }
  if (type !== 0x10) return null;
  if (usage > 0) {
    return USAGE_TO_KEY_CODE.get(usage) ?? null;
  }
  if (modMask > 0) {
    for (let bit = 0; bit < 8; bit++) {
      if (modMask === 1 << bit) {
        return USAGE_TO_KEY_CODE.get(0xe0 + bit) ?? null;
      }
    }
  }
  return null;
}
