import type { DeviceProfileDefinition, HallEffectCapabilities } from '@pulsehid/hid-core';

export const MCHOSE_0X41E4_VENDOR_ID = 0x41e4;
export const MCHOSE_0X41E4_CONFIG_USAGE_PAGE = 0x0001;
export const MCHOSE_0X41E4_CONFIG_USAGE = 0x0000;

const ACE68_AIR_III_CAPABILITIES: HallEffectCapabilities = {
  kind: 'hall-effect-keyboard',
  layoutName: 'Ace 68 ANSI (68-Key)',
  keyCount: 68,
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
  supportsBatteryRead: false,
};

export const MCHOSE_0X41E4_KEYBOARDS: readonly DeviceProfileDefinition[] = [
  {
    id: 'mchose-ace68-air-iii',
    displayName: 'Ace 68 Air-III',
    vendorLabel: 'MCHOSE (0x41E4 Hall-Effect)',
    protocolId: 'mchose-0x41e4-hall-effect',
    vendorId: MCHOSE_0X41E4_VENDOR_ID,
    productId: 0x2132,
    usagePage: MCHOSE_0X41E4_CONFIG_USAGE_PAGE,
    usage: MCHOSE_0X41E4_CONFIG_USAGE,
    interfaceNumber: 1,
    connectionMode: 'wired',
    verificationTier: 'verified',
    verificationNote: '已在 macOS 物理真机实测通过（固件 0x0116 GL8KH-PRO，含 0xA0 实时行程流）',
    capabilities: ACE68_AIR_III_CAPABILITIES,
    notes:
      'Empirically probed on macOS IORegistry (VID 0x41E4, PID 0x2132, fw 0x0116, Interface 1 64B Interrupt OUT/IN).',
  },
];
