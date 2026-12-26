import type {
  DeviceProfileDefinition,
  HidDeviceDescriptor,
  MouseCapabilities,
  VerificationTier,
} from '@pulsehid/hid-core';

export const MCHOSE_V3_VENDOR_ID = 0x3837;
export const MCHOSE_V3_CONFIG_USAGE_PAGE = 0xff01;
export const MCHOSE_V3_CONFIG_USAGE = 0x0001;
export const MCHOSE_V3_AUX_USAGE_PAGE = 0xff0b;
export const MCHOSE_V3_AUX_USAGE = 0x00c4;

export const MCHOSE_V3_RECEIVER_PIDS = {
  receiver: 0x1014,
  receiver1k: 0x1016,
  receiver8k: 0x1018,
} as const;

export const MCHOSE_V3_RECEIVER_PID_LIST: readonly number[] = Object.values(MCHOSE_V3_RECEIVER_PIDS);

export const MCHOSE_V3_POWER_MODES = ['Performance', 'eSports', 'Ultra'] as const;

export interface MchoseV3ModelSpec {
  id: string;
  name: string;
  wiredPid: number;
  dpiMax: number;
  lodOptionsMm: number[];
  maxPollingRateHz: 1000 | 8000;
  usesLiftOffCommand: boolean;
  verificationTier: VerificationTier;
  verificationNote: string;
}

const LOD_TWO = [1, 2];
const LOD_THREE = [0.7, 1, 2];
const LOD_FIVE = [0.7, 0.9, 1.2, 1.4, 1.7];

export const MCHOSE_V3_MODEL_SPECS: readonly MchoseV3ModelSpec[] = [
  {
    id: 'mchose-a7-v3-pro',
    name: 'A7 V3 Pro',
    wiredPid: 0x4031,
    dpiMax: 42000,
    lodOptionsMm: LOD_THREE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'verified',
    verificationNote: '已在 macOS 物理真机完整通过 0x4D 读写回归验证（PID 0x1018，固件 V17）',
  },
  {
    id: 'mchose-a7-v3-pro-plus',
    name: 'A7 V3 Pro+',
    wiredPid: 0x4032,
    dpiMax: 42000,
    lodOptionsMm: LOD_THREE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-a7-v3-ultra-plus',
    name: 'A7 V3 Ultra+',
    wiredPid: 0x4033,
    dpiMax: 50000,
    lodOptionsMm: LOD_FIVE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: true,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（50K DPI / 5 档 LOD；默认只读锁定）',
  },
  {
    id: 'mchose-a7-v3',
    name: 'A7 V3',
    wiredPid: 0x4030,
    dpiMax: 26000,
    lodOptionsMm: LOD_TWO,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-a5-v3-pro',
    name: 'A5 V3 Pro',
    wiredPid: 0x4035,
    dpiMax: 26000,
    lodOptionsMm: LOD_TWO,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-a5-v3-ultra-plus',
    name: 'A5 V3 Ultra+',
    wiredPid: 0x4026,
    dpiMax: 42000,
    lodOptionsMm: LOD_THREE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-a5-v3-ultra-plus-3955',
    name: 'A5 V3 Ultra+ (3955)',
    wiredPid: 0x4034,
    dpiMax: 50000,
    lodOptionsMm: LOD_FIVE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: true,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-k7-v2-pro-plus',
    name: 'K7 V2 Pro+',
    wiredPid: 0x4027,
    dpiMax: 42000,
    lodOptionsMm: LOD_THREE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-k7-v2-ultra-plus',
    name: 'K7 V2 Ultra+',
    wiredPid: 0x4028,
    dpiMax: 50000,
    lodOptionsMm: LOD_FIVE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: true,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-k5-pro',
    name: 'K5 Pro',
    wiredPid: 0x4037,
    dpiMax: 26000,
    lodOptionsMm: LOD_TWO,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-k5-ultra',
    name: 'K5 Ultra',
    wiredPid: 0x4038,
    dpiMax: 50000,
    lodOptionsMm: LOD_FIVE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: true,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-r7-ultra',
    name: 'R7 Ultra',
    wiredPid: 0x4036,
    dpiMax: 50000,
    lodOptionsMm: LOD_FIVE,
    maxPollingRateHz: 8000,
    usesLiftOffCommand: true,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-v7',
    name: 'V7',
    wiredPid: 0x402a,
    dpiMax: 26000,
    lodOptionsMm: LOD_TWO,
    maxPollingRateHz: 1000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
  {
    id: 'mchose-g3-v3',
    name: 'G3 V3',
    wiredPid: 0x4029,
    dpiMax: 12000,
    lodOptionsMm: LOD_TWO,
    maxPollingRateHz: 1000,
    usesLiftOffCommand: false,
    verificationTier: 'family',
    verificationNote: '同族 MCHOSE V3 0x4D 协议（默认只读锁定，解锁前自动备份快照）',
  },
];

export const MCHOSE_V3_ALL_PIDS: readonly number[] = [
  ...MCHOSE_V3_RECEIVER_PID_LIST,
  ...MCHOSE_V3_MODEL_SPECS.map((m) => m.wiredPid),
];

export function isMchoseV3ProductId(productId: number): boolean {
  return MCHOSE_V3_ALL_PIDS.includes(productId);
}

export function isMchoseV3ReceiverPid(productId: number): boolean {
  return MCHOSE_V3_RECEIVER_PID_LIST.includes(productId);
}

/**
 * Resolves exact V3 model spec.
 * Prefers USB product string (longest-name-first so "A7 V3 Pro+" is never swallowed by "A7 V3 Pro"),
 * because 0x0900 innerPid is a shared platform ID across multiple shells (e.g. A7 V3 Pro reports 0x4026).
 */
export function resolveMchoseV3ModelSpec(
  productName?: string | null,
  fallbackPid?: number | null,
): MchoseV3ModelSpec {
  const normalized = (productName ?? '').trim().toUpperCase();
  if (normalized) {
    const byName = [...MCHOSE_V3_MODEL_SPECS]
      .sort((a, b) => b.name.length - a.name.length)
      .find((spec) => normalized.includes(spec.name.toUpperCase()));
    if (byName) return byName;
  }
  if (fallbackPid !== undefined && fallbackPid !== null) {
    const byPid = MCHOSE_V3_MODEL_SPECS.find((spec) => spec.wiredPid === fallbackPid);
    if (byPid) return byPid;
  }
  // Safe conservative fallback (A7 V3 Pro 42K / 3-step LOD if 0x1018, else A7 V3 26K / 2-step)
  return fallbackPid === MCHOSE_V3_RECEIVER_PIDS.receiver8k
    ? MCHOSE_V3_MODEL_SPECS[0]!
    : MCHOSE_V3_MODEL_SPECS.find((m) => m.id === 'mchose-a7-v3')!;
}

export function buildMchoseV3Capabilities(spec: MchoseV3ModelSpec): MouseCapabilities {
  return {
    kind: 'mouse',
    dpiMin: 200,
    dpiMax: spec.dpiMax,
    dpiStep: 50,
    maxDpiStages: 6,
    xyIndependentDpi: false, // Enabled dynamically if firmware 0x0003 reports hasSeparateY === 1
    pollingRatesHz:
      spec.maxPollingRateHz === 8000 ? [125, 500, 1000, 2000, 4000, 8000] : [125, 500, 1000],
    lodOptionsMm: [...spec.lodOptionsMm],
    debounceMinMs: 0,
    debounceMaxMs: 20,
    supportsMotionSync: true,
    supportsRippleControl: true,
    supportsAngleSnapping: true,
    supportsGlassMode: true,
    powerModes: [...MCHOSE_V3_POWER_MODES],
    supportsAngleTuning: true,
    maxProfiles: 4,
    supportsSleepTimer: true,
    supportsBatteryRead: true,
    buttonCount: 6,
  };
}

export function buildMchoseV3ProfileForDescriptor(
  info: HidDeviceDescriptor,
): DeviceProfileDefinition | undefined {
  if (info.vendorId !== MCHOSE_V3_VENDOR_ID || !isMchoseV3ProductId(info.productId)) {
    return undefined;
  }
  const usageMatches =
    (info.usagePage === MCHOSE_V3_CONFIG_USAGE_PAGE && info.usage === MCHOSE_V3_CONFIG_USAGE) ||
    (info.usagePage === MCHOSE_V3_AUX_USAGE_PAGE && info.usage === MCHOSE_V3_AUX_USAGE);
  if (!usageMatches) {
    return undefined;
  }

  const isReceiver = isMchoseV3ReceiverPid(info.productId);
  const spec = resolveMchoseV3ModelSpec(info.productName, info.productId);
  const suffix = isReceiver ? 'dongle' : 'wired';

  return {
    id: `${spec.id}-${suffix}`,
    displayName: isReceiver ? `MCHOSE ${spec.name}` : `MCHOSE ${spec.name} (Wired)`,
    vendorLabel: 'MCHOSE (V3 0x4D 原生)',
    protocolId: 'mchose-v3-mouse',
    vendorId: MCHOSE_V3_VENDOR_ID,
    productId: info.productId,
    usagePage: MCHOSE_V3_CONFIG_USAGE_PAGE,
    usage: MCHOSE_V3_CONFIG_USAGE,
    altUsagePage: MCHOSE_V3_AUX_USAGE_PAGE,
    altUsage: MCHOSE_V3_AUX_USAGE,
    connectionMode: isReceiver ? 'dongle-2.4g' : 'wired',
    verificationTier: spec.verificationTier,
    verificationNote: spec.verificationNote,
    capabilities: buildMchoseV3Capabilities(spec),
    notes: `Native MCHOSE V3 0x4D mouse protocol (${spec.name}, PID 0x${info.productId.toString(16).toUpperCase().padStart(4, '0')}).`,
  };
}

/** Static catalog entries used to construct WebHID requestDevice filters for all 14 V3 mice + 3 receivers. */
export const MCHOSE_V3_MOUSE_DEVICES: readonly DeviceProfileDefinition[] = [
  ...MCHOSE_V3_RECEIVER_PID_LIST.map((pid): DeviceProfileDefinition => {
    const defaultSpec =
      pid === MCHOSE_V3_RECEIVER_PIDS.receiver8k
        ? MCHOSE_V3_MODEL_SPECS[0]!
        : MCHOSE_V3_MODEL_SPECS.find((m) => m.id === 'mchose-a7-v3')!;
    return {
      id: `mchose-v3-receiver-0x${pid.toString(16)}`,
      displayName: `MCHOSE ${defaultSpec.name}`,
      vendorLabel: 'MCHOSE (V3 0x4D 原生)',
      protocolId: 'mchose-v3-mouse',
      vendorId: MCHOSE_V3_VENDOR_ID,
      productId: pid,
      usagePage: MCHOSE_V3_CONFIG_USAGE_PAGE,
      usage: MCHOSE_V3_CONFIG_USAGE,
      altUsagePage: MCHOSE_V3_AUX_USAGE_PAGE,
      altUsage: MCHOSE_V3_AUX_USAGE,
      connectionMode: 'dongle-2.4g',
      verificationTier: defaultSpec.verificationTier,
      verificationNote: defaultSpec.verificationNote,
      capabilities: buildMchoseV3Capabilities(defaultSpec),
    };
  }),
  ...MCHOSE_V3_MODEL_SPECS.map((spec): DeviceProfileDefinition => ({
    id: `${spec.id}-wired`,
    displayName: `MCHOSE ${spec.name} (Wired)`,
    vendorLabel: 'MCHOSE (V3 0x4D 原生)',
    protocolId: 'mchose-v3-mouse',
    vendorId: MCHOSE_V3_VENDOR_ID,
    productId: spec.wiredPid,
    usagePage: MCHOSE_V3_CONFIG_USAGE_PAGE,
    usage: MCHOSE_V3_CONFIG_USAGE,
    altUsagePage: MCHOSE_V3_AUX_USAGE_PAGE,
    altUsage: MCHOSE_V3_AUX_USAGE,
    connectionMode: 'wired',
    verificationTier: spec.verificationTier,
    verificationNote: spec.verificationNote,
    capabilities: buildMchoseV3Capabilities(spec),
  })),
];
