import {
  formatBytes,
  ProtocolRangeError,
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
  type WirelessLinkState,
} from '@pulsehid/hid-core';
import {
  CMD_V3_READ_BUTTONS,
  CMD_V3_READ_DEVICE_INFO,
  CMD_V3_READ_DPI,
  CMD_V3_READ_LIFTOFF,
  CMD_V3_READ_SETTINGS,
  CMD_V3_READ_VERSION,
  CMD_V3_WRITE_BUTTONS,
  CMD_V3_WRITE_DPI,
  CMD_V3_WRITE_LIFTOFF,
  CMD_V3_WRITE_SETTINGS,
  decodeV3DeviceInfo,
  decodeV3DpiTable,
  decodeV3RawButtons,
  decodeV3Reply,
  decodeV3Sensor,
  decodeV3Settings,
  encodeV3Body,
  encodeV3DpiTable,
  encodeV3RawButtonsAtSlot,
  encodeV3Sensor,
  encodeV3Settings,
  getV3FactoryWireButton,
  MCHOSE_V3_REPORT_ID,
  uiMappingToV3WireButton,
  V3_DPI_MIN,
  V3_DPI_STAGES,
  V3_DPI_STEP,
  V3_UI_TO_WIRE_BUTTON_SLOT,
  v3WireButtonsToUiMappings,
  type V3DpiTable,
  type V3RawButtonAssignment,
  type V3SettingsBlock,
} from './codec.js';
import {
  buildMchoseV3Capabilities,
  isMchoseV3ReceiverPid,
  MCHOSE_V3_POWER_MODES,
  resolveMchoseV3ModelSpec,
  type MchoseV3ModelSpec,
} from './devices.js';

const DEFAULT_STAGE_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];
const REPLY_TIMEOUT_MS = 1500;
const READ_ATTEMPTS = 3;
const BUSY_MAX_RETRIES = 2;
const BUSY_DELAY_MS = 30;
const WRITE_SETTLE_MS = 80;

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MchoseV3MouseProtocol implements MouseProtocolAdapter {
  public readonly protocolId = 'mchose-v3-mouse';
  public profile: DeviceProfileDefinition;
  private spec: MchoseV3ModelSpec;
  private caps: MouseCapabilities;
  private txQueue: Promise<unknown> = Promise.resolve();

  constructor(profile: DeviceProfileDefinition) {
    if (profile.capabilities.kind !== 'mouse') {
      throw new Error(`Profile ${profile.id} is not a mouse profile.`);
    }
    this.profile = profile;
    this.spec = resolveMchoseV3ModelSpec(profile.displayName, profile.productId);
    this.caps = profile.capabilities;
  }

  private assertWritable(commandName: string, opts?: ProtocolSessionOptions): void {
    if (opts?.readOnly) {
      throw new ProtocolWriteBlockedError(commandName);
    }
  }

  private isWired(handle: HidDeviceHandle): boolean {
    return !isMchoseV3ReceiverPid(handle.info.productId);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.txQueue.then(fn, fn);
    this.txQueue = next.catch(() => undefined);
    return next;
  }

  private async attemptOnce(
    handle: HidDeviceHandle,
    command: number,
    body: Uint8Array,
    timeoutMs: number,
  ): Promise<{ kind: 'payload'; payload: Uint8Array } | { kind: 'busy' } | { kind: 'rejected' } | { kind: 'timeout' }> {
    handle.setNumberedReports?.(true);
    return new Promise((resolve) => {
      let settled = false;
      let unsub: (() => void) | null = null;
      const done = (
        res:
          | { kind: 'payload'; payload: Uint8Array }
          | { kind: 'busy' }
          | { kind: 'rejected' }
          | { kind: 'timeout' },
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsub?.();
        resolve(res);
      };

      const timer = setTimeout(() => done({ kind: 'timeout' }), timeoutMs);
      unsub = handle.onInputReport((reportId, data) => {
        if (reportId !== 0 && reportId !== MCHOSE_V3_REPORT_ID) return;
        const decoded = decodeV3Reply(data, command);
        if (!decoded) return;
        if (decoded.kind === 'payload') done({ kind: 'payload', payload: decoded.payload });
        else if (decoded.kind === 'busy') done({ kind: 'busy' });
        else if (decoded.kind === 'rejected') done({ kind: 'rejected' });
      });

      handle.sendOutputReport(MCHOSE_V3_REPORT_ID, body).catch(() => done({ kind: 'timeout' }));
    });
  }

  private async request(
    handle: HidDeviceHandle,
    command: number,
    data: readonly number[],
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<Uint8Array | null> {
    return this.enqueue(async () => {
      const body = encodeV3Body(command, data);
      const timeoutMs = opts?.pacingDelayMs === 0 ? 300 : REPLY_TIMEOUT_MS;
      opts?.onLog?.({
        timestamp: Date.now(),
        direction: 'tx-output',
        reportId: MCHOSE_V3_REPORT_ID,
        rawHex: formatBytes(body.subarray(0, 16)),
        summary: `${summary} (0x${command.toString(16).toUpperCase().padStart(4, '0')})`,
      });

      let busyCount = 0;
      for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
        const res = await this.attemptOnce(handle, command, body, timeoutMs);
        if (res.kind === 'payload') {
          opts?.onLog?.({
            timestamp: Date.now(),
            direction: 'rx-input',
            reportId: MCHOSE_V3_REPORT_ID,
            rawHex: formatBytes(res.payload.subarray(0, 16)),
            summary: `${summary} ok (${res.payload.length}B)`,
          });
          return res.payload;
        }
        if (res.kind === 'rejected') {
          return null;
        }
        if (res.kind === 'busy') {
          busyCount++;
          if (busyCount >= BUSY_MAX_RETRIES) return null;
          await sleepMs(opts?.pacingDelayMs === 0 ? 0 : BUSY_DELAY_MS);
          attempt--;
        }
      }
      return null;
    });
  }

  private async sendWrite(
    handle: HidDeviceHandle,
    command: number,
    data: readonly number[],
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    await this.enqueue(async () => {
      handle.setNumberedReports?.(true);
      const body = encodeV3Body(command, data);
      opts?.onLog?.({
        timestamp: Date.now(),
        direction: 'tx-output',
        reportId: MCHOSE_V3_REPORT_ID,
        rawHex: formatBytes(body.subarray(0, 18)),
        summary: `${summary} (0x${command.toString(16).toUpperCase().padStart(4, '0')})`,
      });
      await handle.sendOutputReport(MCHOSE_V3_REPORT_ID, body);
      const settleMs = opts?.pacingDelayMs === 0 ? 0 : WRITE_SETTLE_MS;
      await sleepMs(settleMs);
    });
  }

  private async readSettingsBlock(
    handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<V3SettingsBlock> {
    const raw = await this.request(handle, CMD_V3_READ_SETTINGS, [], 'Read V3 Settings', opts);
    const decoded = raw ? decodeV3Settings(raw) : null;
    if (!decoded) {
      throw new Error('未能读取 MCHOSE V3 鼠标设置（请确认鼠标已唤醒并开启开关）');
    }
    return decoded;
  }

  private async readDpiBlock(
    handle: HidDeviceHandle,
    profileIndex: number,
    axis = 0,
    opts?: ProtocolSessionOptions,
  ): Promise<V3DpiTable> {
    const raw = await this.request(
      handle,
      CMD_V3_READ_DPI,
      [profileIndex, axis],
      `Read V3 DPI P${profileIndex + 1} axis=${axis}`,
      opts,
    );
    const decoded = raw ? decodeV3DpiTable(raw) : null;
    if (!decoded) {
      throw new Error('未能读取 MCHOSE V3 DPI 档位表');
    }
    return decoded;
  }

  private async readRawButtonBlock(
    handle: HidDeviceHandle,
    profileIndex: number,
    opts?: ProtocolSessionOptions,
  ): Promise<V3RawButtonAssignment[]> {
    const raw = await this.request(
      handle,
      CMD_V3_READ_BUTTONS,
      [profileIndex, 0x00, 0x06],
      `Read V3 Buttons P${profileIndex + 1}`,
      opts,
    );
    const decoded = raw ? decodeV3RawButtons(raw) : null;
    if (!decoded) {
      throw new Error('未能读取 MCHOSE V3 按键映射表');
    }
    return decoded;
  }

  private async updateSettingsBlock(
    handle: HidDeviceHandle,
    mutate: (next: V3SettingsBlock) => void,
    summary: string,
    opts?: ProtocolSessionOptions,
  ): Promise<V3SettingsBlock> {
    const before = await this.readSettingsBlock(handle, opts);
    const next: V3SettingsBlock = { ...before, extra: [...before.extra] };
    mutate(next);
    await this.sendWrite(handle, CMD_V3_WRITE_SETTINGS, encodeV3Settings(next), summary, opts);
    return this.readSettingsBlock(handle, opts);
  }

  async readFirmwareVersion(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<string> {
    const raw = await this.request(handle, CMD_V3_READ_VERSION, [0x00], 'Read V3 Firmware Version', opts);
    if (!raw || raw.length < 2) return 'unknown';
    const hex = `${raw[0]!.toString(16).padStart(2, '0')}${raw[1]!.toString(16).padStart(2, '0')}`;
    const trimmed = hex.replace(/^0+/, '');
    return trimmed ? `V${trimmed.toUpperCase()}` : 'V0';
  }

  async readBattery(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<BatteryStatus> {
    const raw = await this.request(handle, CMD_V3_READ_DEVICE_INFO, [], 'Read V3 Device Info & Battery', opts);
    const info = raw ? decodeV3DeviceInfo(raw) : null;
    if (!info) {
      return {
        percent: 0,
        charging: false,
        linkState: 'unknown',
        source: 'hid',
        updatedAt: Date.now(),
      };
    }
    const wired = this.isWired(handle);
    const linkState: WirelessLinkState = wired
      ? 'wired'
      : info.connectStatus > 0
        ? 'online'
        : 'sleeping';
    return {
      percent: info.batteryPercent,
      charging: info.chargeStatus !== 0,
      linkState,
      source: 'hid',
      updatedAt: Date.now(),
    };
  }

  async readConfig(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<MouseConfigState> {
    const infoRaw = await this.request(handle, CMD_V3_READ_DEVICE_INFO, [], 'Read V3 Device Info', opts);
    const info = infoRaw ? decodeV3DeviceInfo(infoRaw) : null;

    this.spec = resolveMchoseV3ModelSpec(handle.info.productName || this.profile.displayName, info?.innerProductId ?? handle.info.productId);
    const baseCaps = buildMchoseV3Capabilities(this.spec);

    const firmwareVersion = await this.readFirmwareVersion(handle, opts);
    const settings = await this.readSettingsBlock(handle, opts);
    const dpiX = await this.readDpiBlock(handle, settings.profileIndex, 0, opts);
    const dpiY = dpiX.hasSeparateY
      ? await this.readDpiBlock(handle, settings.profileIndex, 1, opts).catch(() => null)
      : null;
    const rawButtons = await this.readRawButtonBlock(handle, settings.profileIndex, opts);

    let lodIndex = decodeV3Sensor(settings.sensor).liftOffIndex;
    if (this.spec.usesLiftOffCommand) {
      const lodRaw = await this.request(
        handle,
        CMD_V3_READ_LIFTOFF,
        [settings.profileIndex],
        'Read V3 Lift-Off Distance',
        opts,
      );
      if (lodRaw && lodRaw.length >= 1) {
        lodIndex = lodRaw[0]!;
      }
    }

    const sensor = decodeV3Sensor(settings.sensor);
    const rates = baseCaps.pollingRatesHz;
    const wiredPollingRateHz = rates[settings.wiredRateOption] ?? 1000;
    const wirelessPollingRateHz = rates[settings.wirelessRateOption] ?? 1000;
    const wired = this.isWired(handle);
    const lodMm =
      this.spec.lodOptionsMm[lodIndex] ?? this.spec.lodOptionsMm[0] ?? 1;

    this.caps = {
      ...baseCaps,
      xyIndependentDpi: Boolean(dpiX.hasSeparateY && dpiY),
      // Physical A7 V3 Pro fw V17 exposes 3 writable profiles (0..2); profile 3 returns error [01]
      maxProfiles: Math.min(3, info?.profileCount ?? 3),
    };
    this.profile = {
      ...this.profile,
      displayName: wired ? `MCHOSE ${this.spec.name} (Wired)` : `MCHOSE ${this.spec.name}`,
      verificationTier: this.spec.verificationTier,
      verificationNote: this.spec.verificationNote,
      capabilities: this.caps,
    };

    const dpiStages: DpiStage[] = dpiX.stages.map((xVal, idx) => ({
      index: idx,
      dpiX: xVal || 800,
      dpiY: dpiY?.stages[idx] || xVal || 800,
      colorHex: DEFAULT_STAGE_COLORS[idx % DEFAULT_STAGE_COLORS.length],
    }));

    const battery: BatteryStatus | undefined = info
      ? {
          percent: info.batteryPercent,
          charging: info.chargeStatus !== 0,
          linkState: wired ? 'wired' : info.connectStatus > 0 ? 'online' : 'sleeping',
          source: 'hid',
          updatedAt: Date.now(),
        }
      : undefined;

    return {
      profileIndex: settings.profileIndex,
      profileCount: Math.min(3, info?.profileCount ?? 3),
      activeDpiStage: dpiX.activeStage,
      wiredDpiStage: dpiX.activeStage,
      wirelessDpiStage: dpiX.activeStage,
      dpiStageCount: dpiX.stageCount,
      dpiStages,
      wiredPollingRateHz,
      wirelessPollingRateHz,
      pollingRateHz: wired ? wiredPollingRateHz : wirelessPollingRateHz,
      lodMm,
      debounceMs: settings.leftDebounceMs,
      motionSync: sensor.motionSync,
      rippleControl: sensor.rippleControl,
      angleSnapping: sensor.angleSnapping,
      glassMode: sensor.glassMode,
      powerMode: sensor.powerMode,
      angleTuning: settings.angleTuning,
      sleepMinutes: settings.sleepMinutes,
      buttons: v3WireButtonsToUiMappings(rawButtons),
      rawSensorByte: settings.sensor,
      battery,
      firmwareVersion: firmwareVersion === 'unknown' ? undefined : firmwareVersion,
      innerPid: info?.innerProductId,
    };
  }

  async setPollingRate(
    handle: HidDeviceHandle,
    wiredHz: number,
    wirelessHz: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setPollingRate', opts);
    const rates = this.caps.pollingRatesHz;
    const wiredIdx = rates.indexOf(wiredHz);
    const wirelessIdx = rates.indexOf(wirelessHz);
    if (wiredIdx < 0) {
      throw new ProtocolRangeError('wiredPollingRateHz', wiredHz, rates.join(', '));
    }
    if (wirelessIdx < 0) {
      throw new ProtocolRangeError('wirelessPollingRateHz', wirelessHz, rates.join(', '));
    }
    const wired = this.isWired(handle);
    const after = await this.updateSettingsBlock(
      handle,
      (s) => {
        if (wired) s.wiredRateOption = wiredIdx;
        else s.wirelessRateOption = wirelessIdx;
      },
      `Set V3 Polling Rate (${wired ? wiredHz : wirelessHz}Hz)`,
      opts,
    );
    const applied = wired ? after.wiredRateOption : after.wirelessRateOption;
    const expected = wired ? wiredIdx : wirelessIdx;
    if (applied !== expected) {
      throw new Error(`鼠标未接受回报率 ${wired ? wiredHz : wirelessHz} Hz`);
    }
  }

  async setDpiConfig(
    handle: HidDeviceHandle,
    config: Pick<
      MouseConfigState,
      'wiredDpiStage' | 'wirelessDpiStage' | 'dpiStageCount' | 'dpiStages' | 'rawReservedByte'
    >,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setDpiConfig', opts);
    if (
      !Number.isInteger(config.dpiStageCount) ||
      config.dpiStageCount < 1 ||
      config.dpiStageCount > V3_DPI_STAGES
    ) {
      throw new ProtocolRangeError('dpiStageCount', config.dpiStageCount, `1..${V3_DPI_STAGES}`);
    }
    const activeStage = Math.max(0, Math.min(config.dpiStageCount - 1, config.wirelessDpiStage));
    if (config.dpiStages.length !== V3_DPI_STAGES) {
      throw new ProtocolRangeError('dpiStages.length', config.dpiStages.length, `${V3_DPI_STAGES}`);
    }

    const stagesX: number[] = [];
    const stagesY: number[] = [];
    let hasDifferentY = false;
    for (const st of config.dpiStages) {
      if (st.dpiX < V3_DPI_MIN || st.dpiX > this.caps.dpiMax || st.dpiX % V3_DPI_STEP !== 0) {
        throw new ProtocolRangeError(
          `dpiX[${st.index}]`,
          st.dpiX,
          `${V3_DPI_MIN}..${this.caps.dpiMax} step ${V3_DPI_STEP}`,
        );
      }
      const dpiY = st.dpiY ?? st.dpiX;
      if (dpiY < V3_DPI_MIN || dpiY > this.caps.dpiMax || dpiY % V3_DPI_STEP !== 0) {
        throw new ProtocolRangeError(
          `dpiY[${st.index}]`,
          dpiY,
          `${V3_DPI_MIN}..${this.caps.dpiMax} step ${V3_DPI_STEP}`,
        );
      }
      if (dpiY !== st.dpiX) hasDifferentY = true;
      stagesX.push(st.dpiX);
      stagesY.push(dpiY);
    }

    const settings = await this.readSettingsBlock(handle, opts);
    const currentDpi = await this.readDpiBlock(handle, settings.profileIndex, 0, opts);
    const useSeparateY = currentDpi.hasSeparateY || (this.caps.xyIndependentDpi && hasDifferentY);
    const nextTableX: V3DpiTable = {
      profileIndex: settings.profileIndex,
      axis: 0,
      stageCount: config.dpiStageCount,
      activeStage,
      hasSeparateY: useSeparateY,
      stages: stagesX,
    };

    await this.sendWrite(
      handle,
      CMD_V3_WRITE_DPI,
      encodeV3DpiTable(nextTableX),
      `Write V3 DPI X Table (stage=${activeStage + 1}/${config.dpiStageCount}, ${stagesX[activeStage]} DPI)`,
      opts,
    );
    const confirmedX = await this.readDpiBlock(handle, settings.profileIndex, 0, opts);
    if (confirmedX.activeStage !== activeStage || confirmedX.stageCount !== config.dpiStageCount) {
      throw new Error('鼠标未确认新的 DPI 档位表');
    }

    if (useSeparateY) {
      const nextTableY: V3DpiTable = {
        profileIndex: settings.profileIndex,
        axis: 1,
        stageCount: config.dpiStageCount,
        activeStage,
        hasSeparateY: true,
        stages: stagesY,
      };
      await this.sendWrite(
        handle,
        CMD_V3_WRITE_DPI,
        encodeV3DpiTable(nextTableY),
        `Write V3 DPI Y Table (stage=${activeStage + 1}/${config.dpiStageCount}, ${stagesY[activeStage]} DPI)`,
        opts,
      );
      const confirmedY = await this.readDpiBlock(handle, settings.profileIndex, 1, opts).catch(() => null);
      if (confirmedY && confirmedY.stages[activeStage] !== stagesY[activeStage]) {
        throw new Error('鼠标未确认新的独立 Y 轴 DPI 档位表');
      }
    }
  }

  async setSensorFlags(
    handle: HidDeviceHandle,
    flags: MouseSensorFlagsUpdate,
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setSensorFlags', opts);
    const lodIndex = this.spec.lodOptionsMm.indexOf(flags.lodMm);
    if (lodIndex < 0) {
      throw new ProtocolRangeError('lodMm', flags.lodMm, this.spec.lodOptionsMm.join(', '));
    }
    let modeIndex: number | undefined;
    if (flags.powerMode !== undefined) {
      const idx = (MCHOSE_V3_POWER_MODES as readonly string[]).indexOf(flags.powerMode);
      if (idx < 0) {
        throw new ProtocolRangeError('powerMode', flags.powerMode, MCHOSE_V3_POWER_MODES.join(', '));
      }
      modeIndex = idx;
    }
    if (flags.angleTuning !== undefined) {
      if (!Number.isInteger(flags.angleTuning) || flags.angleTuning < -30 || flags.angleTuning > 30) {
        throw new ProtocolRangeError('angleTuning', flags.angleTuning, '-30..30');
      }
    }

    const after = await this.updateSettingsBlock(
      handle,
      (s) => {
        s.sensor = encodeV3Sensor(s.sensor, {
          rippleControl: flags.rippleControl,
          angleSnapping: flags.angleSnapping,
          motionSync: flags.motionSync,
          glassMode: flags.glassMode,
          modeIndex,
          liftOffIndex: this.spec.usesLiftOffCommand ? undefined : lodIndex,
        });
        if (flags.angleTuning !== undefined) {
          s.angleTuning = flags.angleTuning;
        }
      },
      `Set V3 Sensor (LOD=${flags.lodMm}mm, MS=${flags.motionSync ? 'on' : 'off'})`,
      opts,
    );

    const decodedAfter = decodeV3Sensor(after.sensor);
    if (
      decodedAfter.motionSync !== flags.motionSync ||
      decodedAfter.rippleControl !== flags.rippleControl ||
      decodedAfter.angleSnapping !== flags.angleSnapping
    ) {
      throw new Error('鼠标未确认传感器高级开关设置');
    }

    if (this.spec.usesLiftOffCommand) {
      await this.sendWrite(
        handle,
        CMD_V3_WRITE_LIFTOFF,
        [after.profileIndex, lodIndex],
        `Set V3 5-Step LOD (${flags.lodMm}mm)`,
        opts,
      );
      const lodRead = await this.request(
        handle,
        CMD_V3_READ_LIFTOFF,
        [after.profileIndex],
        'Verify V3 LOD',
        opts,
      );
      if (!lodRead || lodRead[0] !== lodIndex) {
        throw new Error(`鼠标未确认 ${flags.lodMm} mm 静默高度`);
      }
    }
  }

  async setDebounce(handle: HidDeviceHandle, ms: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setDebounce', opts);
    if (!Number.isInteger(ms) || ms < 0 || ms > 20) {
      throw new ProtocolRangeError('debounceMs', ms, '0..20');
    }
    const after = await this.updateSettingsBlock(
      handle,
      (s) => {
        s.leftDebounceMs = ms;
        s.rightDebounceMs = ms;
      },
      `Set V3 Debounce ${ms}ms`,
      opts,
    );
    if (after.leftDebounceMs !== ms) {
      throw new Error(`鼠标未确认 ${ms} ms 按键防抖`);
    }
  }

  async setSleepMinutes(handle: HidDeviceHandle, minutes: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setSleepMinutes', opts);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 60) {
      throw new ProtocolRangeError('sleepMinutes', minutes, '0..60');
    }
    const after = await this.updateSettingsBlock(
      handle,
      (s) => {
        s.sleepMinutes = minutes;
        s.sleepMode = minutes === 0 ? 1 : 0;
      },
      minutes > 0 ? `Set V3 Sleep ${minutes} min` : 'Disable V3 Sleep Timer',
      opts,
    );
    if (after.sleepMinutes !== minutes) {
      throw new Error('鼠标未确认新的自动休眠时间');
    }
  }

  async setProfile(handle: HidDeviceHandle, profileIndex: number, opts?: ProtocolSessionOptions): Promise<void> {
    this.assertWritable('setProfile', opts);
    const maxP = this.caps.maxProfiles ?? 4;
    if (!Number.isInteger(profileIndex) || profileIndex < 0 || profileIndex >= maxP) {
      throw new ProtocolRangeError('profileIndex', profileIndex, `0..${maxP - 1}`);
    }
    const after = await this.updateSettingsBlock(
      handle,
      (s) => {
        s.profileIndex = profileIndex;
      },
      `Switch V3 Profile ${profileIndex + 1}`,
      opts,
    );
    if (after.profileIndex !== profileIndex) {
      throw new Error(`鼠标未切换至 Profile ${profileIndex + 1}`);
    }
  }

  async setButtonMapping(
    handle: HidDeviceHandle,
    buttonIndex: number,
    mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
    allButtons: MouseButtonMapping[],
    opts?: ProtocolSessionOptions,
  ): Promise<void> {
    this.assertWritable('setButtonMapping', opts);
    if (!Number.isInteger(buttonIndex) || buttonIndex < 0 || buttonIndex >= 6) {
      throw new ProtocolRangeError('buttonIndex', buttonIndex, '0..5');
    }
    // Left-click anti-lockout guard
    if (buttonIndex === 0 && mapping.actionKind !== 'default' && mapping.actionKind !== 'left-click') {
      const hasOtherLeft = allButtons.some((b) => b.index !== 0 && b.actionKind === 'left-click');
      if (!hasOtherLeft) {
        throw new ProtocolRangeError(
          'button[0]',
          mapping.actionKind,
          'left-click or default (at least one button must remain Left Click)',
        );
      }
    }

    const settings = await this.readSettingsBlock(handle, opts);
    const currentWire = await this.readRawButtonBlock(handle, settings.profileIndex, opts);
    const wireSlot = V3_UI_TO_WIRE_BUTTON_SLOT[buttonIndex] ?? buttonIndex;
    const target = uiMappingToV3WireButton(buttonIndex, mapping);
    const nextWire = currentWire.map((b, idx) => (idx === wireSlot ? target : b));

    await this.sendWrite(
      handle,
      CMD_V3_WRITE_BUTTONS,
      encodeV3RawButtonsAtSlot(settings.profileIndex, wireSlot, nextWire),
      `Remap V3 Button ${buttonIndex + 1} (slot ${wireSlot}) -> ${mapping.label}`,
      opts,
    );
    const confirmed = await this.readRawButtonBlock(handle, settings.profileIndex, opts);
    if (confirmed[wireSlot]?.type !== target.type) {
      throw new Error('鼠标未确认新的按键映射');
    }
  }

  async resetDefaultButtons(
    handle: HidDeviceHandle,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseButtonMapping[]> {
    this.assertWritable('resetDefaultButtons', opts);
    const settings = await this.readSettingsBlock(handle, opts);
    const factoryWire = Array.from({ length: 6 }, (_, slot) => getV3FactoryWireButton(slot));
    // Write in 3 pairs (startSlot 0, 2, 4) matching verified V3 firmware 2-slot-per-frame window
    for (const startSlot of [0, 2, 4]) {
      await this.sendWrite(
        handle,
        CMD_V3_WRITE_BUTTONS,
        encodeV3RawButtonsAtSlot(settings.profileIndex, startSlot, factoryWire),
        `Reset V3 Buttons slots ${startSlot}..${startSlot + 1} to Factory Default`,
        opts,
      );
    }
    const confirmed = await this.readRawButtonBlock(handle, settings.profileIndex, opts);
    return v3WireButtonsToUiMappings(confirmed);
  }

  /** Safe read-only diagnostic probe for HID Inspector (0x0900 / 0x0002 / 0x0003). */
  async probeReadOnlyCommand(
    handle: HidDeviceHandle,
    command: typeof CMD_V3_READ_DEVICE_INFO | typeof CMD_V3_READ_SETTINGS | typeof CMD_V3_READ_DPI,
    opts?: ProtocolSessionOptions,
  ): Promise<Uint8Array | null> {
    const label =
      command === CMD_V3_READ_DEVICE_INFO
        ? 'Read-Only V3 Device Info'
        : command === CMD_V3_READ_SETTINGS
          ? 'Read-Only V3 Settings'
          : 'Read-Only V3 DPI Table';
    const data = command === CMD_V3_READ_DPI ? [0, 0] : [];
    return this.request(handle, command, data, label, opts);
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
        glassMode: config.glassMode,
        powerMode: config.powerMode,
        angleTuning: config.angleTuning,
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
    if (backup.schemaVersion !== 1) {
      throw new ProtocolRangeError('schemaVersion', String(backup.schemaVersion), '1');
    }
    const c = backup.config;
    const stages: DpiStage[] = Array.from({ length: V3_DPI_STAGES }, (_, idx) => {
      const saved = c.dpiStages[idx];
      const fallback = currentConfig.dpiStages[idx]?.dpiX ?? 800;
      return {
        index: idx,
        dpiX: saved?.dpiX ?? fallback,
        dpiY: saved?.dpiY ?? saved?.dpiX ?? fallback,
        colorHex: DEFAULT_STAGE_COLORS[idx % DEFAULT_STAGE_COLORS.length],
      };
    });

    await this.setDpiConfig(
      handle,
      {
        wiredDpiStage: c.activeDpiStage,
        wirelessDpiStage: c.activeDpiStage,
        dpiStageCount: c.dpiStageCount,
        dpiStages: stages,
      },
      opts,
    );
    await this.setPollingRate(handle, c.wiredPollingRateHz, c.wirelessPollingRateHz, opts);
    await this.setSensorFlags(
      handle,
      {
        lodMm: c.lodMm,
        rippleControl: c.rippleControl,
        angleSnapping: c.angleSnapping,
        motionSync: c.motionSync,
        glassMode: c.glassMode ?? currentConfig.glassMode,
        powerMode: c.powerMode ?? currentConfig.powerMode,
        angleTuning: c.angleTuning ?? currentConfig.angleTuning,
      },
      opts,
    );
    await this.setDebounce(handle, c.debounceMs, opts);
    await this.setSleepMinutes(handle, c.sleepMinutes, opts);
    return this.readConfig(handle, opts);
  }
}
