import type {
  DeviceProfileDefinition,
  HallEffectCapabilities,
  HallEffectLayoutId,
  VerificationTier,
} from '@pulsehid/hid-core';
import { getGlwLayout } from './layouts-glw.js';

export const MCHOSE_0X41E4_VENDOR_ID = 0x41e4;
export const MCHOSE_0X3837_VENDOR_ID = 0x3837;
export const MCHOSE_0X41E4_CONFIG_USAGE_PAGE = 0x0001;
export const MCHOSE_0X41E4_CONFIG_USAGE = 0x0000;
export const MCHOSE_GLW_ALT_USAGE_PAGE = 0xff00;
export const MCHOSE_GLW_ALT_USAGE = 0x0001;

interface GlwModelSpec {
  id: string;
  displayName: string;
  vendorId: number;
  productId: number;
  layoutId: HallEffectLayoutId;
  layoutName: string;
  precisionOptionsMm: number[];
  supportsSideLight?: boolean;
  supportsMouseMacro?: boolean;
  macroMemoryBytes?: 4096 | 8192;
  verificationTier?: VerificationTier;
  verificationNote?: string;
}

const LAYOUT_DISPLAY_NAMES: Record<HallEffectLayoutId, string> = {
  ace60: '60% ANSI (61-Key)',
  'ace60-iso': '60% ISO (62-Key)',
  ace68: '65% ANSI (68-Key)',
  ace75: '75% ANSI (82-Key)',
  tkl87: '87% TKL (87-Key)',
  k99: '98% Compact (99-Key)',
};

function buildGlwProfile(spec: GlwModelSpec): DeviceProfileDefinition {
  const layout = getGlwLayout(spec.layoutId);
  const tier = spec.verificationTier ?? 'family';
  const caps: HallEffectCapabilities = {
    kind: 'hall-effect-keyboard',
    layoutName: spec.layoutName,
    layoutId: spec.layoutId,
    keyCount: layout.length,
    actuationMinMm: 0.1,
    actuationMaxMm: 4.0,
    actuationStepMm: 0.05,
    rtMinMm: 0.05,
    rtMaxMm: 2.0,
    pollingRatesHz: [1000, 2000, 4000, 8000],
    maxProfiles: 4,
    supportsDks: true,
    supportsSocd: true,
    supportsModTap: true,
    supportsLiveTravel: true,
    supportsPerKeyRgb: true,
    supportsSideLight: spec.supportsSideLight ?? false,
    supportsMouseMacro: spec.supportsMouseMacro ?? false,
    macroMemoryBytes: spec.macroMemoryBytes ?? 8192,
    precisionOptionsMm: spec.precisionOptionsMm,
    supportsBatteryRead: false,
  };

  return {
    id: spec.id,
    displayName: spec.displayName,
    vendorLabel: `MCHOSE (${spec.vendorId === MCHOSE_0X41E4_VENDOR_ID ? '0x41E4' : '0x3837'} glw 磁轴)`,
    protocolId: 'mchose-0x41e4-hall-effect',
    vendorId: spec.vendorId,
    productId: spec.productId,
    usagePage: MCHOSE_0X41E4_CONFIG_USAGE_PAGE,
    usage: MCHOSE_0X41E4_CONFIG_USAGE,
    altUsagePage: MCHOSE_GLW_ALT_USAGE_PAGE,
    altUsage: MCHOSE_GLW_ALT_USAGE,
    interfaceNumber: 1,
    connectionMode: 'wired',
    verificationTier: tier,
    verificationNote:
      spec.verificationNote ??
      '基于 open-he-mchose/docs 核验的同家族 glw 协议（默认安全只读保护，解锁写入前自动导出 JSON 快照）',
    capabilities: caps,
    notes: `MCHOSE glw Hall-Effect family (VID 0x${spec.vendorId.toString(16).toUpperCase()}, PID 0x${spec.productId.toString(16).toUpperCase().padStart(4, '0')}).`,
  };
}

/**
 * Complete 30-model MCHOSE `glw` Hall-Effect keyboard catalog sourced from
 * `open-he-mchose/docs/data/devices.json` (CC BY-SA 4.0).
 *
 * - Tier 1 (`verified`): Ace 68 Air-III (0x41E4:0x2132), empirically verified on macOS.
 * - Tier 2 (`family`): Remaining 29 `glw` models, defaulting to Safe Read-Only protection.
 */
const GLW_MODEL_SPECS: readonly GlwModelSpec[] = [
  // Tier 1: Physically verified on macOS
  {
    id: 'mchose-ace68-air-iii',
    displayName: 'Ace 68 Air-III',
    vendorId: 0x41e4,
    productId: 0x2132,
    layoutId: 'ace68',
    layoutName: 'Ace 68 ANSI (68-Key)',
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
    verificationTier: 'verified',
    verificationNote: '已在 macOS 物理真机实测通过（固件 0x0116 GL8KH-PRO，含 0xA0 实时行程流与侧边灯箱）',
  },
  // Tier 2: Ace 60 family (60%)
  {
    id: 'mchose-ace60',
    displayName: 'Ace 60',
    vendorId: 0x41e4,
    productId: 0x2101,
    layoutId: 'ace60',
    layoutName: LAYOUT_DISPLAY_NAMES.ace60,
    precisionOptionsMm: [0.02],
    supportsMouseMacro: true,
    macroMemoryBytes: 4096,
  },
  {
    id: 'mchose-ace60-pro',
    displayName: 'Ace 60 Pro',
    vendorId: 0x41e4,
    productId: 0x2103,
    layoutId: 'ace60',
    layoutName: LAYOUT_DISPLAY_NAMES.ace60,
    precisionOptionsMm: [0.005, 0.01],
    supportsMouseMacro: true,
  },
  {
    id: 'mchose-ace60-pro-iso-fr',
    displayName: 'Ace 60 Pro ISO FR',
    vendorId: 0x3837,
    productId: 0x3040,
    layoutId: 'ace60-iso',
    layoutName: LAYOUT_DISPLAY_NAMES['ace60-iso'],
    precisionOptionsMm: [0.01],
    supportsMouseMacro: true,
  },
  {
    id: 'mchose-ace60-pro-nordic',
    displayName: 'Ace 60 Pro Nordic',
    vendorId: 0x3837,
    productId: 0x3002,
    layoutId: 'ace60-iso',
    layoutName: LAYOUT_DISPLAY_NAMES['ace60-iso'],
    precisionOptionsMm: [0.01],
    supportsMouseMacro: true,
  },
  {
    id: 'mchose-ace60x-esports',
    displayName: 'Ace 60X (电竞版)',
    vendorId: 0x41e4,
    productId: 0x2112,
    layoutId: 'ace60',
    layoutName: LAYOUT_DISPLAY_NAMES.ace60,
    precisionOptionsMm: [0.01],
    supportsMouseMacro: true,
  },
  {
    id: 'mchose-ace60x',
    displayName: 'Ace 60X',
    vendorId: 0x41e4,
    productId: 0x2126,
    layoutId: 'ace60',
    layoutName: LAYOUT_DISPLAY_NAMES.ace60,
    precisionOptionsMm: [0.01],
    supportsMouseMacro: true,
  },
  {
    id: 'mchose-god60',
    displayName: 'God 60',
    vendorId: 0x3837,
    productId: 0x3020,
    layoutId: 'ace60',
    layoutName: LAYOUT_DISPLAY_NAMES.ace60,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  // Tier 2: Ace 68 family (68-Key)
  {
    id: 'mchose-ace68-i',
    displayName: 'Ace 68',
    vendorId: 0x41e4,
    productId: 0x2114,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.01],
  },
  {
    id: 'mchose-ace68-lt',
    displayName: 'Ace 68 (LT)',
    vendorId: 0x41e4,
    productId: 0x2116,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.01],
  },
  {
    id: 'mchose-ace68-iii',
    displayName: 'Ace 68 III',
    vendorId: 0x3837,
    productId: 0x3003,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.001, 0.005, 0.01],
  },
  {
    id: 'mchose-ace68-air-ii',
    displayName: 'Ace 68 Air-II',
    vendorId: 0x41e4,
    productId: 0x2120,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-ace68-air-2',
    displayName: 'Ace 68 Air 2',
    vendorId: 0x3837,
    productId: 0x300a,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-ace68-gt',
    displayName: 'Ace 68 GT',
    vendorId: 0x3837,
    productId: 0x3007,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-ace68-turbo',
    displayName: 'Ace 68 Turbo',
    vendorId: 0x3837,
    productId: 0x3026,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-ace68-turbo-ii',
    displayName: 'Ace 68 Turbo II',
    vendorId: 0x3837,
    productId: 0x3028,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-ace68-v2',
    displayName: 'Ace 68 V2',
    vendorId: 0x3837,
    productId: 0x3024,
    layoutId: 'ace68',
    layoutName: LAYOUT_DISPLAY_NAMES.ace68,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: false,
  },
  // Tier 2: 75% family (Ace 75, Jet 75, G75 V2, GT 75, ZERO 75X)
  {
    id: 'mchose-ace75',
    displayName: 'Ace 75',
    vendorId: 0x3837,
    productId: 0x301d,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-ace75-pro',
    displayName: 'Ace 75 Pro',
    vendorId: 0x3837,
    productId: 0x303c,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-g75-v2',
    displayName: 'G75 V2',
    vendorId: 0x3837,
    productId: 0x2021,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.01],
  },
  {
    id: 'mchose-gt75',
    displayName: 'GT 75',
    vendorId: 0x3837,
    productId: 0x302d,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.001, 0.005, 0.01],
    supportsSideLight: true,
  },
  {
    id: 'mchose-jet75',
    displayName: 'Jet 75',
    vendorId: 0x41e4,
    productId: 0x2118,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.01],
    supportsMouseMacro: true,
  },
  {
    id: 'mchose-jet75-ii',
    displayName: 'Jet 75 II',
    vendorId: 0x41e4,
    productId: 0x211a,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.005, 0.01],
  },
  {
    id: 'mchose-jet75-iii',
    displayName: 'Jet 75 III',
    vendorId: 0x3837,
    productId: 0x3008,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.001, 0.005, 0.01],
  },
  {
    id: 'mchose-zero75x',
    displayName: 'ZERO 75X',
    vendorId: 0x41e4,
    productId: 0x211c,
    layoutId: 'ace75',
    layoutName: LAYOUT_DISPLAY_NAMES.ace75,
    precisionOptionsMm: [0.005, 0.01],
    supportsMouseMacro: true,
  },
  // Tier 2: 87% TKL family (Mix 87, G87 V2, K87S)
  {
    id: 'mchose-g87-v2',
    displayName: 'G87 V2',
    vendorId: 0x3837,
    productId: 0x2015,
    layoutId: 'tkl87',
    layoutName: LAYOUT_DISPLAY_NAMES.tkl87,
    precisionOptionsMm: [0.01],
    macroMemoryBytes: 4096,
  },
  {
    id: 'mchose-k87s',
    displayName: 'K87S',
    vendorId: 0x3837,
    productId: 0x200e,
    layoutId: 'tkl87',
    layoutName: LAYOUT_DISPLAY_NAMES.tkl87,
    precisionOptionsMm: [0.01],
    macroMemoryBytes: 4096,
  },
  {
    id: 'mchose-mix87',
    displayName: 'Mix 87',
    vendorId: 0x41e4,
    productId: 0x2122,
    layoutId: 'tkl87',
    layoutName: LAYOUT_DISPLAY_NAMES.tkl87,
    precisionOptionsMm: [0.005, 0.01],
  },
  {
    id: 'mchose-mix87-iii',
    displayName: 'Mix 87 III',
    vendorId: 0x3837,
    productId: 0x300d,
    layoutId: 'tkl87',
    layoutName: LAYOUT_DISPLAY_NAMES.tkl87,
    precisionOptionsMm: [0.001, 0.005, 0.01],
  },
  // Tier 2: 99% Compact family (K99 V3)
  {
    id: 'mchose-k99-v3',
    displayName: 'K99 V3',
    vendorId: 0x3837,
    productId: 0x2020,
    layoutId: 'k99',
    layoutName: LAYOUT_DISPLAY_NAMES.k99,
    precisionOptionsMm: [0.01],
    macroMemoryBytes: 4096,
  },
];

export const MCHOSE_0X41E4_KEYBOARDS: readonly DeviceProfileDefinition[] =
  GLW_MODEL_SPECS.map(buildGlwProfile);

/**
 * MCHOSE wireless models using the separate undocumented `qhw` protocol family.
 * Detected strictly to provide an explicit explanation + one-click Report My Device prompt.
 */
export interface UnsupportedQhwDevice {
  vendorId: number;
  productId: number;
  displayName: string;
  protocol: 'qhw';
  reason: string;
}

export const UNSUPPORTED_QHW_MCHOSE_DEVICES: readonly UnsupportedQhwDevice[] = [
  {
    vendorId: 0x3837,
    productId: 0x2025,
    displayName: 'MCHOSE G98 V3',
    protocol: 'qhw',
    reason: '该型号使用尚未完成社区逆向的迈从 qhw 无线协议，暂不可安全读写；欢迎点击「上报我的设备」协助抓包适配。',
  },
  {
    vendorId: 0x3837,
    productId: 0x2023,
    displayName: 'MCHOSE K87 V3',
    protocol: 'qhw',
    reason: '该型号使用尚未完成社区逆向的迈从 qhw 无线协议，暂不可安全读写；欢迎点击「上报我的设备」协助抓包适配。',
  },
];

export function findUnsupportedQhwDevice(
  vendorId: number,
  productId: number,
): UnsupportedQhwDevice | undefined {
  return UNSUPPORTED_QHW_MCHOSE_DEVICES.find(
    (d) => d.vendorId === vendorId && d.productId === productId,
  );
}
