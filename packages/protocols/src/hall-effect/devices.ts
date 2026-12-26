import type { HallEffectConfigState } from '@pulsehid/hid-core';
import { formatKeyEntryLabel } from '../mchose-0x41e4/codec.js';
import { ACE68_PHYSICAL_LAYOUT } from '../mchose-0x41e4/layout-ace68.js';

export function createDefaultHallEffectState(): HallEffectConfigState {
  const keymapBase = ACE68_PHYSICAL_LAYOUT.map((def) => {
    const rawBytes: [number, number, number] =
      def.hidUsage === 0
        ? [0xf0, 0xff, 0x01]
        : def.hidUsage >= 0xe0 && def.hidUsage <= 0xe7
          ? [0x10, 1 << (def.hidUsage - 0xe0), 0x00]
          : [0x10, 0x00, def.hidUsage];
    return {
      matrixIndex: def.defaultMatrixIndex,
      keyCode: def.keyCode,
      rawBytes,
      displayLabel: formatKeyEntryLabel(rawBytes),
      isModified: false,
    };
  });

  const keymapFn = ACE68_PHYSICAL_LAYOUT.map((def) => ({
    matrixIndex: def.defaultMatrixIndex,
    keyCode: def.keyCode,
    rawBytes: [0x00, 0x00, 0x00] as [number, number, number],
    displayLabel: '空/透传',
    isModified: false,
  }));

  return {
    firmwareVersion: '0x0116',
    buildDate: 'Demo',
    activeProfile: 0,
    profileCount: 4,
    profileOrder: [0, 1, 2, 3],
    macMode: true,
    pollingRateHz: 8000,
    globalDeadZone: 10,
    lighting: {
      effectId: 6,
      brightness: 75,
      speed: 2,
      direction: 0,
      usePresetColor: false,
      colorHex: '#3b82f6',
      sideLight: {
        effectId: 0,
        brightness: 80,
        speed: 2,
        usePresetColor: true,
        colorHex: '#3b82f6',
      },
    },
    perKeyRgb: {},
    keymapBase,
    keymapFn,
    socdPairs: [],
    advanced: {
      dks: [],
      modTap: [],
      toggle: [],
      pairs: [],
      usedDksSlots: [],
      usedMtSlots: [],
      usedToggleSlots: [],
    },
    macros: Array.from({ length: 16 }, (_, index) => ({
      index,
      mode: 1 as const,
      steps: [],
    })),
    macroMemoryBytes: 8192,
    keys: ACE68_PHYSICAL_LAYOUT.map((def) => {
      const isWasd = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(def.keyCode);
      return {
        keyCode: def.keyCode,
        label: def.label,
        hidUsage: def.hidUsage,
        matrixIndex: def.defaultMatrixIndex,
        row: def.row,
        widthU: def.widthU,
        switchType: 1,
        mode: isWasd ? 1 : 0,
        priority: 0,
        actuationMm: isWasd ? 0.3 : 1.2,
        rapidTriggerEnabled: isWasd,
        rtPressMm: 0.15,
        rtReleaseMm: 0.15,
        continuousRt: false,
        topDeadZoneMm: 0.1,
        bottomDeadZoneMm: 0.1,
      };
    }),
  };
}
