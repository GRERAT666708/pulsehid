export type DeviceKind = 'mouse' | 'mechanical-keyboard' | 'hall-effect-keyboard';

export type VerificationTier = 'verified' | 'family' | 'experimental';

export type WirelessLinkState = 'wired' | 'online' | 'sleeping' | 'bluetooth' | 'unknown';

export interface BatteryStatus {
  percent: number;
  charging: boolean;
  linkState: WirelessLinkState;
  source: 'hid' | 'bluetooth-standard' | 'mock';
  updatedAt: number;
}

export interface DpiStage {
  index: number;
  dpiX: number;
  dpiY: number;
  colorHex?: string;
}

export type MouseButtonActionKind =
  | 'default'
  | 'left-click'
  | 'right-click'
  | 'middle-click'
  | 'back'
  | 'forward'
  | 'dpi-cycle'
  | 'key-combo'
  | 'disabled';

export interface MouseButtonMapping {
  /** Physical button index 0..5 (0=Left, 1=Right, 2=Middle, 3=Back, 4=Forward, 5=DPI) */
  index: number;
  name: string;
  actionKind: MouseButtonActionKind;
  /** Raw 4-bit type nibble stored in 0x12 0x67 / 0x12 0x52 */
  rawType: number;
  /** Raw 24-bit value stored in 0x12 0x67 / 0x12 0x52 */
  rawValue: number;
  label: string;
}

export interface MouseCapabilities {
  kind: 'mouse';
  dpiMin: number;
  dpiMax: number;
  dpiStep: number;
  maxDpiStages: number;
  xyIndependentDpi: boolean;
  pollingRatesHz: number[];
  lodOptionsMm: number[];
  debounceMinMs: number;
  debounceMaxMs: number;
  supportsMotionSync: boolean;
  supportsRippleControl: boolean;
  supportsAngleSnapping: boolean;
  supportsSleepTimer: boolean;
  supportsBatteryRead: boolean;
  buttonCount: number;
}

export interface MouseConfigState {
  profileIndex: number;
  activeDpiStage: number;
  wiredDpiStage: number;
  wirelessDpiStage: number;
  dpiStageCount: number;
  dpiStages: DpiStage[];
  wiredPollingRateHz: number;
  wirelessPollingRateHz: number;
  pollingRateHz: number;
  lodMm: number;
  debounceMs: number;
  motionSync: boolean;
  rippleControl: boolean;
  angleSnapping: boolean;
  sleepMinutes: number;
  buttons: MouseButtonMapping[];
  /** Raw mouse-owned reserved byte (offset 4 in 0x12 0x67) preserved across writes. */
  rawReservedByte?: number;
  /** Raw sensor byte (offset 18 in 0x12 0x67) preserved across read-modify-write. */
  rawSensorByte?: number;
  battery?: BatteryStatus;
  firmwareVersion?: string;
  innerPid?: number;
  /** Optional read-only extra metadata exposed by multi-brand bridged drivers. */
  extraTelemetry?: Record<string, string>;
}

export interface MouseConfigBackupV1 {
  schemaVersion: 1;
  deviceId: string;
  deviceName: string;
  exportedAt: string;
  config: {
    activeDpiStage: number;
    dpiStageCount: number;
    dpiStages: Array<{ dpiX: number; dpiY: number }>;
    wiredPollingRateHz: number;
    wirelessPollingRateHz: number;
    lodMm: number;
    debounceMs: number;
    motionSync: boolean;
    rippleControl: boolean;
    angleSnapping: boolean;
    sleepMinutes: number;
  };
}

export interface HallEffectKeyConfig {
  keyCode: string;
  label: string;
  hidUsage: number;
  matrixIndex: number;
  row: number;
  widthU: number;
  switchType: number;
  /** 0 = quick trigger off, 1 = actuation only, 2 = actuation + rapid trigger */
  mode: 0 | 1 | 2;
  actuationMm: number;
  rapidTriggerEnabled: boolean;
  rtPressMm: number;
  rtReleaseMm: number;
  continuousRt: boolean;
  topDeadZoneMm: number;
  bottomDeadZoneMm: number;
}

export interface HallEffectCapabilities {
  kind: 'hall-effect-keyboard';
  layoutName: string;
  keyCount: number;
  actuationMinMm: number;
  actuationMaxMm: number;
  actuationStepMm: number;
  rtMinMm: number;
  rtMaxMm: number;
  pollingRatesHz: number[];
  maxProfiles: number;
  supportsDks: boolean;
  supportsSocd: boolean;
  supportsModTap: boolean;
  supportsLiveTravel: boolean;
  supportsPerKeyRgb: boolean;
  supportsBatteryRead: boolean;
}

export interface SocdPairConfig {
  id: string;
  keyA: string;
  keyB: string;
  mode: 'last-input' | 'neutral' | 'first-priority';
}

export interface KeyboardLightingState {
  /** 0..22 = built-in effects, 255 = Off */
  effectId: number;
  /** 0..100 */
  brightness: number;
  /** 0..4 (higher = faster; wire byte 10 stores 4 - speed) */
  speed: number;
  /** 0 or 1 */
  direction: number;
  /** true = preset palette, false = custom RGB color */
  usePresetColor: boolean;
  /** Hex string e.g. "#3b82f6" */
  colorHex: string;
}

export interface KeymapEntry {
  matrixIndex: number;
  keyCode: string;
  /** Raw 3-byte hardware key entry [type, modMask, hidUsage] */
  rawBytes: [number, number, number];
  /** Human-readable label for current mapping */
  displayLabel: string;
  isModified: boolean;
}

export interface JointSceneConfig {
  id: string;
  name: string;
  icon: string;
  mouseDpiStage: number;
  keyboardProfileIndex: number;
}

export interface HallEffectConfigState {
  firmwareVersion?: string;
  buildDate?: string;
  activeProfile: number;
  profileCount: number;
  profileOrder: number[];
  macMode: boolean;
  pollingRateHz: number;
  globalDeadZone: number;
  lighting: KeyboardLightingState;
  keymapBase: KeymapEntry[];
  keymapFn: KeymapEntry[];
  factoryKeymapBytes?: number[];
  rawSettingsBlock?: number[];
  socdPairs: SocdPairConfig[];
  keys: HallEffectKeyConfig[];
  battery?: BatteryStatus;
}

export interface HallEffectConfigBackupV1 {
  schemaVersion: 1;
  deviceId: string;
  deviceName: string;
  exportedAt: string;
  config: {
    activeProfile: number;
    macMode: boolean;
    pollingRateHz: number;
    globalDeadZone: number;
    socdPairs: SocdPairConfig[];
    keys: Array<{
      keyCode: string;
      matrixIndex: number;
      mode: 0 | 1 | 2;
      actuationMm: number;
      rapidTriggerEnabled: boolean;
      rtPressMm: number;
      rtReleaseMm: number;
      topDeadZoneMm: number;
      bottomDeadZoneMm: number;
    }>;
  };
}

export type DeviceCapabilities = MouseCapabilities | HallEffectCapabilities;

export interface DeviceProfileDefinition {
  id: string;
  displayName: string;
  vendorLabel: string;
  protocolId: string;
  vendorId: number;
  productId: number;
  usagePage: number;
  usage?: number;
  interfaceNumber?: number;
  connectionMode?: 'wired' | 'dongle-2.4g' | 'auto';
  verificationTier?: VerificationTier;
  verificationNote?: string;
  capabilities: DeviceCapabilities;
  notes?: string;
}
