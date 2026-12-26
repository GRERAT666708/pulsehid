import {
  ProtocolWriteBlockedError,
  type BatteryStatus,
  type DeviceProfileDefinition,
  type DpiStage,
  type HidDeviceHandle,
  type MouseButtonMapping,
  type MouseCapabilities,
  type MouseConfigBackupV1,
  type MouseConfigState,
  type MouseProtocolAdapter,
  type MouseSensorFlagsUpdate,
  type ProtocolSessionOptions,
  type VerificationTier,
  type WirelessLinkState,
} from '@pulsehid/hid-core';
import type { MouseStatus } from '@openmouse/protocol/drivers';

export interface OpenMouseClientLike {
  readonly device: unknown;
  open?(): Promise<void>;
  close?(): Promise<void>;
  readStatus?(live?: boolean): Promise<MouseStatus>;
  setPollingRate?(hz: number): Promise<unknown>;
  setDpi?(dpi: number, dpiY?: number): Promise<unknown>;
  setDpiStages?(stages: number[], activeIndex?: number): Promise<unknown>;
  setDpiStageCount?(count: number): Promise<unknown>;
  setActiveDpiStage?(index: number): Promise<unknown>;
  setDpiStageValue?(index: number, dpi: number, dpiY?: number): Promise<unknown>;
  setDpiStageColor?(index: number, color: string): Promise<unknown>;
  setLiftOffDistance?(lod: string): Promise<unknown>;
  setMotionSync?(enabled: boolean): Promise<unknown>;
  setRippleControl?(enabled: boolean): Promise<unknown>;
  setAngleSnapping?(enabled: boolean): Promise<unknown>;
  setGlassMode?(enabled: boolean): Promise<unknown>;
  setPowerMode?(mode: string): Promise<unknown>;
  setAngleTuning?(degrees: number): Promise<unknown>;
  setProfile?(oneBased: number): Promise<unknown>;
  setDebounce?(ms: number): Promise<unknown>;
  setDebounceMs?(ms: number): Promise<unknown>;
  setDebounceTime?(ms: number): Promise<unknown>;
  setSleepTimeout?(value: number): Promise<unknown>;
  getSleepOptions?(): number[];
  setButtonMapping?(button: string, action: string): Promise<unknown>;
  resetButtonMappings?(): Promise<unknown>;
}

const DEFAULT_STAGE_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];

function lodTextToMm(lod: MouseStatus['liftOffDistance'] | undefined): number {
  if (lod === 'Low') return 1;
  if (lod === 'High') return 2;
  return 1.5;
}

function mmToLodText(mm: number): 'Low' | 'Medium' | 'High' {
  if (mm <= 1) return 'Low';
  if (mm >= 2) return 'High';
  return 'Medium';
}

function mapBatteryFromStatus(status: MouseStatus): BatteryStatus | undefined {
  if (status.batteryPercent === null || status.batteryPercent === undefined) {
    return undefined;
  }
  const charging =
    status.batteryState === 'Charging' || status.batteryState === 'Charging slowly';
  const linkState: WirelessLinkState =
    status.connectionType === 'Wired'
      ? 'wired'
      : status.connectionType === 'Wireless'
        ? 'online'
        : 'unknown';
  return {
    percent: Math.max(0, Math.min(100, Math.round(status.batteryPercent))),
    charging,
    linkState,
    source: 'hid',
    updatedAt: Date.now(),
  };
}

export function deriveCapabilitiesFromOpenMouse(
  client: OpenMouseClientLike,
  status?: MouseStatus,
): MouseCapabilities {
  const ui = status?.ui;
  const pollingRates =
    status?.supportedPollingRates && status.supportedPollingRates.length > 0
      ? [...status.supportedPollingRates]
      : status?.pollingRateHz
        ? [status.pollingRateHz]
        : [125, 250, 500, 1000];

  const lodOptions =
    status?.supportedLiftOffDistances && status.supportedLiftOffDistances.length > 0
      ? status.supportedLiftOffDistances.map((l) => lodTextToMm(l))
      : status?.liftOffDistance != null && typeof client.setLiftOffDistance === 'function'
        ? [1, 2]
        : [];

  const stageCount = Math.max(
    1,
    status?.dpiStoredStages?.length ?? status?.dpiStages?.length ?? 5,
  );
  const buttonEntries = status?.buttonMappings ? Object.keys(status.buttonMappings) : [];

  const stageEditor = (ui as { dpiStageEditor?: { minDpi?: number; maxDpi?: number; stepDpi?: number; maxStages?: number } } | undefined)?.dpiStageEditor;
  const dpiMin = stageEditor?.minDpi ?? 50;
  const dpiMax = stageEditor?.maxDpi ?? 30000;
  const dpiStep = stageEditor?.stepDpi ?? 50;

  return {
    kind: 'mouse',
    dpiMin,
    dpiMax,
    dpiStep,
    maxDpiStages: Math.min(8, Math.max(stageEditor?.maxStages ?? stageCount, 1)),
    xyIndependentDpi: Boolean(status?.supportsSeparateDpiAxes),
    pollingRatesHz: ui?.hidePollingCard ? [] : pollingRates,
    lodOptionsMm: lodOptions,
    debounceMinMs: 0,
    debounceMaxMs:
      status?.debounceMs !== undefined && status?.debounceMs !== null ? 20 : 0,
    supportsMotionSync:
      !ui?.hideProcessingCard &&
      !ui?.hideMotionSync &&
      status?.motionSync !== undefined &&
      status?.motionSync !== null,
    supportsRippleControl:
      !ui?.hideProcessingCard &&
      !ui?.hideRippleControl &&
      status?.rippleControl !== undefined &&
      status?.rippleControl !== null,
    supportsAngleSnapping:
      !ui?.hideProcessingCard &&
      !ui?.hideAngleSnapping &&
      status?.angleSnapping !== undefined &&
      status?.angleSnapping !== null,
    supportsSleepTimer:
      !ui?.hideSleepCard &&
      status?.sleepTimeout !== undefined &&
      status?.sleepTimeout !== null,
    supportsBatteryRead: status?.batteryPercent !== undefined && status?.batteryPercent !== null,
    buttonCount: buttonEntries.length,
  };
}

export function mapOpenMouseStatusToConfig(status: MouseStatus): MouseConfigState {
  const rawStages =
    status.dpiStages && status.dpiStages.length > 0
      ? status.dpiStages
      : [status.dpi > 0 ? status.dpi : 800];
  const rawStagesY = status.dpiStagesY ?? [];
  const rawColors = status.dpiStageColors ?? [];

  const dpiStages: DpiStage[] = rawStages.map((dpiX, index) => ({
    index,
    dpiX,
    dpiY: rawStagesY[index] ?? (index === (status.activeDpiStage ?? 0) && status.dpiY ? status.dpiY : dpiX),
    colorHex: rawColors[index] ?? DEFAULT_STAGE_COLORS[index % DEFAULT_STAGE_COLORS.length],
  }));

  const activeDpiStage = Math.max(
    0,
    Math.min(dpiStages.length - 1, status.activeDpiStage ?? 0),
  );
  const pollingRateHz = status.pollingRateHz > 0 ? status.pollingRateHz : 1000;

  const buttons: MouseButtonMapping[] = status.buttonMappings
    ? Object.entries(status.buttonMappings).map(([name, action], index) => ({
        index,
        name,
        actionKind: 'key-combo',
        rawType: 0,
        rawValue: 0,
        label: action,
      }))
    : [];

  const extraTelemetry: Record<string, string> = {
    协议引擎: 'OpenMouse Bridge (@openmouse/protocol)',
    品牌归属: status.brand,
    连接方式: status.connectionDetail ?? status.connectionType ?? 'USB / 2.4G',
  };
  if (status.ui?.family) {
    extraTelemetry['协议族'] = status.ui.family;
  }
  if (status.firmware && status.firmware.length > 0) {
    extraTelemetry['固件信息'] = status.firmware.join(' · ');
  }
  if (status.deviceMode) {
    extraTelemetry['工作模式'] = status.deviceMode;
  }
  if (status.batteryVoltageMv) {
    extraTelemetry['电池电压'] = `${status.batteryVoltageMv} mV`;
  }
  if (status.powerMode) {
    extraTelemetry['性能档位'] = status.powerMode;
  }

  const rawSleep = status.sleepTimeout ?? 0;
  // OpenMouse drivers report sleepTimeout in seconds (e.g. 60, 180, 300, 1800) while legacy ones use minutes
  const sleepMinutes = rawSleep >= 60 ? Math.round(rawSleep / 60) : rawSleep;

  return {
    profileIndex: status.activeProfile ?? 0,
    activeDpiStage,
    wiredDpiStage: activeDpiStage,
    wirelessDpiStage: activeDpiStage,
    dpiStageCount: dpiStages.length,
    dpiStages,
    wiredPollingRateHz: status.pollingRateWiredHz ?? pollingRateHz,
    wirelessPollingRateHz: status.pollingRateWirelessHz ?? pollingRateHz,
    pollingRateHz,
    lodMm: lodTextToMm(status.liftOffDistance),
    debounceMs: status.debounceMs ?? 0,
    motionSync: Boolean(status.motionSync),
    rippleControl: Boolean(status.rippleControl),
    angleSnapping: Boolean(status.angleSnapping),
    sleepMinutes,
    buttons,
    battery: mapBatteryFromStatus(status),
    firmwareVersion: status.firmware?.[0] ?? undefined,
    extraTelemetry,
  };
}

export class OpenMouseBridgedMouseAdapter implements MouseProtocolAdapter {
  public readonly protocolId: string;
  public profile: DeviceProfileDefinition;
  private readonly client: OpenMouseClientLike;
  private lastStatus: MouseStatus | null = null;

  constructor(
    client: OpenMouseClientLike,
    info: HidDeviceHandle['info'],
    brand: string,
    tier: VerificationTier = 'experimental',
  ) {
    this.client = client;
    this.protocolId = `openmouse-mouse-${brand.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    this.profile = {
      id: `${this.protocolId}-${info.vendorId.toString(16)}-${info.productId.toString(16)}`,
      displayName: info.productName || `${brand} Mouse`,
      vendorLabel: `${brand} (OpenMouse Bridge)`,
      protocolId: this.protocolId,
      vendorId: info.vendorId,
      productId: info.productId,
      usagePage: info.usagePage,
      usage: info.usage,
      interfaceNumber: info.interfaceNumber,
      connectionMode: 'auto',
      verificationTier: tier,
      verificationNote:
        tier === 'family'
          ? '来自 @openmouse/protocol 社区已测协议族；首次解锁写入前将自动保存快照。'
          : '来自 @openmouse/protocol 实验性多品牌支持；默认只读保护，解锁前建议先保存快照。',
      capabilities: deriveCapabilitiesFromOpenMouse(client),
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
      summary: `[OpenMouse Bridge] ${summary}`,
    });
  }

  async readFirmwareVersion(
    _handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<string> {
    if (!this.lastStatus && this.client.readStatus) {
      this.lastStatus = await this.client.readStatus(true);
    }
    const fw = this.lastStatus?.firmware?.[0] ?? 'Unknown';
    this.logInfo(`Firmware: ${fw}`, opts);
    return fw;
  }

  async readBattery(
    _handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<BatteryStatus> {
    if (this.client.readStatus) {
      this.lastStatus = await this.client.readStatus(true);
    }
    const mapped = this.lastStatus ? mapBatteryFromStatus(this.lastStatus) : undefined;
    this.logInfo(`Battery: ${mapped ? `${mapped.percent}%` : 'N/A'}`, opts);
    return (
      mapped ?? {
        percent: 0,
        charging: false,
        linkState: 'unknown',
        source: 'hid',
        updatedAt: Date.now(),
      }
    );
  }

  async readConfig(
    _handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseConfigState> {
    if (!this.client.readStatus) {
      throw new Error('该桥接驱动未提供 readStatus 读取接口');
    }
    if (this.client.open) {
      await this.client.open();
    }
    const status = await this.client.readStatus(true);
    this.lastStatus = status;

    const verifiedTier: VerificationTier =
      status.ui?.valuesVerified === true ? 'family' : 'experimental';
    this.profile = {
      ...this.profile,
      displayName: status.name || this.profile.displayName,
      vendorLabel: `${status.brand} (OpenMouse Bridge)`,
      verificationTier: verifiedTier,
      capabilities: deriveCapabilitiesFromOpenMouse(this.client, status),
    };

    const config = mapOpenMouseStatusToConfig(status);
    this.logInfo(
      `Read status ok: ${status.brand} ${status.name} · ${config.dpiStages[config.activeDpiStage]?.dpiX ?? status.dpi} DPI · ${config.pollingRateHz} Hz`,
      opts,
    );
    return config;
  }

  async setPollingRate(
    _handle: HidDeviceHandle,
    wiredHz: number,
    wirelessHz: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setPollingRate', opts);
    if (!this.client.setPollingRate) {
      throw new Error(`${this.profile.displayName} 暂不支持写入回报率`);
    }
    const target =
      this.lastStatus?.connectionType === 'Wired' ? wiredHz : wirelessHz || wiredHz;
    await this.client.setPollingRate(target);
    this.logInfo(`Set polling rate -> ${target} Hz`, opts);
  }

  async setDpiConfig(
    _handle: HidDeviceHandle,
    config: Pick<
      MouseConfigState,
      'wiredDpiStage' | 'wirelessDpiStage' | 'dpiStageCount' | 'dpiStages' | 'rawReservedByte'
    >,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setDpiConfig', opts);
    const activeIdx = Math.max(
      0,
      Math.min(config.dpiStages.length - 1, config.wirelessDpiStage),
    );
    const activeStage = config.dpiStages[activeIdx] ?? config.dpiStages[0];

    if (this.client.setDpiStages) {
      const stageValues = config.dpiStages.slice(0, config.dpiStageCount).map((s) => s.dpiX);
      await this.client.setDpiStages(stageValues, activeIdx);
    } else {
      if (this.client.setDpiStageCount) {
        await this.client.setDpiStageCount(config.dpiStageCount);
      }
      if (this.client.setDpiStageValue) {
        for (let i = 0; i < Math.min(config.dpiStageCount, config.dpiStages.length); i++) {
          const st = config.dpiStages[i]!;
          await this.client.setDpiStageValue(i, st.dpiX, st.dpiY);
        }
      }
      if (this.client.setActiveDpiStage) {
        await this.client.setActiveDpiStage(activeIdx);
      } else if (this.client.setDpi && activeStage) {
        await this.client.setDpi(activeStage.dpiX, activeStage.dpiY);
      } else {
        throw new Error(`${this.profile.displayName} 暂不支持写入 DPI 配置`);
      }
    }

    this.logInfo(
      `Applied DPI config (active=#${activeIdx + 1}, ${activeStage?.dpiX ?? 0} DPI)`,
      opts,
    );
  }

  async setSensorFlags(
    _handle: HidDeviceHandle,
    flags: MouseSensorFlagsUpdate,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setSensorFlags', opts);
    const ops: string[] = [];
    if (this.client.setLiftOffDistance && this.profile.capabilities.kind === 'mouse' && this.profile.capabilities.lodOptionsMm.length > 0) {
      try {
        await this.client.setLiftOffDistance(mmToLodText(flags.lodMm));
      } catch {
        await this.client.setLiftOffDistance(`${flags.lodMm} mm`);
      }
      ops.push(`LOD=${flags.lodMm}mm`);
    }
    if (this.client.setMotionSync && this.profile.capabilities.kind === 'mouse' && this.profile.capabilities.supportsMotionSync) {
      await this.client.setMotionSync(flags.motionSync);
      ops.push(`MotionSync=${flags.motionSync}`);
    }
    if (this.client.setRippleControl && this.profile.capabilities.kind === 'mouse' && this.profile.capabilities.supportsRippleControl) {
      await this.client.setRippleControl(flags.rippleControl);
      ops.push(`Ripple=${flags.rippleControl}`);
    }
    if (this.client.setAngleSnapping && this.profile.capabilities.kind === 'mouse' && this.profile.capabilities.supportsAngleSnapping) {
      await this.client.setAngleSnapping(flags.angleSnapping);
      ops.push(`AngleSnap=${flags.angleSnapping}`);
    }
    if (ops.length === 0) {
      throw new Error(`${this.profile.displayName} 暂不支持写入传感器高级开关`);
    }
    this.logInfo(`Updated sensor flags: ${ops.join(', ')}`, opts);
  }

  async setDebounce(
    _handle: HidDeviceHandle,
    ms: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setDebounce', opts);
    if (this.client.setDebounce) {
      await this.client.setDebounce(ms);
    } else if (this.client.setDebounceMs) {
      await this.client.setDebounceMs(ms);
    } else if (this.client.setDebounceTime) {
      await this.client.setDebounceTime(ms);
    } else {
      throw new Error(`${this.profile.displayName} 暂不支持写入按键防抖`);
    }
    this.logInfo(`Set debounce -> ${ms} ms`, opts);
  }

  async setSleepMinutes(
    _handle: HidDeviceHandle,
    minutes: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setSleepMinutes', opts);
    if (!this.client.setSleepTimeout) {
      throw new Error(`${this.profile.displayName} 暂不支持写入自动休眠时间`);
    }
    const optsList = this.client.getSleepOptions?.() ?? [];
    const expectsSeconds =
      optsList.some((v) => v >= 60) || (this.lastStatus?.sleepTimeout ?? 0) >= 60;
    await this.client.setSleepTimeout(expectsSeconds ? minutes * 60 : minutes);
    this.logInfo(`Set sleep timeout -> ${minutes} min`, opts);
  }

  async setProfile(
    _handle: HidDeviceHandle,
    profileIndex: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setProfile', opts);
    if (!this.client.setProfile) {
      throw new Error(`${this.profile.displayName} 暂不支持切换板载 Profile`);
    }
    await this.client.setProfile(profileIndex + 1);
    this.logInfo(`Switched profile -> ${profileIndex + 1}`, opts);
  }

  async setButtonMapping(
    _handle: HidDeviceHandle,
    buttonIndex: number,
    mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
    allButtons: MouseButtonMapping[],
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setButtonMapping', opts);
    const btnName = allButtons[buttonIndex]?.name;
    if (!this.client.setButtonMapping || !btnName) {
      throw new Error(`${this.profile.displayName} 暂不支持通过通用面板改键`);
    }
    await this.client.setButtonMapping(btnName, mapping.label);
    this.logInfo(`Remapped button "${btnName}" -> "${mapping.label}"`, opts);
  }

  async resetDefaultButtons(
    handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseButtonMapping[]> {
    this.assertWritable('resetDefaultButtons', opts);
    if (!this.client.resetButtonMappings) {
      throw new Error(`${this.profile.displayName} 暂不支持一键恢复默认按键`);
    }
    await this.client.resetButtonMappings();
    const refreshed = await this.readConfig(handle, opts);
    return refreshed.buttons;
  }

  exportBackup(config: MouseConfigState): MouseConfigBackupV1 {
    return {
      schemaVersion: 1,
      deviceId: this.profile.id,
      deviceName: this.profile.displayName,
      exportedAt: new Date().toISOString(),
      config: {
        activeDpiStage: config.activeDpiStage,
        dpiStageCount: config.dpiStageCount,
        dpiStages: config.dpiStages.map((s) => ({ dpiX: s.dpiX, dpiY: s.dpiY })),
        wiredPollingRateHz: config.wiredPollingRateHz,
        wirelessPollingRateHz: config.wirelessPollingRateHz,
        lodMm: config.lodMm,
        debounceMs: config.debounceMs,
        motionSync: config.motionSync,
        rippleControl: config.rippleControl,
        angleSnapping: config.angleSnapping,
        sleepMinutes: config.sleepMinutes,
      },
    };
  }

  async applyBackup(
    handle: HidDeviceHandle,
    backup: MouseConfigBackupV1,
    currentConfig: MouseConfigState,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseConfigState> {
    this.assertWritable('applyBackup', opts);
    const stages: DpiStage[] = backup.config.dpiStages.map((s, idx) => ({
      index: idx,
      dpiX: s.dpiX,
      dpiY: s.dpiY,
      colorHex: currentConfig.dpiStages[idx]?.colorHex ?? DEFAULT_STAGE_COLORS[idx % DEFAULT_STAGE_COLORS.length],
    }));

    if (this.client.setDpiStages || this.client.setDpi || this.client.setActiveDpiStage) {
      await this.setDpiConfig(
        handle,
        {
          wiredDpiStage: backup.config.activeDpiStage,
          wirelessDpiStage: backup.config.activeDpiStage,
          dpiStageCount: backup.config.dpiStageCount,
          dpiStages: stages,
        },
        opts,
      );
    }
    if (this.client.setPollingRate) {
      await this.setPollingRate(
        handle,
        backup.config.wiredPollingRateHz,
        backup.config.wirelessPollingRateHz,
        opts,
      );
    }
    return this.readConfig(handle, opts);
  }
}
