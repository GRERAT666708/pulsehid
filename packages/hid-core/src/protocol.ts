import type {
  BatteryStatus,
  DeviceProfileDefinition,
  HallEffectConfigState,
  MouseButtonMapping,
  MouseConfigBackupV1,
  MouseConfigState,
} from './capabilities.js';
import type { HidDeviceHandle } from './transport.js';

export interface ProtocolLogEntry {
  timestamp: number;
  direction: 'tx-feature' | 'rx-feature' | 'tx-output' | 'rx-input' | 'info';
  reportId: number;
  rawHex: string;
  summary: string;
}

export interface ProtocolSessionOptions {
  /** Safe read-only mode blocks all write commands to prevent accidental device mutation. */
  readOnly?: boolean;
  /** Override inter-transaction pacing delay in ms (defaults to 25ms on real hardware, 0ms in tests). */
  pacingDelayMs?: number;
  onLog?: (entry: ProtocolLogEntry) => void;
}

export interface MouseSensorFlagsUpdate {
  lodMm: number;
  rippleControl: boolean;
  angleSnapping: boolean;
  motionSync: boolean;
  glassMode?: boolean;
  powerMode?: string;
  angleTuning?: number;
}

export interface MouseProtocolAdapter {
  readonly protocolId: string;
  readonly profile: DeviceProfileDefinition;
  readFirmwareVersion(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<string>;
  readBattery(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<BatteryStatus>;
  readConfig(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<MouseConfigState>;
  setPollingRate(
    handle: HidDeviceHandle,
    wiredHz: number,
    wirelessHz: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void>;
  setDpiConfig(
    handle: HidDeviceHandle,
    config: Pick<
      MouseConfigState,
      'wiredDpiStage' | 'wirelessDpiStage' | 'dpiStageCount' | 'dpiStages' | 'rawReservedByte'
    >,
    opts?: ProtocolSessionOptions,
  ): Promise<void>;
  setSensorFlags(
    handle: HidDeviceHandle,
    flags: MouseSensorFlagsUpdate,
    opts?: ProtocolSessionOptions,
  ): Promise<void>;
  setDebounce(handle: HidDeviceHandle, ms: number, opts?: ProtocolSessionOptions): Promise<void>;
  setSleepMinutes(handle: HidDeviceHandle, minutes: number, opts?: ProtocolSessionOptions): Promise<void>;
  setProfile?(
    handle: HidDeviceHandle,
    profileIndex: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void>;
  setButtonMapping(
    handle: HidDeviceHandle,
    buttonIndex: number,
    mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
    allButtons: MouseButtonMapping[],
    opts?: ProtocolSessionOptions,
  ): Promise<void>;
  resetDefaultButtons(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<MouseButtonMapping[]>;
  exportBackup(config: MouseConfigState): MouseConfigBackupV1;
  applyBackup(
    handle: HidDeviceHandle,
    backup: MouseConfigBackupV1,
    currentConfig: MouseConfigState,
    opts?: ProtocolSessionOptions,
  ): Promise<MouseConfigState>;
}

export interface HallEffectProtocolAdapter {
  readonly protocolId: string;
  readonly profile: DeviceProfileDefinition;
  readBattery?(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<BatteryStatus>;
  readConfig(handle: HidDeviceHandle, opts?: ProtocolSessionOptions): Promise<HallEffectConfigState>;
  setKeyActuation(
    handle: HidDeviceHandle,
    keyCode: string,
    actuationMm: number,
    opts?: ProtocolSessionOptions,
  ): Promise<void>;
}

export class ProtocolWriteBlockedError extends Error {
  constructor(commandName: string) {
    super(`Write command "${commandName}" is blocked in safe read-only mode.`);
    this.name = 'ProtocolWriteBlockedError';
  }
}

export class ProtocolRangeError extends RangeError {
  constructor(field: string, value: number | string, allowed: string) {
    super(`Invalid ${field} value (${value}); expected ${allowed}.`);
    this.name = 'ProtocolRangeError';
  }
}
