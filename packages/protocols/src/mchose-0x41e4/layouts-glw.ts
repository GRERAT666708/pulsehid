import type { HallEffectLayoutId, MchoseActionBytes } from '@pulsehid/hid-core';

/**
 * 100% original parametric physical layouts for MCHOSE `glw` Hall-Effect keyboards:
 * 60% ANSI, 60% ISO, 68% (65%), 75%, 87% TKL, and 99% Compact.
 *
 * Matrix indices are dynamically reconciled at connect time from the keyboard's own
 * factory keymap (`cmd 0x07`), so physical writes always target verified PCB slots.
 */

export interface PhysicalKeyDef {
  keyCode: string;
  label: string;
  hidUsage: number;
  defaultMatrixIndex: number;
  row: number;
  widthU: number;
  gapBeforeU?: number;
}

type RawKeyTuple = [keyCode: string, label: string, hidUsage: number, widthU: number, gapBeforeU?: number];

function compileRows(rawRows: RawKeyTuple[][]): readonly PhysicalKeyDef[] {
  const keys: PhysicalKeyDef[] = [];
  let idx = 0;
  for (let row = 0; row < rawRows.length; row++) {
    for (const [keyCode, label, hidUsage, widthU, gapBeforeU] of rawRows[row]) {
      keys.push({
        keyCode,
        label,
        hidUsage,
        defaultMatrixIndex: idx++,
        row,
        widthU,
        ...(gapBeforeU ? { gapBeforeU } : {}),
      });
    }
  }
  return keys;
}

// 1. 60% ANSI (61 keys): Ace 60, Ace 60 Pro, Ace 60X, God 60
const RAW_60_ANSI: RawKeyTuple[][] = [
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
  ],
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
  ],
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
  ],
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
    ['ShiftRight', 'RSHIFT', 0xe5, 2.75],
  ],
  [
    ['ControlLeft', 'CTRL', 0xe0, 1.25],
    ['MetaLeft', 'CMD', 0xe3, 1.25],
    ['AltLeft', 'OPT', 0xe2, 1.25],
    ['Space', 'SPACE', 0x2c, 6.25],
    ['AltRight', 'ROPT', 0xe6, 1.25],
    ['Fn', 'FN', 0x00, 1.25],
    ['ContextMenu', 'MENU', 0x65, 1.25],
    ['ControlRight', 'RCTRL', 0xe4, 1.25],
  ],
];

// 2. 60% ISO (62 keys): Ace 60 Pro ISO FR / Nordic
const RAW_60_ISO: RawKeyTuple[][] = [
  RAW_60_ANSI[0],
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
    ['Enter', 'ENTER', 0x28, 1.5],
  ],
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
    ['IntlHash', '#', 0x32, 2.25],
  ],
  [
    ['ShiftLeft', 'SHIFT', 0xe1, 1.25],
    ['IntlBackslash', '<>', 0x64, 1],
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
    ['ShiftRight', 'RSHIFT', 0xe5, 2.75],
  ],
  RAW_60_ANSI[4],
];

// 3. 68-Key 65% ANSI: Ace 68, Ace 68 Air / Air II / Air III, GT, Turbo, V2
const RAW_68_ANSI: RawKeyTuple[][] = [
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

// 4. 75% ANSI (81 keys): Ace 75, Jet 75 / II / III, G75 V2, GT 75, ZERO 75X
const RAW_75_ANSI: RawKeyTuple[][] = [
  [
    ['Escape', 'ESC', 0x29, 1],
    ['F1', 'F1', 0x3a, 1, 0.25],
    ['F2', 'F2', 0x3b, 1],
    ['F3', 'F3', 0x3c, 1],
    ['F4', 'F4', 0x3d, 1],
    ['F5', 'F5', 0x3e, 1, 0.25],
    ['F6', 'F6', 0x3f, 1],
    ['F7', 'F7', 0x40, 1],
    ['F8', 'F8', 0x41, 1],
    ['F9', 'F9', 0x42, 1, 0.25],
    ['F10', 'F10', 0x43, 1],
    ['F11', 'F11', 0x44, 1],
    ['F12', 'F12', 0x45, 1],
    ['Delete', 'DEL', 0x4c, 1, 0.25],
  ],
  [
    ['Backquote', '`', 0x35, 1],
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
    ['Home', 'HOME', 0x4a, 1],
  ],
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
    ['End', 'END', 0x4d, 1],
  ],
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

// 5. 87-Key TKL ANSI: Mix 87 / Mix 87 III, G87 V2, K87S
const RAW_87_TKL: RawKeyTuple[][] = [
  [
    ['Escape', 'ESC', 0x29, 1],
    ['F1', 'F1', 0x3a, 1, 0.75],
    ['F2', 'F2', 0x3b, 1],
    ['F3', 'F3', 0x3c, 1],
    ['F4', 'F4', 0x3d, 1],
    ['F5', 'F5', 0x3e, 1, 0.5],
    ['F6', 'F6', 0x3f, 1],
    ['F7', 'F7', 0x40, 1],
    ['F8', 'F8', 0x41, 1],
    ['F9', 'F9', 0x42, 1, 0.5],
    ['F10', 'F10', 0x43, 1],
    ['F11', 'F11', 0x44, 1],
    ['F12', 'F12', 0x45, 1],
    ['PrintScreen', 'PRTSC', 0x46, 1, 0.4],
    ['ScrollLock', 'SCRLK', 0x47, 1],
    ['Pause', 'PAUSE', 0x48, 1],
  ],
  [
    ['Backquote', '`', 0x35, 1],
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
    ['Insert', 'INS', 0x49, 1, 0.4],
    ['Home', 'HOME', 0x4a, 1],
    ['PageUp', 'PGUP', 0x4b, 1],
  ],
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
    ['Delete', 'DEL', 0x4c, 1, 0.4],
    ['End', 'END', 0x4d, 1],
    ['PageDown', 'PGDN', 0x4e, 1],
  ],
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
  ],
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
    ['ShiftRight', 'RSHIFT', 0xe5, 2.75],
    ['ArrowUp', '↑', 0x52, 1, 1.4],
  ],
  [
    ['ControlLeft', 'CTRL', 0xe0, 1.25],
    ['MetaLeft', 'CMD', 0xe3, 1.25],
    ['AltLeft', 'OPT', 0xe2, 1.25],
    ['Space', 'SPACE', 0x2c, 6.25],
    ['AltRight', 'ROPT', 0xe6, 1.25],
    ['Fn', 'FN', 0x00, 1.25],
    ['ContextMenu', 'MENU', 0x65, 1.25],
    ['ControlRight', 'RCTRL', 0xe4, 1.25],
    ['ArrowLeft', '←', 0x50, 1, 0.4],
    ['ArrowDown', '↓', 0x51, 1],
    ['ArrowRight', '→', 0x4f, 1],
  ],
];

// 6. 99-Key Compact 98%: K99 V3
const RAW_99_COMPACT: RawKeyTuple[][] = [
  [
    ['Escape', 'ESC', 0x29, 1],
    ['F1', 'F1', 0x3a, 1, 0.25],
    ['F2', 'F2', 0x3b, 1],
    ['F3', 'F3', 0x3c, 1],
    ['F4', 'F4', 0x3d, 1],
    ['F5', 'F5', 0x3e, 1, 0.25],
    ['F6', 'F6', 0x3f, 1],
    ['F7', 'F7', 0x40, 1],
    ['F8', 'F8', 0x41, 1],
    ['F9', 'F9', 0x42, 1, 0.25],
    ['F10', 'F10', 0x43, 1],
    ['F11', 'F11', 0x44, 1],
    ['F12', 'F12', 0x45, 1],
    ['Delete', 'DEL', 0x4c, 1, 0.25],
    ['Home', 'HOME', 0x4a, 1],
    ['End', 'END', 0x4d, 1],
    ['PageUp', 'PGUP', 0x4b, 1],
    ['PageDown', 'PGDN', 0x4e, 1],
  ],
  [
    ['Backquote', '`', 0x35, 1],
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
    ['NumLock', 'NUM', 0x53, 1, 0.3],
    ['NumpadDivide', '/', 0x54, 1],
    ['NumpadMultiply', '*', 0x55, 1],
    ['NumpadSubtract', '-', 0x56, 1],
  ],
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
    ['Numpad7', '7', 0x5f, 1, 0.3],
    ['Numpad8', '8', 0x60, 1],
    ['Numpad9', '9', 0x61, 1],
    ['NumpadAdd', '+', 0x57, 1],
  ],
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
    ['Numpad4', '4', 0x5c, 1, 0.3],
    ['Numpad5', '5', 0x5d, 1],
    ['Numpad6', '6', 0x5e, 1],
  ],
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
    ['Numpad1', '1', 0x59, 1, 0.3],
    ['Numpad2', '2', 0x5a, 1],
    ['Numpad3', '3', 0x5b, 1],
    ['NumpadEnter', 'ENT', 0x58, 1],
  ],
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
    ['Numpad0', '0', 0x62, 2, 0.3],
    ['NumpadDecimal', '.', 0x63, 1],
  ],
];

export const GLW_LAYOUTS: Readonly<Record<HallEffectLayoutId, readonly PhysicalKeyDef[]>> = {
  ace60: compileRows(RAW_60_ANSI),
  'ace60-iso': compileRows(RAW_60_ISO),
  ace68: compileRows(RAW_68_ANSI),
  ace75: compileRows(RAW_75_ANSI),
  tkl87: compileRows(RAW_87_TKL),
  k99: compileRows(RAW_99_COMPACT),
};

export const ACE68_PHYSICAL_LAYOUT = GLW_LAYOUTS.ace68;

export function getGlwLayout(layoutId: HallEffectLayoutId = 'ace68'): readonly PhysicalKeyDef[] {
  return GLW_LAYOUTS[layoutId] ?? GLW_LAYOUTS.ace68;
}

/**
 * Matches a factory keymap dump (`cmd 0x07`, 3 bytes per matrix slot) back onto
 * HID usages so physical writes always hit the verified PCB matrix index on any `glw` model.
 */
export function resolveMatrixIndicesFromFactoryMap(factoryMap: Uint8Array): Map<number, number> {
  const usageToSlot = new Map<number, number>();
  const slotCount = Math.floor(factoryMap.length / 3);
  for (let slot = 0; slot < slotCount; slot++) {
    const type = factoryMap[slot * 3];
    const modMask = factoryMap[slot * 3 + 1];
    const usage = factoryMap[slot * 3 + 2];
    if (type === 0xf0 && modMask === 0xff && (usage === 0x01 || usage === 0x00)) {
      if (!usageToSlot.has(0x00)) usageToSlot.set(0x00, slot);
      continue;
    }
    if (type !== 0x10) continue;
    if (usage > 0 && !usageToSlot.has(usage)) {
      usageToSlot.set(usage, slot);
    } else if (usage === 0 && modMask > 0) {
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

const ALL_USAGE_TO_KEY_CODE: ReadonlyMap<number, string> = (() => {
  const map = new Map<number, string>();
  for (const layout of Object.values(GLW_LAYOUTS)) {
    for (const k of layout) {
      if (!map.has(k.hidUsage)) map.set(k.hidUsage, k.keyCode);
    }
  }
  return map;
})();

/**
 * Resolves a 3-byte factory key entry from a `0xA0` live travel report back to its
 * DOM/layout keyCode (e.g. [0x10, 0x00, 0x1A] -> 'KeyW', [0xF0, 0xFF, 0x01] -> 'Fn').
 */
export function resolveKeyCodeFromFactoryEntry(
  entry: MchoseActionBytes,
  layout?: readonly PhysicalKeyDef[],
): string | null {
  const lookup = layout
    ? new Map(layout.map((k) => [k.hidUsage, k.keyCode]))
    : ALL_USAGE_TO_KEY_CODE;
  const [type, modMask, usage] = entry;
  if (type === 0xf0 && modMask === 0xff) {
    return lookup.get(0x00) ?? 'Fn';
  }
  if (type !== 0x10) return null;
  if (usage > 0) {
    return lookup.get(usage) ?? ALL_USAGE_TO_KEY_CODE.get(usage) ?? null;
  }
  if (modMask > 0) {
    for (let bit = 0; bit < 8; bit++) {
      if (modMask === 1 << bit) {
        return lookup.get(0xe0 + bit) ?? ALL_USAGE_TO_KEY_CODE.get(0xe0 + bit) ?? null;
      }
    }
  }
  return null;
}
