import type {
  DeviceProfileDefinition,
  HidDeviceDescriptor,
  HidDeviceFilter,
  MouseProtocolAdapter,
} from '@pulsehid/hid-core';
import { REALTEK_0X3837_DEVICES } from './realtek-0x3837/devices.js';
import { Realtek0x3837MouseProtocol } from './realtek-0x3837/protocol.js';
import { MCHOSE_0X41E4_KEYBOARDS } from './mchose-0x41e4/devices.js';
import { Mchose0x41E4HallEffectProtocol } from './mchose-0x41e4/protocol.js';

export const REGISTERED_MOUSE_PROFILES: readonly DeviceProfileDefinition[] = [
  ...REALTEK_0X3837_DEVICES,
];

export const REGISTERED_KEYBOARD_PROFILES: readonly DeviceProfileDefinition[] = [
  ...MCHOSE_0X41E4_KEYBOARDS,
];

export const REGISTERED_PROFILES: readonly DeviceProfileDefinition[] = [
  ...REGISTERED_MOUSE_PROFILES,
  ...REGISTERED_KEYBOARD_PROFILES,
];

function toFilters(profiles: readonly DeviceProfileDefinition[]): HidDeviceFilter[] {
  const out: HidDeviceFilter[] = [];
  for (const p of profiles) {
    out.push({
      vendorId: p.vendorId,
      productId: p.productId,
      usagePage: p.usagePage,
      usage: p.usage,
      interfaceNumber: p.interfaceNumber,
    });
    if (p.altUsagePage !== undefined) {
      out.push({
        vendorId: p.vendorId,
        productId: p.productId,
        usagePage: p.altUsagePage,
        usage: p.altUsage,
      });
    }
  }
  return out;
}

export function getSupportedHidFilters(): HidDeviceFilter[] {
  return toFilters(REGISTERED_PROFILES);
}

export function getMouseHidFilters(): HidDeviceFilter[] {
  return toFilters(REGISTERED_MOUSE_PROFILES);
}

export function getKeyboardHidFilters(): HidDeviceFilter[] {
  return toFilters(REGISTERED_KEYBOARD_PROFILES);
}

export function matchDeviceProfile(info: HidDeviceDescriptor): DeviceProfileDefinition | undefined {
  return REGISTERED_PROFILES.find((p) => {
    if (p.vendorId !== info.vendorId || p.productId !== info.productId) return false;
    const primaryMatch =
      p.usagePage === info.usagePage &&
      (p.usage === undefined || p.usage === info.usage) &&
      (p.interfaceNumber === undefined ||
        info.interfaceNumber === undefined ||
        p.interfaceNumber === info.interfaceNumber);
    if (primaryMatch) return true;
    if (p.altUsagePage !== undefined) {
      return (
        p.altUsagePage === info.usagePage &&
        (p.altUsage === undefined || p.altUsage === info.usage)
      );
    }
    return false;
  });
}

export function createMouseAdapter(profile: DeviceProfileDefinition): MouseProtocolAdapter {
  switch (profile.protocolId) {
    case 'realtek-0x3837-mouse':
      return new Realtek0x3837MouseProtocol(profile);
    default:
      throw new Error(`Unsupported mouse protocol: ${profile.protocolId}`);
  }
}

export function createHallEffectAdapter(profile: DeviceProfileDefinition): Mchose0x41E4HallEffectProtocol {
  switch (profile.protocolId) {
    case 'mchose-0x41e4-hall-effect':
      return new Mchose0x41E4HallEffectProtocol(profile);
    default:
      throw new Error(`Unsupported Hall-Effect keyboard protocol: ${profile.protocolId}`);
  }
}
