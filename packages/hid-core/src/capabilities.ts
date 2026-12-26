export type DeviceKind = 'mouse' | 'mechanical-keyboard' | 'hall-effect-keyboard';

export type VerificationTier = 'verified' | 'family' | 'experimental';

export type WirelessLinkState = 'wired' | 'online' | 'sleeping' | 'bluetooth' | 'unknown';

export type HallEffectLayoutId = 'ace60' | 'ace60-iso' | 'ace68' | 'ace75' | 'tkl87' | 'k99';

export type MchoseActionBytes = [number, number, number];

export type SocdPriority = 0 | 1 | 2 | 3;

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
  supportsGlassMode?: boolean;
  powerModes?: string[];
  supportsAngleTuning?: boolean;
  maxProfiles?: number;
  supportsSleepTimer: boolean;
  supportsBatteryRead: boolean;
  buttonCount: number;
}

export interface MouseConfigState {
  profileIndex: number;
  profileCount?: number;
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
  glassMode?: boolean;
  powerMode?: string;
  angleTuning?: number;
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
    glassMode?: boolean;
    powerMode?: string;
    angleTuning?: number;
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
  /** Optional horizontal spacing gap (in key units) rendered before this key. */
  gapBeforeU?: number;
  switchType: number;
  /** Firmware glw keyMode: 0 = Rapid Trigger off, 1 = Rapid Trigger on, 2 = Continuous Rapid Trigger */
  mode: 0 | 1 | 2;
  /** Byte 1 high nibble (bits 4..7): hardware SOCD priority (0=lastInput, 1=firstKey, 2=secondKey, 3=cancel). */
  priority?: SocdPriority;
  actuationMm: number;
  rapidTriggerEnabled: boolean;
  rtPressMm: number;
  rtReleaseMm: number;
  continuousRt: boolean;
  topDeadZoneMm: number;
  bottomDeadZoneMm: number;
  pressPrecision?: number;
  releasePrecision?: number;
  /** Preserved upper bits 5..7 of byte 3 in the 8-byte trigger record. */
  spareBits?: number;
}

export interface HallEffectCapabilities {
  kind: 'hall-effect-keyboard';
  layoutName: string;
  layoutId?: HallEffectLayoutId;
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
  supportsSideLight?: boolean;
  supportsMouseMacro?: boolean;
  macroMemoryBytes?: 4096 | 8192;
  precisionOptionsMm?: number[];
  supportsBatteryRead: boolean;
}

export interface SocdPairConfig {
  id: string;
  keyA: string;
  keyB: string;
  mode: 'last-input' | 'neutral' | 'first-priority' | 'second-priority';
}

export interface DksActionSlot {
  action: MchoseActionBytes;
  /** Phase hold spans [downStart(0..4), downEnd(0..3), upStart(0..2), upEnd(0..1)] */
  zones: [number, number, number, number];
}

export interface DksBinding {
  matrixIndex: number;
  keyCode: string;
  label: string;
  slot: number;
  /** Four trigger depths in mm (0.1..4.0mm): [shallowDown, bottom, liftFromBottom, shallowUp] */
  pointsMm: [number, number, number, number];
  actions: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot];
}

export interface ModTapBinding {
  matrixIndex: number;
  keyCode: string;
  label: string;
  slot: number;
  /** Hold threshold in ms (10..2550ms, 10ms steps) */
  holdMs: number;
  tapAction: MchoseActionBytes;
  holdAction: MchoseActionBytes;
}

export interface ToggleBinding {
  matrixIndex: number;
  keyCode: string;
  label: string;
  slot: number;
  targetAction: MchoseActionBytes;
}

export type KeyPairBindingKind = 'socd' | 'rs' | 'lt';

export interface KeyPairBinding {
  kind: KeyPairBindingKind;
  keyAMatrix: number;
  keyBMatrix: number;
  keyACode: string;
  keyBCode: string;
  keyALabel: string;
  keyBLabel: string;
  slotA: number;
  slotB: number;
  actionA: MchoseActionBytes;
  actionB: MchoseActionBytes;
  socdPriority?: SocdPriority;
}

export interface HallEffectAdvancedState {
  dks: DksBinding[];
  modTap: ModTapBinding[];
  toggle: ToggleBinding[];
  pairs: KeyPairBinding[];
  usedDksSlots: number[];
  usedMtSlots: number[];
  usedToggleSlots: number[];
  rawDksTable?: number[];
  rawMtTable?: number[];
  rawToggleTable?: number[];
}

export interface OnboardMacroStep {
  kind: 'key' | 'mouse';
  /** HID usage (0x04..0xE7) for key, or button mask (1=L, 2=R, 4=M, 8=Back, 16=Fwd) for mouse */
  code: number;
  down: boolean;
  /** Delay after this step in ms (0..65535; <5ms stored as no-delay 4ms) */
  delayMs: number;
}

/** 0 = Repeat while held, 1 = Play once, 255 = Toggle repeat until pressed again */
export type OnboardMacroMode = 0 | 1 | 255;

export interface OnboardMacroSlot {
  index: number;
  mode: OnboardMacroMode;
  steps: OnboardMacroStep[];
}

export interface KeyboardSideLightingState {
  /** 0=Flow, 1=RainbowCycle, 2=Breath, 3=Constant On, 4=Off */
  effectId: number;
  /** 0..100 */
  brightness: number;
  /** 0..4 (firmware stores 4 - speed) */
  speed: number;
  usePresetColor: boolean;
  colorHex: string;
}

export interface KeyboardLightingState {
  /** 0..22 = built-in effects (0 = Custom Per-Key), 255 = Off */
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
  /** Optional side light-box state (FuncConfig bytes 24..31) */
  sideLight?: KeyboardSideLightingState;
}

export interface KeymapEntry {
  matrixIndex: number;
  keyCode: string;
  /** Raw 3-byte hardware key entry [type, modMask, hidUsage] */
  rawBytes: MchoseActionBytes;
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
  /** Persistent per-key RGB hex colors keyed by matrixIndex (0..127) */
  perKeyRgb: Record<number, string>;
  rawKeyColorsBlock?: number[];
  keymapBase: KeymapEntry[];
  keymapFn: KeymapEntry[];
  factoryKeymapBytes?: number[];
  rawSettingsBlock?: number[];
  socdPairs: SocdPairConfig[];
  advanced: HallEffectAdvancedState;
  macros: OnboardMacroSlot[];
  macroMemoryBytes: 4096 | 8192;
  keys: HallEffectKeyConfig[];
  battery?: BatteryStatus;
}

export interface HallEffectConfigBackupV1 {
  schemaVersion: 1 | 2;
  deviceId: string;
  deviceName: string;
  exportedAt: string;
  config: {
    activeProfile: number;
    macMode: boolean;
    pollingRateHz: number;
    globalDeadZone: number;
    socdPairs: SocdPairConfig[];
    perKeyRgb?: Record<number, string>;
    sideLight?: KeyboardSideLightingState;
    macros?: OnboardMacroSlot[];
    keys: Array<{
      keyCode: string;
      matrixIndex: number;
      mode: 0 | 1 | 2;
      priority?: SocdPriority;
      actuationMm: number;
      rapidTriggerEnabled: boolean;
      continuousRt?: boolean;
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
  /** Optional alternate usagePage/usage pair accepted by some firmware builds (e.g. 0xFF00:0x0001). */
  altUsagePage?: number;
  altUsage?: number;
  interfaceNumber?: number;
  connectionMode?: 'wired' | 'dongle-2.4g' | 'auto';
  verificationTier?: VerificationTier;
  verificationNote?: string;
  capabilities: DeviceCapabilities;
  notes?: string;
}
