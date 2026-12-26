import type { DeviceProfileDefinition, MouseCapabilities } from '@pulsehid/hid-core';

export const REALTEK_0X3837_VENDOR_ID = 0x3837;
export const REALTEK_0X3837_CONFIG_USAGE_PAGE = 0xff01;
export const REALTEK_0X3837_CONFIG_USAGE = 0x0001;
export const REALTEK_0X3837_AUX_USAGE_PAGE = 0xff0b;

const A7_V2_PRO_CAPABILITIES: MouseCapabilities = {
  kind: 'mouse',
  dpiMin: 50,
  dpiMax: 26000,
  dpiStep: 50,
  maxDpiStages: 6,
  xyIndependentDpi: true,
  pollingRatesHz: [125, 500, 1000, 2000, 4000, 8000],
  lodOptionsMm: [1, 2],
  debounceMinMs: 0,
  debounceMaxMs: 20,
  supportsMotionSync: true,
  supportsRippleControl: true,
  supportsAngleSnapping: true,
  supportsSleepTimer: true,
  supportsBatteryRead: true,
  buttonCount: 6,
};

export const REALTEK_0X3837_DEVICES: readonly DeviceProfileDefinition[] = [
  {
    id: 'mchose-a7-v2-pro-dongle',
    displayName: 'MCHOSE A7 V2 Pro',
    vendorLabel: 'MCHOSE (RealTek 0x3837)',
    protocolId: 'realtek-0x3837-mouse',
    vendorId: REALTEK_0X3837_VENDOR_ID,
    productId: 0x100a,
    usagePage: REALTEK_0X3837_CONFIG_USAGE_PAGE,
    usage: REALTEK_0X3837_CONFIG_USAGE,
    connectionMode: 'dongle-2.4g',
    verificationTier: 'verified',
    verificationNote: '已在 macOS 物理真机实测通过（固件 5.42.2.4）',
    capabilities: A7_V2_PRO_CAPABILITIES,
    notes:
      'Empirically verified on macOS IOKit (VID 0x3837, PID 0x100A, innerPID 0x4018, fw 5.42.2.4, UsagePage 0xFF01 / Usage 0x0001).',
  },
  {
    id: 'mchose-a7-v2-pro-wired',
    displayName: 'MCHOSE A7 V2 Pro (Wired)',
    vendorLabel: 'MCHOSE (RealTek 0x3837)',
    protocolId: 'realtek-0x3837-mouse',
    vendorId: REALTEK_0X3837_VENDOR_ID,
    productId: 0x4018,
    usagePage: REALTEK_0X3837_CONFIG_USAGE_PAGE,
    usage: REALTEK_0X3837_CONFIG_USAGE,
    connectionMode: 'wired',
    verificationTier: 'family',
    verificationNote: '同族 RealTek 0x3837 有线模式（来自 innerPID 0x4018，待有线真机回归）',
    capabilities: A7_V2_PRO_CAPABILITIES,
    notes:
      'Wired USB mode PID reported by innerPID=0x4018 in 0x11/0x06 status response; will be verified on wired plug-in.',
  },
];
