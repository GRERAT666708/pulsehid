import {
  matchesFilter,
  resolveWebHidDevice,
  type HidDeviceFilter,
  type HidDeviceHandle,
  type MouseProtocolAdapter,
  type VerificationTier,
} from '@pulsehid/hid-core';
import {
  createHallEffectAdapter,
  createMouseAdapter,
  getKeyboardHidFilters,
  getMouseHidFilters,
  matchDeviceProfile,
} from '../registry.js';
import type { Mchose0x41E4HallEffectProtocol } from '../mchose-0x41e4/protocol.js';
import {
  OpenMouseBridgedMouseAdapter,
  type OpenMouseClientLike,
} from './mouse-bridge.js';
import {
  OpenMouseBridgedKeyboardAdapter,
  type OpenMouseKeyboardClientLike,
} from './keyboard-bridge.js';

export interface SupportedBrandGroup {
  category: 'mouse' | 'keyboard';
  brands: readonly string[];
  totalDriversHint: string;
}

export const SUPPORTED_BRAND_CATALOG: readonly SupportedBrandGroup[] = [
  {
    category: 'mouse',
    totalDriversHint: '100+ 款主流电竞鼠标',
    brands: [
      'MCHOSE (原生真机认证)',
      'Logitech G',
      'Razer',
      'ATK / VXE / VGN',
      'Pulsar',
      'Lamzu / Scyrox',
      'Keychron',
      'Endgame Gear',
      'Finalmouse',
      'WLMouse',
      'Attack Shark',
      'Darmoshark',
      'Rapoo',
      'AJAZZ',
      'SteelSeries',
      'Corsair',
      'Glorious',
      'ASUS ROG',
      'Ninjutso',
      'HyperX',
      'Redragon',
      'Zaopin',
      'Incott',
      'Dareu',
      'Delux',
      'Hitscan',
      'VAXEE',
      'ROCCAT',
      'G-Wolves',
      'Angry Miao',
    ],
  },
  {
    category: 'keyboard',
    totalDriversHint: '30 款迈从原生磁轴 + 16 品牌多协议键盘',
    brands: [
      'MCHOSE 磁轴 (30 款 glw 原生旗舰)',
      'Wooting',
      'ATK / MADLIONS',
      'Keychron HE',
      'AULA',
      'Attack Shark',
      'Wuque Studio',
      'Arbiter Studio',
      'Redragon HE',
      'QMK / VIA 通用键盘',
      'Razer',
      'Logitech',
      'SteelSeries',
      'Glorious',
      'AJAZZ',
      'Kochi',
    ],
  },
];

export type ResolvedMouseSession =
  | {
      kind: 'native';
      tier: VerificationTier;
      adapter: MouseProtocolAdapter;
      handle: HidDeviceHandle;
    }
  | {
      kind: 'openmouse-bridge';
      tier: VerificationTier;
      brand: string;
      score: number;
      adapter: OpenMouseBridgedMouseAdapter;
      handle: HidDeviceHandle;
    };

export type ResolvedKeyboardSession =
  | {
      kind: 'native-hall-effect';
      tier: VerificationTier;
      adapter: Mchose0x41E4HallEffectProtocol;
      handle: HidDeviceHandle;
    }
  | {
      kind: 'openmouse-bridge';
      tier: VerificationTier;
      brand: string;
      score: number;
      adapter: OpenMouseBridgedKeyboardAdapter;
      handle: HidDeviceHandle;
    };

async function loadOpenMouseMouseDrivers() {
  return import('@openmouse/protocol/drivers');
}

async function loadOpenMouseKeyboardDrivers() {
  return import('@openmouse/keyboard-protocol/drivers');
}

function deduplicateFilters(filters: HidDeviceFilter[]): HidDeviceFilter[] {
  const seen = new Set<string>();
  const out: HidDeviceFilter[] = [];
  for (const f of filters) {
    const key = `${f.vendorId ?? '*'}:${f.productId ?? '*'}:${f.usagePage ?? '*'}:${f.usage ?? '*'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

/**
 * Returns combined WebHID requestDevice filters:
 * Priority-1 PulseHID native mice + all @openmouse/protocol supported mouse filters.
 */
export async function getAllSupportedMouseFilters(): Promise<HidDeviceFilter[]> {
  const native = getMouseHidFilters();
  try {
    const mod = await loadOpenMouseMouseDrivers();
    const bridged: HidDeviceFilter[] = (mod.SUPPORTED_HID_FILTERS ?? []).map((f) => ({
      vendorId: f.vendorId,
      productId: f.productId,
      usagePage: f.usagePage,
      usage: f.usage,
    }));
    return deduplicateFilters([...native, ...bridged]);
  } catch {
    return native;
  }
}

/**
 * Returns combined WebHID requestDevice filters:
 * Priority-1 PulseHID native Hall-Effect keyboards + all @openmouse/keyboard-protocol filters.
 */
export async function getAllSupportedKeyboardFilters(): Promise<HidDeviceFilter[]> {
  const native = getKeyboardHidFilters();
  try {
    const mod = await loadOpenMouseKeyboardDrivers();
    const bridged: HidDeviceFilter[] = (mod.SUPPORTED_HID_FILTERS ?? []).map((f) => ({
      vendorId: f.vendorId,
      productId: f.productId,
      usagePage: f.usagePage,
      usage: f.usage,
    }));
    return deduplicateFilters([...native, ...bridged]);
  } catch {
    return native;
  }
}

/**
 * Resolves a single HID device handle into either:
 * 1. Priority-1 PulseHID native mouse adapter (physically verified on macOS), OR
 * 2. Priority-2 @openmouse/protocol bridged mouse adapter.
 */
export async function resolveMouseSession(
  handle: HidDeviceHandle,
): Promise<ResolvedMouseSession | null> {
  const nativeProfile = matchDeviceProfile(handle.info);
  if (nativeProfile && nativeProfile.capabilities.kind === 'mouse') {
    return {
      kind: 'native',
      tier: nativeProfile.verificationTier ?? 'verified',
      adapter: createMouseAdapter(nativeProfile),
      handle,
    };
  }

  const mod = await loadOpenMouseMouseDrivers();
  const resolved = await resolveWebHidDevice(handle);
  const webHid = resolved.device as unknown as HIDDevice;
  const client = mod.createSupportedClient(webHid);
  if (!client) return null;

  const brand = mod.deviceBrand(client);
  const score = mod.clientSupportScore(webHid);
  const adapter = new OpenMouseBridgedMouseAdapter(
    client as unknown as OpenMouseClientLike,
    handle.info,
    brand,
    'experimental',
  );
  return {
    kind: 'openmouse-bridge',
    tier: 'experimental',
    brand,
    score,
    adapter,
    handle,
  };
}

/**
 * Resolves a single HID device handle into either:
 * 1. Priority-1 PulseHID native Hall-Effect keyboard adapter (Ace 68 Air-III with 0xA0 travel), OR
 * 2. Priority-2 @openmouse/keyboard-protocol bridged keyboard adapter.
 */
export async function resolveKeyboardSession(
  handle: HidDeviceHandle,
): Promise<ResolvedKeyboardSession | null> {
  const nativeProfile = matchDeviceProfile(handle.info);
  if (nativeProfile && nativeProfile.capabilities.kind === 'hall-effect-keyboard') {
    return {
      kind: 'native-hall-effect',
      tier: nativeProfile.verificationTier ?? 'verified',
      adapter: createHallEffectAdapter(nativeProfile),
      handle,
    };
  }

  const mod = await loadOpenMouseKeyboardDrivers();
  const resolved = await resolveWebHidDevice(handle);
  const webHid = resolved.device as unknown as HIDDevice;
  const client = mod.createSupportedClient(webHid);
  if (!client) return null;

  const brand = mod.deviceBrand(client);
  const score = mod.clientSupportScore(webHid);
  const adapter = new OpenMouseBridgedKeyboardAdapter(
    client as unknown as OpenMouseKeyboardClientLike,
    handle.info,
    brand,
    'experimental',
  );
  return {
    kind: 'openmouse-bridge',
    tier: 'experimental',
    brand,
    score,
    adapter,
    handle,
  };
}

function tierRank(tier: VerificationTier): number {
  if (tier === 'verified') return 3;
  if (tier === 'family') return 2;
  return 1;
}

function mouseDeviceDedupKey(info: HidDeviceHandle['info']): string {
  return `${info.vendorId}:${info.productId}:${info.productName.trim().toLowerCase()}`;
}

/**
 * Discovers ALL connected compatible mice (deduplicating composite HID interfaces per physical device).
 * Ordered by: Native Tier 1 -> Native Tier 2 -> OpenMouse Bridge (highest support score first).
 */
export async function discoverMouseSessions(
  handles: HidDeviceHandle[],
): Promise<ResolvedMouseSession[]> {
  const nativeByDevice = new Map<
    string,
    { session: Extract<ResolvedMouseSession, { kind: 'native' }>; prefScore: number }
  >();

  for (const handle of handles) {
    const nativeProfile = matchDeviceProfile(handle.info);
    if (!nativeProfile || nativeProfile.capabilities.kind !== 'mouse') continue;
    const key = mouseDeviceDedupKey(handle.info);
    // Prefer primary usagePage (e.g. 0xFF01 over alt 0xFF0B)
    const prefScore = handle.info.usagePage === nativeProfile.usagePage ? 2 : 1;
    const prev = nativeByDevice.get(key);
    if (!prev || prefScore > prev.prefScore) {
      nativeByDevice.set(key, {
        prefScore,
        session: {
          kind: 'native',
          tier: nativeProfile.verificationTier ?? 'verified',
          adapter: createMouseAdapter(nativeProfile),
          handle,
        },
      });
    }
  }

  const nativeSessions = Array.from(nativeByDevice.values())
    .map((v) => v.session)
    .sort((a, b) => tierRank(b.tier) - tierRank(a.tier));

  const coveredKeys = new Set(nativeByDevice.keys());
  const filters = await getAllSupportedMouseFilters();
  const candidates = handles.filter(
    (h) =>
      h.info.vendorId !== 0x05ac &&
      !coveredKeys.has(mouseDeviceDedupKey(h.info)) &&
      filters.some((f) => matchesFilter(h.info, f)),
  );

  const bridgedByDevice = new Map<string, Extract<ResolvedMouseSession, { kind: 'openmouse-bridge' }>>();
  for (const handle of candidates) {
    try {
      const session = await resolveMouseSession(handle);
      if (session && session.kind === 'openmouse-bridge') {
        const key = mouseDeviceDedupKey(handle.info);
        const prev = bridgedByDevice.get(key);
        if (!prev || session.score > prev.score) {
          bridgedByDevice.set(key, session);
        }
      }
    } catch {
      // ignore unreadable OS-exclusive interfaces
    }
  }

  const bridgedSessions = Array.from(bridgedByDevice.values()).sort((a, b) => b.score - a.score);
  return [...nativeSessions, ...bridgedSessions];
}

/**
 * Discovers ALL connected compatible keyboards (deduplicated per physical device).
 */
export async function discoverKeyboardSessions(
  handles: HidDeviceHandle[],
): Promise<ResolvedKeyboardSession[]> {
  const nativeByDevice = new Map<
    string,
    { session: Extract<ResolvedKeyboardSession, { kind: 'native-hall-effect' }>; prefScore: number }
  >();

  for (const handle of handles) {
    const nativeProfile = matchDeviceProfile(handle.info);
    if (!nativeProfile || nativeProfile.capabilities.kind !== 'hall-effect-keyboard') continue;
    const key = mouseDeviceDedupKey(handle.info);
    const prefScore = handle.info.interfaceNumber === 1 ? 2 : 1;
    const prev = nativeByDevice.get(key);
    if (!prev || prefScore > prev.prefScore) {
      nativeByDevice.set(key, {
        prefScore,
        session: {
          kind: 'native-hall-effect',
          tier: nativeProfile.verificationTier ?? 'verified',
          adapter: createHallEffectAdapter(nativeProfile),
          handle,
        },
      });
    }
  }

  const nativeSessions = Array.from(nativeByDevice.values())
    .map((v) => v.session)
    .sort((a, b) => tierRank(b.tier) - tierRank(a.tier));

  const coveredKeys = new Set(nativeByDevice.keys());
  const filters = await getAllSupportedKeyboardFilters();
  const candidates = handles.filter(
    (h) =>
      h.info.vendorId !== 0x05ac &&
      !coveredKeys.has(mouseDeviceDedupKey(h.info)) &&
      filters.some((f) => matchesFilter(h.info, f)),
  );

  const bridgedByDevice = new Map<
    string,
    Extract<ResolvedKeyboardSession, { kind: 'openmouse-bridge' }>
  >();
  for (const handle of candidates) {
    try {
      const session = await resolveKeyboardSession(handle);
      if (session && session.kind === 'openmouse-bridge') {
        const key = mouseDeviceDedupKey(handle.info);
        const prev = bridgedByDevice.get(key);
        if (!prev || session.score > prev.score) {
          bridgedByDevice.set(key, session);
        }
      }
    } catch {
      // ignore unreadable OS-exclusive interfaces
    }
  }

  const bridgedSessions = Array.from(bridgedByDevice.values()).sort((a, b) => b.score - a.score);
  return [...nativeSessions, ...bridgedSessions];
}

/**
 * Picks the highest-priority mouse from a list of enumerated HID handles (desktop auto-scan).
 * Native Tier-1 devices always win over bridged candidates; bridged candidates rank by supportScore.
 */
export async function selectBestMouseSession(
  handles: HidDeviceHandle[],
): Promise<ResolvedMouseSession | null> {
  const all = await discoverMouseSessions(handles);
  return all[0] ?? null;
}

/**
 * Picks the highest-priority keyboard from a list of enumerated HID handles (desktop auto-scan).
 */
export async function selectBestKeyboardSession(
  handles: HidDeviceHandle[],
): Promise<ResolvedKeyboardSession | null> {
  const all = await discoverKeyboardSessions(handles);
  return all[0] ?? null;
}
