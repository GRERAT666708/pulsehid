import {
  ProtocolWriteBlockedError,
  type BatteryStatus,
  type DeviceProfileDefinition,
  type HidDeviceHandle,
  type ProtocolSessionOptions,
  type VerificationTier,
} from '@pulsehid/hid-core';
import type { KeyboardStatus } from '@openmouse/keyboard-protocol/drivers';

export interface OpenMouseKeyboardClientLike {
  readonly device: unknown;
  open?(): Promise<void>;
  close?(): Promise<void>;
  readStatus?(): Promise<KeyboardStatus>;
  setPollingRate?(hz: number): Promise<unknown>;
  setBrightness?(value: number): Promise<unknown>;
  setLightingEffect?(id: string): Promise<unknown>;
  setActiveProfile?(slot: number): Promise<unknown>;
}

export interface BridgedKeyboardState {
  brand: string;
  name: string;
  connectionType: 'Wired' | 'Wireless' | 'Unknown';
  connectionDetail: string;
  firmware: string[];
  firmwareVersion: string | null;
  layout: string | null;
  activeProfile: number | null;
  profileCount: number | null;
  profileNames: Array<string | null>;
  pollingRateHz: number | null;
  supportedPollingRates: number[];
  battery?: BatteryStatus;
  brightness: { value: number; min: number; max: number } | null;
  lightingEffect: string | null;
  lightingEffects: Array<{ id: string; label: string }>;
  hallEffectSummary: Record<string, string>;
  capabilities: {
    canSetPollingRate: boolean;
    canSetBrightness: boolean;
    canSetLightingEffect: boolean;
    canSetActiveProfile: boolean;
  };
  statusNote?: string;
}

export function mapOpenMouseKeyboardStatus(
  client: OpenMouseKeyboardClientLike,
  status: KeyboardStatus,
): BridgedKeyboardState {
  const battery: BatteryStatus | undefined =
    status.batteryPercent !== undefined && status.batteryPercent !== null
      ? {
          percent: Math.max(0, Math.min(100, Math.round(status.batteryPercent))),
          charging: status.batteryState === 'Charging',
          linkState:
            status.connectionType === 'Wired'
              ? 'wired'
              : status.connectionType === 'Wireless'
                ? 'online'
                : 'unknown',
          source: 'hid',
          updatedAt: Date.now(),
        }
      : undefined;

  const hallEffectSummary: Record<string, string> = {};
  if (status.analogProfile?.actuationMm != null) {
    hallEffectSummary['当前全局触发行程'] = `${status.analogProfile.actuationMm.toFixed(2)} mm`;
  }
  if (status.keychron) {
    hallEffectSummary['Keychron HE 矩阵'] = `${status.keychron.rows}×${status.keychron.cols}`;
    if (status.keychron.snapTapCount != null) {
      hallEffectSummary['Snap Tap 槽位'] = `${status.keychron.snapTapCount}`;
    }
  }
  if (status.via) {
    hallEffectSummary['VIA 协议版本'] = `v${status.via.protocolVersion}`;
    if (status.via.layerCount != null) {
      hallEffectSummary['支持层数'] = `${status.via.layerCount} 层`;
    }
  }
  if (status.kochi) {
    hallEffectSummary['系统模式'] = String(status.kochi.systemMode);
  }
  if (status.ui?.family) {
    hallEffectSummary['驱动协议族'] = status.ui.family;
  }

  return {
    brand: status.brand,
    name: status.name,
    connectionType: status.connectionType,
    connectionDetail: status.connectionDetail,
    firmware: [...(status.firmware ?? [])],
    firmwareVersion: status.firmwareVersion,
    layout: status.layout,
    activeProfile: status.activeProfile,
    profileCount: status.profileCount,
    profileNames: [...(status.profileNames ?? [])],
    pollingRateHz: status.pollingRateHz ?? null,
    supportedPollingRates: [...(status.supportedPollingRates ?? [])],
    battery,
    brightness: status.brightness ? { ...status.brightness } : null,
    lightingEffect: status.lightingEffect ?? null,
    lightingEffects: (status.lightingEffects ?? []).map((e) => ({ id: e.id, label: e.label })),
    hallEffectSummary,
    capabilities: {
      canSetPollingRate: typeof client.setPollingRate === 'function',
      canSetBrightness: typeof client.setBrightness === 'function',
      canSetLightingEffect: typeof client.setLightingEffect === 'function',
      canSetActiveProfile: typeof client.setActiveProfile === 'function',
    },
    statusNote: status.ui?.statusNote,
  };
}

export class OpenMouseBridgedKeyboardAdapter {
  public readonly protocolId: string;
  public profile: DeviceProfileDefinition;
  private readonly client: OpenMouseKeyboardClientLike;

  constructor(
    client: OpenMouseKeyboardClientLike,
    info: HidDeviceHandle['info'],
    brand: string,
    tier: VerificationTier = 'experimental',
  ) {
    this.client = client;
    this.protocolId = `openmouse-kb-${brand.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    this.profile = {
      id: `${this.protocolId}-${info.vendorId.toString(16)}-${info.productId.toString(16)}`,
      displayName: info.productName || `${brand} Keyboard`,
      vendorLabel: `${brand} (OpenMouse Keyboard Bridge)`,
      protocolId: this.protocolId,
      vendorId: info.vendorId,
      productId: info.productId,
      usagePage: info.usagePage,
      usage: info.usage,
      interfaceNumber: info.interfaceNumber,
      connectionMode: 'auto',
      verificationTier: tier,
      verificationNote:
        '来自 @openmouse/keyboard-protocol 多品牌键盘协议桥接；默认只读保护，解锁前建议确认当前配置。',
      capabilities: {
        kind: 'hall-effect-keyboard',
        layoutName: `${brand} Keyboard`,
        keyCount: 0,
        actuationMinMm: 0.1,
        actuationMaxMm: 4.0,
        actuationStepMm: 0.1,
        rtMinMm: 0.1,
        rtMaxMm: 2.0,
        pollingRatesHz: [1000],
        maxProfiles: 4,
        supportsDks: false,
        supportsSocd: false,
        supportsModTap: false,
        supportsLiveTravel: false,
        supportsPerKeyRgb: false,
        supportsBatteryRead: false,
      },
    };
  }

  private assertWritable(commandName: string, opts?: ProtocolSessionOptions): void {
    if (opts?.readOnly) {
      throw new ProtocolWriteBlockedError(commandName);
    }
  }

  private logInfo(summary: string, opts?: ProtocolSessionOptions): void {
    opts?.onLog?.({
      timestamp: Date.now(),
      direction: 'info',
      reportId: 0,
      rawHex: '',
      summary: `[OpenMouse KB Bridge] ${summary}`,
    });
  }

  async readStatus(opts?: ProtocolSessionOptions): Promise<BridgedKeyboardState> {
    if (!this.client.readStatus) {
      throw new Error('该键盘桥接驱动未提供 readStatus 读取接口');
    }
    if (this.client.open) {
      await this.client.open();
    }
    const raw = await this.client.readStatus();
    const mapped = mapOpenMouseKeyboardStatus(this.client, raw);
    this.profile = {
      ...this.profile,
      displayName: mapped.name || this.profile.displayName,
      vendorLabel: `${mapped.brand} (OpenMouse Bridge)`,
    };
    this.logInfo(
      `Read keyboard status: ${mapped.brand} ${mapped.name}${mapped.pollingRateHz ? ` · ${mapped.pollingRateHz} Hz` : ''}`,
      opts,
    );
    return mapped;
  }

  async setPollingRate(hz: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setPollingRate', opts);
    if (!this.client.setPollingRate) {
      throw new Error(`${this.profile.displayName} 暂不支持写入回报率`);
    }
    await this.client.setPollingRate(hz);
    this.logInfo(`Set keyboard polling rate -> ${hz} Hz`, opts);
  }

  async setBrightness(value: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setBrightness', opts);
    if (!this.client.setBrightness) {
      throw new Error(`${this.profile.displayName} 暂不支持调节亮度`);
    }
    await this.client.setBrightness(value);
    this.logInfo(`Set keyboard brightness -> ${value}`, opts);
  }

  async setLightingEffect(effectId: string, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setLightingEffect', opts);
    if (!this.client.setLightingEffect) {
      throw new Error(`${this.profile.displayName} 暂不支持切换灯效`);
    }
    await this.client.setLightingEffect(effectId);
    this.logInfo(`Set keyboard lighting effect -> ${effectId}`, opts);
  }

  async setActiveProfile(slot: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setActiveProfile', opts);
    if (!this.client.setActiveProfile) {
      throw new Error(`${this.profile.displayName} 暂不支持切换板载 Profile`);
    }
    await this.client.setActiveProfile(slot);
    this.logInfo(`Switch keyboard profile -> #${slot + 1}`, opts);
  }
}
