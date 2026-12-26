import { describe, expect, it, vi } from 'vitest';
import { MockHidDeviceHandle, ProtocolWriteBlockedError } from '@pulsehid/hid-core';
import type { MouseStatus } from '@openmouse/protocol/drivers';
import type { KeyboardStatus } from '@openmouse/keyboard-protocol/drivers';
import {
  discoverMouseSessions,
  getAllSupportedKeyboardFilters,
  getAllSupportedMouseFilters,
  OpenMouseBridgedKeyboardAdapter,
  OpenMouseBridgedMouseAdapter,
  resolveKeyboardSession,
  resolveMouseSession,
  type OpenMouseClientLike,
  type OpenMouseKeyboardClientLike,
} from './index.js';

describe('OpenMouse Protocol Bridge', () => {
  it('always keeps Tier-1 native PulseHID adapters at highest priority for verified MCHOSE hardware', async () => {
    const a7Handle = new MockHidDeviceHandle({
      id: 'mock-a7',
      vendorId: 0x3837,
      productId: 0x100a,
      productName: 'MCHOSE A7 V2 Pro',
      usagePage: 0xff01,
      usage: 0x0001,
      transportType: 'dongle-2.4g',
    });

    const mouseSession = await resolveMouseSession(a7Handle);
    expect(mouseSession).not.toBeNull();
    expect(mouseSession?.kind).toBe('native');
    expect(mouseSession?.tier).toBe('verified');
    expect(mouseSession?.adapter.protocolId).toBe('realtek-0x3837-mouse');

    const ace68Handle = new MockHidDeviceHandle({
      id: 'mock-ace68',
      vendorId: 0x41e4,
      productId: 0x2132,
      productName: 'Ace 68 Air-III',
      usagePage: 0x0001,
      usage: 0x0000,
      interfaceNumber: 1,
      transportType: 'usb',
    });

    const kbSession = await resolveKeyboardSession(ace68Handle);
    expect(kbSession).not.toBeNull();
    expect(kbSession?.kind).toBe('native-hall-effect');
    expect(kbSession?.tier).toBe('verified');
    expect(kbSession?.adapter.protocolId).toBe('mchose-0x41e4-hall-effect');
  });

  it('maps bridged MouseStatus cleanly and enforces readOnly safety lock on all writes', async () => {
    const setPollingRate = vi.fn(async () => 4000);
    const setDpiStages = vi.fn(async () => {});
    const fakeStatus: MouseStatus = {
      brand: 'Logitech',
      name: 'PRO X SUPERLIGHT 2',
      batteryPercent: 84,
      batteryState: 'Discharging',
      dpi: 1600,
      dpiStages: [400, 800, 1600, 3200],
      activeDpiStage: 2,
      pollingRateHz: 2000,
      supportedPollingRates: [125, 500, 1000, 2000, 4000],
      activeProfile: 0,
      connectionType: 'Wireless',
      liftOffDistance: 'Low',
      supportedLiftOffDistances: ['Low', 'Medium', 'High'],
      motionSync: true,
      debounceMs: 2,
      sleepTimeout: 5,
      firmware: ['MPM 32.1.14'],
      ui: { valuesVerified: true, family: 'logitech-hidpp' },
    };

    const fakeClient: OpenMouseClientLike = {
      device: {},
      readStatus: async () => fakeStatus,
      setPollingRate,
      setDpiStages,
    };

    const mockHandle = new MockHidDeviceHandle({
      id: 'mock-gpx2',
      vendorId: 0x046d,
      productId: 0xc54d,
      productName: 'PRO X SUPERLIGHT 2',
      usagePage: 0xff00,
      usage: 0x0002,
      transportType: 'dongle-2.4g',
    });

    const adapter = new OpenMouseBridgedMouseAdapter(fakeClient, mockHandle.info, 'Logitech');
    const cfg = await adapter.readConfig(mockHandle);

    expect(adapter.profile.verificationTier).toBe('family');
    expect(cfg.activeDpiStage).toBe(2);
    expect(cfg.dpiStages.map((s) => s.dpiX)).toEqual([400, 800, 1600, 3200]);
    expect(cfg.pollingRateHz).toBe(2000);
    expect(cfg.battery?.percent).toBe(84);
    expect(cfg.extraTelemetry?.['协议族']).toBe('logitech-hidpp');

    // Read-only lock MUST block writes
    await expect(
      adapter.setPollingRate(mockHandle, 4000, 4000, { readOnly: true }),
    ).rejects.toThrow(ProtocolWriteBlockedError);
    expect(setPollingRate).not.toHaveBeenCalled();

    // Unlocked writes delegate cleanly
    await adapter.setPollingRate(mockHandle, 4000, 4000, { readOnly: false });
    expect(setPollingRate).toHaveBeenCalledWith(4000);
  });

  it('maps bridged KeyboardStatus cleanly and blocks writes in readOnly mode', async () => {
    const setActiveProfile = vi.fn(async () => 1);
    const fakeKbStatus: KeyboardStatus = {
      brand: 'Wooting',
      name: 'Wooting 60HE+',
      connectionType: 'Wired',
      connectionDetail: 'USB-C',
      firmware: ['v2.10.0'],
      firmwareVersion: 'v2.10.0',
      layout: 'ANSI',
      serial: null,
      activeProfile: 0,
      profileCount: 4,
      profileNames: ['Typing', 'FPS', 'MOBA', 'Custom'],
      pollingRateHz: 1000,
      supportedPollingRates: [1000],
      brightness: { value: 70, min: 0, max: 100 },
      lightingEffect: 'solid',
      lightingEffects: [{ id: 'solid', label: 'Solid' }],
      analogProfile: {
        actuationRaw: 17203,
        actuationMm: 0.2,
        profileFields: [],
        global: null,
      },
    };

    const fakeClient: OpenMouseKeyboardClientLike = {
      device: {},
      readStatus: async () => fakeKbStatus,
      setActiveProfile,
    };

    const mockHandle = new MockHidDeviceHandle({
      id: 'mock-wooting',
      vendorId: 0x31e3,
      productId: 0x1310,
      productName: 'Wooting 60HE+',
      usagePage: 0xff55,
      usage: 0x0001,
      transportType: 'usb',
    });

    const adapter = new OpenMouseBridgedKeyboardAdapter(fakeClient, mockHandle.info, 'Wooting');
    const state = await adapter.readStatus();
    expect(state.brand).toBe('Wooting');
    expect(state.hallEffectSummary['当前全局触发行程']).toBe('0.20 mm');
    expect(state.capabilities.canSetActiveProfile).toBe(true);

    await expect(adapter.setActiveProfile(1, { readOnly: true })).rejects.toThrow(
      ProtocolWriteBlockedError,
    );
    await adapter.setActiveProfile(1, { readOnly: false });
    expect(setActiveProfile).toHaveBeenCalledWith(1);
  });

  it('exposes combined multi-brand HID filters for WebHID picker', async () => {
    const mouseFilters = await getAllSupportedMouseFilters();
    const kbFilters = await getAllSupportedKeyboardFilters();
    expect(mouseFilters.length).toBeGreaterThan(30);
    expect(mouseFilters.some((f) => f.vendorId === 0x3837)).toBe(true); // Native MCHOSE
    expect(mouseFilters.some((f) => f.vendorId === 0x046d)).toBe(true); // Logitech
    expect(kbFilters.length).toBeGreaterThan(15);
    expect(kbFilters.some((f) => f.vendorId === 0x41e4)).toBe(true); // Native MCHOSE
    expect(kbFilters.some((f) => f.vendorId === 0x31e3)).toBe(true); // Wooting
  });

  it('discovers multiple mice while deduplicating composite HID interfaces per physical device', async () => {
    const a7v3Main = new MockHidDeviceHandle({
      id: '/dev/a7v3-ff01',
      vendorId: 0x3837,
      productId: 0x1018,
      productName: 'MCHOSE A7 V3 Pro',
      usagePage: 0xff01,
      usage: 0x0001,
      transportType: 'dongle-2.4g',
    });
    const a7v3Aux = new MockHidDeviceHandle({
      id: '/dev/a7v3-ff0b',
      vendorId: 0x3837,
      productId: 0x1018,
      productName: 'MCHOSE A7 V3 Pro',
      usagePage: 0xff0b,
      usage: 0x00c4,
      transportType: 'dongle-2.4g',
    });
    const a7v2 = new MockHidDeviceHandle({
      id: '/dev/a7v2-ff01',
      vendorId: 0x3837,
      productId: 0x100a,
      productName: 'MCHOSE A7 V2 Pro',
      usagePage: 0xff01,
      usage: 0x0001,
      transportType: 'dongle-2.4g',
    });

    const sessions = await discoverMouseSessions([a7v3Aux, a7v2, a7v3Main]);
    expect(sessions.length).toBe(2);
    const v3 = sessions.find((s) => s.handle.info.productId === 0x1018);
    expect(v3?.handle.info.id).toBe('/dev/a7v3-ff01');
  });
});
