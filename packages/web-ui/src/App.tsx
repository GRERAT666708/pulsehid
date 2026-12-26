import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatBytes,
  formatHex,
  MockHidDeviceHandle,
  type DksActionSlot,
  type DpiStage,
  type HallEffectConfigBackupV1,
  type HallEffectConfigState,
  type HallEffectKeyConfig,
  type HidDeviceHandle,
  type JointSceneConfig,
  type KeyboardLightingState,
  type KeyboardSideLightingState,
  type KeyPairBindingKind,
  type MchoseActionBytes,
  type MouseButtonMapping,
  type MouseConfigBackupV1,
  type MouseConfigState,
  type OnboardMacroMode,
  type OnboardMacroSlot,
  type ProtocolLogEntry,
  type SocdPriority,
  type VerificationTier,
} from '@pulsehid/hid-core';
import {
  ACE68_PHYSICAL_LAYOUT,
  CMD_KB_DEVICE_INFO,
  CMD_KB_FACTORY_KEYMAP,
  CMD_KB_LIVE_KEY_COLORS,
  CMD_KB_READ_DKS,
  CMD_KB_READ_KEY_COLORS,
  CMD_KB_READ_KEYMAP,
  CMD_KB_READ_MACROS,
  CMD_KB_READ_MOD_TAP,
  CMD_KB_READ_PROFILES,
  CMD_KB_READ_SETTINGS,
  CMD_KB_READ_TOGGLE,
  CMD_KB_READ_TRIGGER,
  CMD_KB_WRITE_DKS,
  CMD_KB_WRITE_KEY_COLORS,
  CMD_KB_WRITE_KEYMAP,
  CMD_KB_WRITE_MACROS,
  CMD_KB_WRITE_MOD_TAP,
  CMD_KB_WRITE_PROFILES,
  CMD_KB_WRITE_SETTINGS,
  CMD_KB_WRITE_TOGGLE,
  CMD_KB_WRITE_TRIGGER,
  CMD_READ_BATTERY,
  CMD_READ_FULL_CONFIG,
  CMD_READ_VERSION,
  computePacketChecksum,
  createHallEffectAdapter,
  createMouseAdapter,
  decodeInvertedPayload,
  DEVICE_MAGIC,
  encodeInvertedPayload,
  encodeMacroRegion,
  encodeTriggerRecord,
  findUnsupportedQhwDevice,
  formatKeyEntryLabel,
  getAllSupportedKeyboardFilters,
  getAllSupportedMouseFilters,
  LONG_PAYLOAD_LENGTH,
  matchDeviceProfile,
  MCHOSE_0X41E4_KEYBOARDS,
  REALTEK_0X3837_DEVICES,
  REPORT_ID_LONG,
  REPORT_ID_SHORT,
  resolveKeyboardSession,
  resolveMouseSession,
  selectBestKeyboardSession,
  selectBestMouseSession,
  SHORT_PAYLOAD_LENGTH,
  type BridgedKeyboardState,
  type ResolvedKeyboardSession,
  type ResolvedMouseSession,
} from '@pulsehid/protocols';
import { WebHidTransport } from './transports/webhid.js';
import {
  applyCustomJointScene,
  getAutostartEnabled,
  getMacFrontmostApp,
  getMacPointerStatus,
  getMonitorTelemetry,
  isTauriRuntime,
  listMacBluetoothBatteries,
  requestMacAccessibility,
  restoreMacPointerDefault,
  setAutostartEnabled,
  setMacPointerConfig,
  setNativeWindowTheme,
  subscribeFrontmostApp,
  subscribeTelemetry,
  syncAutoSceneConfig,
  TauriHidTransport,
  updateMacTrayBattery,
  type BluetoothBatteryInfo,
  type PointerErgoConfigDto,
  type PointerErgoStatusDto,
  type RunningAppInfoDto,
  type TelemetrySnapshotDto,
} from './transports/tauri.js';
import { MousePanel } from './components/mouse/MousePanel.js';
import { HallEffectPanel } from './components/keyboard/HallEffectPanel.js';
import { BridgedKeyboardPanel } from './components/keyboard/BridgedKeyboardPanel.js';
import { ToastStack, type ToastItem } from './components/common/ToastStack.js';
import { WriteUnlockModal } from './components/common/WriteUnlockModal.js';
import { DeviceReportModal } from './components/common/DeviceReportModal.js';
import { PointerErgoPanel } from './components/common/PointerErgoPanel.js';
import {
  AutoScenePanel,
  buildAutoSceneDto,
  type AutoSceneUiState,
} from './components/common/AutoScenePanel.js';
import './styles.css';

type ActiveSection = 'mouse' | 'keyboard' | 'pointer' | 'autoscene' | 'inspector';
type ThemePreference = 'system' | 'light' | 'dark';

const SCENES_STORAGE_KEY = 'pulsehid-joint-scenes-v1';
const AUTO_SCENES_STORAGE_KEY = 'pulsehid-auto-scenes-v1';
const POINTER_ERGO_STORAGE_KEY = 'pulsehid-pointer-ergo-v1';
const THEME_STORAGE_KEY = 'pulsehid-theme-pref-v1';

const DEFAULT_AUTO_SCENE_STATE: AutoSceneUiState = {
  enabled: false,
  defaultSceneId: 'work',
  rules: [],
};

function loadSavedAutoSceneState(): AutoSceneUiState {
  try {
    const raw = localStorage.getItem(AUTO_SCENES_STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_SCENE_STATE;
    const parsed = JSON.parse(raw) as AutoSceneUiState;
    if (parsed && typeof parsed.enabled === 'boolean' && Array.isArray(parsed.rules)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_AUTO_SCENE_STATE;
}

function loadSavedThemePref(): ThemePreference {
  try {
    const saved =
      localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem('openhid-theme-pref-v1');
    if (saved === 'system' || saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'system';
}

const DEFAULT_SCENES: JointSceneConfig[] = [
  { id: 'work', name: '办公打字档', icon: '💼', mouseDpiStage: 1, keyboardProfileIndex: 0 },
  { id: 'fps', name: 'FPS 竞技档', icon: '🎯', mouseDpiStage: 2, keyboardProfileIndex: 1 },
];

function loadSavedScenes(): JointSceneConfig[] {
  try {
    const raw =
      localStorage.getItem(SCENES_STORAGE_KEY) ?? localStorage.getItem('openhid-joint-scenes-v1');
    if (!raw) return DEFAULT_SCENES;
    const parsed = JSON.parse(raw) as JointSceneConfig[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore storage failures
  }
  return DEFAULT_SCENES;
}

function createVirtualA7Handle(): MockHidDeviceHandle {
  const profile = REALTEK_0X3837_DEVICES[0];
  const versionReply = [CMD_READ_VERSION, 8, 0x35, 0x2e, 0x34, 0x32, 0x2e, 0x32, 0x2e, 0x34];
  const batteryReply = [
    CMD_READ_BATTERY,
    0x37, 0x38, 0x18, 0x40, 0x05, 0x2a, 0x02, 0x04, 0x09, 0x56, 0x00, 0x56,
  ];
  const configReply = [
    CMD_READ_FULL_CONFIG,
    0x00, 0x52, 0x22, 0x02,
    0x90, 0x01, 0xc2, 0x01, 0xb0, 0x04, 0x80, 0x0c, 0x00, 0x19, 0x90, 0x65,
    0x06, 0xde, 0x08, 0x03,
    0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00,
    0x30, 0x00, 0x00, 0x00, 0x40, 0x00, 0x00, 0x00, 0x50, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x80,
    0x90, 0x01, 0xc2, 0x01, 0xb0, 0x04, 0x80, 0x0c, 0x00, 0x19, 0x90, 0x65,
  ];

  return new MockHidDeviceHandle(
    {
      id: 'virtual-mchose-a7-v2-pro',
      vendorId: profile.vendorId,
      productId: profile.productId,
      productName: `${profile.displayName} (虚拟演示)`,
      usagePage: profile.usagePage,
      usage: profile.usage ?? 0x0001,
      transportType: 'dongle-2.4g',
    },
    (reportId, lastWritten) => {
      const len = reportId === REPORT_ID_LONG ? LONG_PAYLOAD_LENGTH : SHORT_PAYLOAD_LENGTH;
      const req = lastWritten ? decodeInvertedPayload(lastWritten) : new Uint8Array(len);
      const cmd = req[0];
      if (cmd === CMD_READ_VERSION) return encodeInvertedPayload(cmd, versionReply.slice(1), len);
      if (cmd === CMD_READ_BATTERY) return encodeInvertedPayload(cmd, batteryReply.slice(1), len);
      if (cmd === CMD_READ_FULL_CONFIG) return encodeInvertedPayload(cmd, configReply.slice(1), len);
      return encodeInvertedPayload(cmd, Array.from(req.slice(1)), len);
    },
  );
}

function createVirtualAce68Handle(): MockHidDeviceHandle {
  const profile = MCHOSE_0X41E4_KEYBOARDS[0];
  const infoBlock = new Uint8Array(56);
  infoBlock[0] = 0x16;
  infoBlock[1] = 0x01;
  new TextEncoder().encodeInto('Nov  8 2025,16:25:57GL8KH-PRO', infoBlock.subarray(2));

  const profileTable = new Uint8Array(56);
  profileTable[0] = 0;
  profileTable[1] = 3;
  profileTable.set([0, 1, 2, 3], 2);

  const settings = new Uint8Array(256);
  for (let p = 0; p < 4; p++) {
    settings[p * 64 + 1] = 0x02; // Mac mode ON
    settings[p * 64 + 2] = 0xaa;
    settings[p * 64 + 3] = 0xbb;
    settings[p * 64 + 4] = 0x01; // 8000 Hz
    settings[p * 64 + 5] = 10;
    settings[p * 64 + 8] = 6; // Horizontal Wave
    settings[p * 64 + 9] = 75; // Brightness 75%
    settings[p * 64 + 10] = 2; // Speed 2
    settings[p * 64 + 12] = 0; // Custom RGB
    settings[p * 64 + 14] = 59;
    settings[p * 64 + 15] = 130;
    settings[p * 64 + 16] = 246;
    // Side Light-Box defaults (bytes 24..31)
    settings[p * 64 + 24] = 0;
    settings[p * 64 + 25] = 80;
    settings[p * 64 + 26] = 2;
    settings[p * 64 + 27] = 1;
    settings[p * 64 + 29] = 56;
    settings[p * 64 + 30] = 189;
    settings[p * 64 + 31] = 248;
  }

  const factoryKeymap = new Uint8Array(384);
  const customKeymap = new Uint8Array(8192);
  for (const k of ACE68_PHYSICAL_LAYOUT) {
    const off = k.defaultMatrixIndex * 3;
    if (k.hidUsage === 0) {
      factoryKeymap.set([0xf0, 0xff, 0x01], off);
    } else if (k.hidUsage >= 0xe0 && k.hidUsage <= 0xe7) {
      factoryKeymap.set([0x10, 1 << (k.hidUsage - 0xe0), 0x00], off);
    } else {
      factoryKeymap.set([0x10, 0x00, k.hidUsage], off);
    }
  }
  for (let p = 0; p < 4; p++) {
    customKeymap.set(factoryKeymap, p * 2048);
  }

  const triggers = new Uint8Array(4096);
  for (let p = 0; p < 4; p++) {
    for (const k of ACE68_PHYSICAL_LAYOUT) {
      const isWasd = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(k.keyCode);
      const isFpsProfile = p === 1;
      const rec = encodeTriggerRecord({
        switchType: 0,
        mode: isWasd && isFpsProfile ? 2 : isWasd ? 1 : 0,
        priority: 0,
        actuationMm: isFpsProfile && isWasd ? 0.2 : isWasd ? 0.35 : 1.5,
        rtPressMm: 0.15,
        rtReleaseMm: 0.15,
        pressDeadZoneMm: 0.1,
        releaseDeadZoneMm: 0.1,
      });
      triggers.set(rec, p * 1024 + k.defaultMatrixIndex * 8);
    }
  }

  const keyColors = new Uint8Array(2048);
  const dksMem = new Uint8Array(3072);
  const mtMem = new Uint8Array(1024);
  const toggleMem = new Uint8Array(512);
  const macroMem = new Uint8Array(8192);
  macroMem.set(encodeMacroRegion([], 8192), 0);

  return new MockHidDeviceHandle(
    {
      id: 'virtual-ace68-air-iii',
      vendorId: profile.vendorId,
      productId: profile.productId,
      productName: `${profile.displayName} (虚拟演示)`,
      usagePage: profile.usagePage,
      usage: profile.usage ?? 0x0000,
      interfaceNumber: 1,
      transportType: 'usb',
    },
    undefined,
    (_reportId, tx) => {
      const cmd = tx[1];
      const len = tx[4];
      const off = tx[5] | (tx[6] << 8);
      const reply = new Uint8Array(64);
      reply[0] = DEVICE_MAGIC;
      reply[1] = cmd;
      reply[4] = len;
      reply[5] = tx[5];
      reply[6] = tx[6];

      if (cmd === CMD_KB_DEVICE_INFO) reply.set(infoBlock.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_READ_PROFILES) reply.set(profileTable.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_PROFILES) profileTable.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_SETTINGS) reply.set(settings.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_SETTINGS) settings.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_FACTORY_KEYMAP) reply.set(factoryKeymap.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_READ_KEYMAP) reply.set(customKeymap.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_KEYMAP) customKeymap.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_TRIGGER) reply.set(triggers.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_TRIGGER) triggers.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_KEY_COLORS) reply.set(keyColors.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_KEY_COLORS) keyColors.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_LIVE_KEY_COLORS) {
        // RAM preview acknowledged
      } else if (cmd === CMD_KB_READ_DKS) reply.set(dksMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_DKS) dksMem.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_MOD_TAP) reply.set(mtMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_MOD_TAP) mtMem.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_TOGGLE) reply.set(toggleMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_TOGGLE) toggleMem.set(tx.subarray(8, 8 + len), off);
      else if (cmd === CMD_KB_READ_MACROS) reply.set(macroMem.subarray(off, off + len), 8);
      else if (cmd === CMD_KB_WRITE_MACROS) macroMem.set(tx.subarray(8, 8 + len), off);

      reply[3] = computePacketChecksum(reply);
      return { reportId: 0, data: reply };
    },
  );
}

function BatteryRing({ percent }: { percent?: number | null }) {
  const val = percent ?? 0;
  const r = 12;
  const c = 2 * Math.PI * r;
  const dash = c * (1 - Math.max(0, Math.min(100, val)) / 100);
  const strokeColor = val <= 15 ? 'var(--red)' : val <= 30 ? 'var(--amber)' : 'var(--green)';

  return (
    <svg width="32" height="32" viewBox="0 0 32 32" className="battery-ring">
      <circle cx="16" cy="16" r={r} fill="none" stroke="var(--ring-track)" strokeWidth="2.8" />
      {percent !== undefined && percent !== null && (
        <circle
          cx="16"
          cy="16"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={dash}
          transform="rotate(-90 16 16)"
          style={{ transition: 'stroke-dashoffset 320ms ease' }}
        />
      )}
      <text x="16" y="19" textAnchor="middle" fill="var(--text)" fontSize="8.5" fontWeight="600">
        {percent !== undefined && percent !== null ? `${percent}` : '--'}
      </text>
    </svg>
  );
}

export function App() {
  const runtimeKind = isTauriRuntime() ? 'tauri' : 'webhid';
  const transport = useMemo(
    () => (runtimeKind === 'tauri' ? new TauriHidTransport() : new WebHidTransport()),
    [runtimeKind],
  );

  const [section, setSection] = useState<ActiveSection>('mouse');
  const [themePref, setThemePref] = useState<ThemePreference>(loadSavedThemePref);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true,
  );
  const resolvedTheme: 'light' | 'dark' =
    themePref === 'system' ? (systemDark ? 'dark' : 'light') : themePref;

  // Verified hardware defaults to writable out of the box! Toggleable in sidebar footer.
  const [readOnly, setReadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const [mouseSession, setMouseSession] = useState<ResolvedMouseSession | null>(null);
  const [mouseHandle, setMouseHandle] = useState<HidDeviceHandle | null>(null);
  const [mouseConfig, setMouseConfig] = useState<MouseConfigState | null>(null);

  const [keyboardSession, setKeyboardSession] = useState<ResolvedKeyboardSession | null>(null);
  const [keyboardHandle, setKeyboardHandle] = useState<HidDeviceHandle | null>(null);
  const [keyboardState, setKeyboardState] = useState<HallEffectConfigState | null>(null);
  const [bridgedKbState, setBridgedKbState] = useState<BridgedKeyboardState | null>(null);

  const [autoSceneState, setAutoSceneState] = useState<AutoSceneUiState>(loadSavedAutoSceneState);
  const [frontmostApp, setFrontmostApp] = useState<RunningAppInfoDto | null>(null);
  const [pointerErgoStatus, setPointerErgoStatus] = useState<PointerErgoStatusDto | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);

  const mouseSessionRef = useRef<ResolvedMouseSession | null>(null);
  const mouseConfigRef = useRef<MouseConfigState | null>(null);
  const keyboardHandleRef = useRef<HidDeviceHandle | null>(null);
  const keyboardStateRef = useRef<HallEffectConfigState | null>(null);
  const readOnlyRef = useRef(readOnly);
  mouseSessionRef.current = mouseSession;
  mouseConfigRef.current = mouseConfig;
  keyboardHandleRef.current = keyboardHandle;
  keyboardStateRef.current = keyboardState;
  readOnlyRef.current = readOnly;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (ev: MediaQueryListEvent) => setSystemDark(ev.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
    setNativeWindowTheme(themePref).catch(() => {});
  }, [resolvedTheme, themePref]);

  const handleChangeThemePref = (next: ThemePreference) => {
    setThemePref(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const [scenes, setScenes] = useState<JointSceneConfig[]>(loadSavedScenes);
  const scenesRef = useRef<JointSceneConfig[]>(scenes);
  scenesRef.current = scenes;
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);

  const [logs, setLogs] = useState<ProtocolLogEntry[]>([]);
  const [btBatteries, setBtBatteries] = useState<BluetoothBatteryInfo[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshotDto | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<HidDeviceHandle[]>([]);

  const pushToast = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const appendLog = useCallback((entry: ProtocolLogEntry) => {
    setLogs((prev) => [entry, ...prev].slice(0, 150));
  }, []);

  const getMouseAdapter = (handle: HidDeviceHandle) => {
    if (mouseSession && mouseSession.handle === handle) {
      return mouseSession.adapter;
    }
    const profile = matchDeviceProfile(handle.info) ?? REALTEK_0X3837_DEVICES[0];
    return createMouseAdapter(profile);
  };

  const getKeyboardAdapter = (handle: HidDeviceHandle) => {
    if (keyboardSession?.kind === 'native-hall-effect' && keyboardSession.handle === handle) {
      return keyboardSession.adapter;
    }
    const profile = matchDeviceProfile(handle.info) ?? MCHOSE_0X41E4_KEYBOARDS[0];
    return createHallEffectAdapter(profile);
  };

  const bindAndReadMouse = useCallback(
    async (handle: HidDeviceHandle, silent = false, preResolved?: ResolvedMouseSession) => {
      setBusy(true);
      try {
        await handle.open();
        const resolved =
          preResolved ??
          (await resolveMouseSession(handle)) ?? {
            kind: 'native' as const,
            tier: 'verified' as const,
            adapter: createMouseAdapter(matchDeviceProfile(handle.info) ?? REALTEK_0X3837_DEVICES[0]),
            handle,
          };

        setMouseSession(resolved);
        setMouseHandle(handle);

        const cfg = await resolved.adapter.readConfig(handle, {
          readOnly: true,
          pacingDelayMs: handle instanceof MockHidDeviceHandle ? 0 : 25,
          onLog: appendLog,
        });

        // For non-Tier-1 bridged devices, automatically engage Safe Read-Only lock by default
        const effectiveTier: VerificationTier =
          resolved.adapter.profile.verificationTier ?? resolved.tier;
        if (resolved.kind === 'openmouse-bridge' && effectiveTier !== 'verified') {
          setReadOnly(true);
        }

        // Restore persisted LOD for RealTek native mice since 0x12 0x67 omits LOD
        if (resolved.kind === 'native') {
          try {
            const savedLod = Number(
              localStorage.getItem(`pulsehid-lod-${handle.info.productId}`) ??
                localStorage.getItem(`openhid-lod-${handle.info.productId}`),
            );
            if (savedLod === 1 || savedLod === 2) cfg.lodMm = savedLod;
          } catch {
            // ignore
          }
        }

        setMouseConfig(cfg);
        if (cfg.battery && cfg.battery.percent > 0 && runtimeKind === 'tauri') {
          await updateMacTrayBattery(
            resolved.adapter.profile.displayName || handle.info.productName,
            cfg.battery.percent,
          );
        }
        if (!silent) {
          pushToast(
            'success',
            `已连接 ${resolved.adapter.profile.displayName}${
              resolved.kind === 'openmouse-bridge' ? '（多品牌桥接 · 已默认只读保护）' : ''
            }`,
          );
        }
      } catch (err) {
        if (!silent) pushToast('error', `读取鼠标失败：${String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [appendLog, pushToast, runtimeKind],
  );

  const bindAndReadKeyboard = useCallback(
    async (handle: HidDeviceHandle, silent = false, preResolved?: ResolvedKeyboardSession) => {
      setBusy(true);
      try {
        await handle.open();
        const resolved =
          preResolved ??
          (await resolveKeyboardSession(handle)) ?? {
            kind: 'native-hall-effect' as const,
            tier: 'verified' as const,
            adapter: createHallEffectAdapter(
              matchDeviceProfile(handle.info) ?? MCHOSE_0X41E4_KEYBOARDS[0],
            ),
            handle,
          };

        setKeyboardSession(resolved);
        setKeyboardHandle(handle);

        if (resolved.kind === 'native-hall-effect') {
          setBridgedKbState(null);
          const kbTier: VerificationTier =
            resolved.adapter.profile.verificationTier ?? resolved.tier;
          if (kbTier !== 'verified') {
            setReadOnly(true);
          }
          const st = await resolved.adapter.readConfig(handle, {
            readOnly: true,
            onLog: appendLog,
          });
          setKeyboardState(st);
          if (!silent) {
            pushToast(
              'success',
              `已连接 ${resolved.adapter.profile.displayName}（Profile ${st.activeProfile + 1}${kbTier !== 'verified' ? ' · 同家族默认只读保护' : ''}）`,
            );
          }
        } else {
          setKeyboardState(null);
          setReadOnly(true);
          const st = await resolved.adapter.readStatus({ readOnly: true, onLog: appendLog });
          setBridgedKbState(st);
          if (!silent) {
            pushToast(
              'success',
              `已连接 ${st.brand} ${st.name}（多品牌桥接 · 已默认只读保护）`,
            );
          }
        }
      } catch (err) {
        if (!silent) pushToast('error', `读取键盘失败：${String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [appendLog, pushToast],
  );

  // Seamless auto-discover & auto-connect on startup (Priority-1 Native -> Priority-2 OpenMouse Bridge)
  const autoDiscoverAll = useCallback(
    async (silent = true) => {
      if (!transport.isSupported()) return;
      try {
        const allHandles = await transport.listDevices();
        const bestMouse = await selectBestMouseSession(allHandles);
        if (bestMouse) {
          await bindAndReadMouse(bestMouse.handle, silent, bestMouse);
        }
        const bestKb = await selectBestKeyboardSession(allHandles);
        if (bestKb) {
          await bindAndReadKeyboard(bestKb.handle, silent, bestKb);
        } else if (!silent) {
          const qhw = allHandles
            .map((h) => findUnsupportedQhwDevice(h.info.vendorId, h.info.productId))
            .find((d) => Boolean(d));
          if (qhw) {
            pushToast('warn', `${qhw.displayName}：${qhw.reason}`);
          }
        }
      } catch {
        // ignore silent discovery errors
      }
    },
    [bindAndReadKeyboard, bindAndReadMouse, transport],
  );

  useEffect(() => {
    autoDiscoverAll(true);
  }, [autoDiscoverAll]);

  useEffect(() => {
    if (runtimeKind !== 'tauri') return;
    let unlistenTelemetry: (() => void) | null = null;
    let unlistenFrontmost: (() => void) | null = null;
    listMacBluetoothBatteries().then(setBtBatteries).catch(() => {});
    getAutostartEnabled().then(setAutostart).catch(() => {});
    getMonitorTelemetry(false).then(setTelemetry).catch(() => {});
    getMacFrontmostApp().then(setFrontmostApp).catch(() => {});
    getMacPointerStatus()
      .then(async (initial) => {
        if (!initial) return;
        setPointerErgoStatus(initial);
        try {
          const savedRaw = localStorage.getItem(POINTER_ERGO_STORAGE_KEY);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as PointerErgoConfigDto;
            // Only auto-restore scroll tap if Accessibility permission is currently granted
            const safeCfg: PointerErgoConfigDto = {
              disable_pointer_accel: Boolean(saved.disable_pointer_accel),
              pointer_speed: typeof saved.pointer_speed === 'number' ? saved.pointer_speed : null,
              reverse_mouse_wheel: initial.accessibility_granted && Boolean(saved.reverse_mouse_wheel),
              reverse_horizontal_wheel:
                initial.accessibility_granted && Boolean(saved.reverse_horizontal_wheel),
              wheel_lines_multiplier: initial.accessibility_granted
                ? Math.max(1, Math.min(5, Number(saved.wheel_lines_multiplier) || 1))
                : 1,
            };
            if (
              safeCfg.disable_pointer_accel ||
              safeCfg.reverse_mouse_wheel ||
              safeCfg.reverse_horizontal_wheel ||
              safeCfg.wheel_lines_multiplier > 1
            ) {
              const applied = await setMacPointerConfig(safeCfg);
              setPointerErgoStatus(applied);
            }
          }
        } catch {
          // ignore
        }
      })
      .catch(() => {});
    subscribeTelemetry((snap) => setTelemetry(snap))
      .then((fn) => {
        unlistenTelemetry = fn;
      })
      .catch(() => {});
    subscribeFrontmostApp((ev) => {
      setFrontmostApp({ bundle_id: ev.bundle_id, name: ev.name });
      if (ev.matched_scene_id) {
        setActiveSceneId(ev.matched_scene_id);
        // Also switch unlocked bridged OpenMouse mice (which live in TS rather than Rust monitor.rs)
        const curSession = mouseSessionRef.current;
        const curMouseCfg = mouseConfigRef.current;
        if (!readOnlyRef.current && curSession?.kind === 'openmouse-bridge') {
          const matchedScene = scenesRef.current.find((s) => s.id === ev.matched_scene_id);
          if (matchedScene && curMouseCfg) {
            curSession.adapter
              .setDpiConfig(
                curSession.handle,
                {
                  wiredDpiStage: matchedScene.mouseDpiStage,
                  wirelessDpiStage: matchedScene.mouseDpiStage,
                  dpiStageCount: curMouseCfg.dpiStageCount,
                  dpiStages: curMouseCfg.dpiStages,
                },
                { readOnly: false, onLog: appendLog },
              )
              .catch(() => {});
          }
        }
      }
    })
      .then((fn) => {
        unlistenFrontmost = fn;
      })
      .catch(() => {});
    return () => {
      unlistenTelemetry?.();
      unlistenFrontmost?.();
    };
  }, [appendLog, runtimeKind]);

  // Sync macOS NSWorkspace auto-scene rules + per-device read-only guard to Rust backend
  useEffect(() => {
    if (runtimeKind !== 'tauri') return;
    const dto = buildAutoSceneDto(autoSceneState, scenes);
    const allowMouseWrite = !readOnly && mouseSession?.kind !== 'openmouse-bridge';
    const allowKbWrite = !readOnly && keyboardSession?.kind !== 'openmouse-bridge';
    syncAutoSceneConfig(dto, allowMouseWrite, allowKbWrite).catch(() => {});
  }, [autoSceneState, keyboardSession?.kind, mouseSession?.kind, readOnly, runtimeKind, scenes]);

  const persistAutoSceneState = (next: AutoSceneUiState) => {
    setAutoSceneState(next);
    try {
      localStorage.setItem(AUTO_SCENES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const persistScenes = (next: JointSceneConfig[]) => {
    setScenes(next);
    try {
      localStorage.setItem(SCENES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleConnectMouse = async () => {
    if (!transport.isSupported()) {
      pushToast('warn', '当前浏览器不支持 WebHID，请使用 Chrome/Edge 或 macOS 原生客户端');
      return;
    }
    try {
      if (runtimeKind === 'tauri') {
        const all = await transport.listDevices();
        const best = await selectBestMouseSession(all);
        if (!best) {
          pushToast('info', '未检测到已连接的兼容鼠标；可点击「上报我的设备」提交新型号');
          return;
        }
        await bindAndReadMouse(best.handle, false, best);
      } else {
        const filters = await getAllSupportedMouseFilters();
        const h = await transport.requestDevice(filters);
        if (!h) {
          pushToast('info', '未选择兼容鼠标');
          return;
        }
        await bindAndReadMouse(h, false);
      }
      setSection('mouse');
    } catch (err) {
      pushToast('error', `连接鼠标失败：${String(err)}`);
    }
  };

  const handleConnectKeyboard = async () => {
    if (!transport.isSupported()) {
      pushToast('warn', '当前浏览器不支持 WebHID，请使用 Chrome/Edge 或 macOS 原生客户端');
      return;
    }
    try {
      if (runtimeKind === 'tauri') {
        const all = await transport.listDevices();
        const best = await selectBestKeyboardSession(all);
        if (!best) {
          pushToast('info', '未检测到已连接的兼容键盘；可点击「上报我的设备」提交新型号');
          return;
        }
        await bindAndReadKeyboard(best.handle, false, best);
      } else {
        const filters = await getAllSupportedKeyboardFilters();
        const h = await transport.requestDevice(filters);
        if (!h) {
          pushToast('info', '未选择兼容键盘');
          return;
        }
        await bindAndReadKeyboard(h, false);
      }
      setSection('keyboard');
    } catch (err) {
      pushToast('error', `连接键盘失败：${String(err)}`);
    }
  };

  const handleStartDualVirtualDemo = async () => {
    await bindAndReadMouse(createVirtualA7Handle(), true);
    await bindAndReadKeyboard(createVirtualAce68Handle(), true);
    pushToast('info', '已加载双设备虚拟演示（A7 V2 Pro + Ace 68 Air-III）');
  };

  const runAction = async (successMsg: string, fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      pushToast('success', successMsg);
    } catch (err) {
      pushToast('error', String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyScene = async (scene: JointSceneConfig) => {
    if (readOnly) {
      pushToast('warn', '安全只读锁已开启，请先在左下角解锁');
      return;
    }
    setActiveSceneId(scene.id);
    if (runtimeKind === 'tauri' && !(mouseHandle instanceof MockHidDeviceHandle)) {
      await runAction(`已切换场景：${scene.icon} ${scene.name}`, async () => {
        await applyCustomJointScene(scene.id, scene.mouseDpiStage, scene.keyboardProfileIndex);
        if (mouseConfig) {
          setMouseConfig({
            ...mouseConfig,
            activeDpiStage: scene.mouseDpiStage,
            wiredDpiStage: scene.mouseDpiStage,
            wirelessDpiStage: scene.mouseDpiStage,
          });
        }
        if (keyboardHandle) {
          await bindAndReadKeyboard(keyboardHandle, true);
        }
      });
      return;
    }
    await runAction(`已切换场景：${scene.icon} ${scene.name}`, async () => {
      if (mouseHandle && mouseConfig) {
        const adapter = getMouseAdapter(mouseHandle);
        await adapter.setDpiConfig(
          mouseHandle,
          {
            wiredDpiStage: scene.mouseDpiStage,
            wirelessDpiStage: scene.mouseDpiStage,
            dpiStageCount: mouseConfig.dpiStageCount,
            dpiStages: mouseConfig.dpiStages,
            rawReservedByte: mouseConfig.rawReservedByte,
          },
          { readOnly, pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25, onLog: appendLog },
        );
        setMouseConfig({
          ...mouseConfig,
          activeDpiStage: scene.mouseDpiStage,
          wiredDpiStage: scene.mouseDpiStage,
          wirelessDpiStage: scene.mouseDpiStage,
        });
      }
      if (keyboardHandle && keyboardState) {
        const kbAdapter = getKeyboardAdapter(keyboardHandle);
        await kbAdapter.switchProfile(keyboardHandle, scene.keyboardProfileIndex, keyboardState, {
          readOnly,
          onLog: appendLog,
        });
        const refreshed = await kbAdapter.readConfig(keyboardHandle, { readOnly: true, onLog: appendLog });
        setKeyboardState(refreshed);
      }
    });
  };

  // Mouse operations
  const handleSwitchActiveDpiStage = (stageIndex: number) => {
    if (!mouseHandle || !mouseConfig) return;
    handleApplyDpi(mouseConfig.dpiStages, stageIndex, mouseConfig.dpiStageCount);
  };

  const handleApplyDpi = (stages: DpiStage[], activeStage: number, stageCount: number) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction(`鼠标 DPI 已更新（当前档位 ${activeStage + 1} · ${stages[activeStage]?.dpiX} DPI）`, async () => {
      await adapter.setDpiConfig(
        mouseHandle,
        {
          wiredDpiStage: activeStage,
          wirelessDpiStage: activeStage,
          dpiStageCount: stageCount,
          dpiStages: stages,
          rawReservedByte: mouseConfig.rawReservedByte,
        },
        { readOnly, pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25, onLog: appendLog },
      );
      setMouseConfig({
        ...mouseConfig,
        activeDpiStage: activeStage,
        wiredDpiStage: activeStage,
        wirelessDpiStage: activeStage,
        dpiStageCount: stageCount,
        dpiStages: stages,
      });
    });
  };

  const handleSetPollingRate = (wiredHz: number, wirelessHz: number) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction(`回报率已切换为 ${wirelessHz} Hz`, async () => {
      await adapter.setPollingRate(mouseHandle, wiredHz, wirelessHz, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      setMouseConfig({
        ...mouseConfig,
        wiredPollingRateHz: wiredHz,
        wirelessPollingRateHz: wirelessHz,
        pollingRateHz: mouseConfig.battery?.linkState === 'wired' ? wiredHz : wirelessHz,
      });
    });
  };

  const handleSetSensorFlags = (patch: {
    lodMm: number;
    motionSync: boolean;
    angleSnapping: boolean;
    rippleControl: boolean;
  }) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction(`传感器设置已生效（LOD ${patch.lodMm}mm）`, async () => {
      await adapter.setSensorFlags(mouseHandle, patch, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      try {
        localStorage.setItem(`pulsehid-lod-${mouseHandle.info.productId}`, String(patch.lodMm));
      } catch {
        // ignore
      }
      setMouseConfig({ ...mouseConfig, ...patch });
    });
  };

  const handleSetDebounce = (ms: number) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction(`按键防抖已设为 ${ms} ms`, async () => {
      await adapter.setDebounce(mouseHandle, ms, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      setMouseConfig({ ...mouseConfig, debounceMs: ms });
    });
  };

  const handleSetSleepMinutes = (minutes: number) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction(minutes === 0 ? '已关闭自动休眠' : `休眠时间已设为 ${minutes} 分钟`, async () => {
      await adapter.setSleepMinutes(mouseHandle, minutes, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      setMouseConfig({ ...mouseConfig, sleepMinutes: minutes });
    });
  };

  const handleSetButtonMapping = (
    buttonIndex: number,
    mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
  ) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction(`按键 ${buttonIndex + 1} 已映射为「${mapping.label}」`, async () => {
      await adapter.setButtonMapping(mouseHandle, buttonIndex, mapping, mouseConfig.buttons, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      setMouseConfig({
        ...mouseConfig,
        buttons: mouseConfig.buttons.map((b) =>
          b.index === buttonIndex ? { ...b, ...mapping } : b,
        ),
      });
    });
  };

  const handleResetButtons = () => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction('已恢复鼠标出厂 6 键映射', async () => {
      const defaults = await adapter.resetDefaultButtons(mouseHandle, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      setMouseConfig({ ...mouseConfig, buttons: defaults });
    });
  };

  const triggerJsonDownload = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMouseBackup = () => {
    if (!mouseHandle || !mouseConfig) return;
    const backup = getMouseAdapter(mouseHandle).exportBackup(mouseConfig);
    triggerJsonDownload(`pulsehid-${backup.deviceId}-${new Date().toISOString().slice(0, 10)}.json`, backup);
    pushToast('info', '已导出鼠标 JSON 备份文件');
  };

  const handleImportMouseBackup = (backup: MouseConfigBackupV1) => {
    if (!mouseHandle || !mouseConfig) return;
    const adapter = getMouseAdapter(mouseHandle);
    runAction('鼠标 JSON 配置已恢复', async () => {
      const next = await adapter.applyBackup(mouseHandle, backup, mouseConfig, {
        readOnly,
        pacingDelayMs: mouseHandle instanceof MockHidDeviceHandle ? 0 : 25,
        onLog: appendLog,
      });
      setMouseConfig(next);
    });
  };

  // Keyboard operations
  const handleSwitchKbProfile = (profileIndex: number) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`键盘已切换至 Profile ${profileIndex + 1}`, async () => {
      await adapter.switchProfile(keyboardHandle, profileIndex, keyboardState, {
        readOnly,
        onLog: appendLog,
      });
      const refreshed = await adapter.readConfig(keyboardHandle, { readOnly: true, onLog: appendLog });
      setKeyboardState(refreshed);
    });
  };

  const handleToggleMacMode = (macMode: boolean) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`键盘 macOS 模式已${macMode ? '开启' : '关闭'}`, async () => {
      const nextRaw = await adapter.setSettings(
        keyboardHandle,
        keyboardState.activeProfile,
        keyboardState.rawSettingsBlock,
        { macMode },
        { readOnly, onLog: appendLog },
      );
      setKeyboardState({ ...keyboardState, macMode, rawSettingsBlock: nextRaw });
    });
  };

  const handleCommitKbKeys = (updatedKeys: HallEffectKeyConfig[]) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`已写入 ${updatedKeys.length} 颗磁轴按键配置`, async () => {
      await adapter.writeKeyTriggers(keyboardHandle, keyboardState.activeProfile, updatedKeys, {
        readOnly,
        onLog: appendLog,
      });
      const byCode = new Map(updatedKeys.map((k) => [k.keyCode, k]));
      setKeyboardState({
        ...keyboardState,
        keys: keyboardState.keys.map((k) => byCode.get(k.keyCode) ?? k),
      });
    });
  };

  const handleApplySafeTyping = () => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`已恢复全部 ${keyboardState.keys.length} 键为 1.50mm 安全打字档`, async () => {
      const next = await adapter.applySafeTypingPreset(keyboardHandle, keyboardState, {
        readOnly,
        onLog: appendLog,
      });
      setKeyboardState(next);
    });
  };

  const handleSetLighting = (lighting: KeyboardLightingState) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('键盘 RGB 灯光已更新', async () => {
      const nextRaw = await adapter.setLighting(
        keyboardHandle,
        keyboardState.activeProfile,
        keyboardState.rawSettingsBlock,
        lighting,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState({ ...keyboardState, lighting, rawSettingsBlock: nextRaw });
    });
  };

  const handleSetKeyBinding = (layer: 0 | 1, matrixIndex: number, rawBytes: [number, number, number]) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    const label = formatKeyEntryLabel(rawBytes);
    runAction(`已改键（${layer === 0 ? '基础层' : 'Fn层'} → ${label}）`, async () => {
      await adapter.setKeyBinding(keyboardHandle, keyboardState.activeProfile, layer, matrixIndex, rawBytes, {
        readOnly,
        onLog: appendLog,
      });
      const patchList = (list: typeof keyboardState.keymapBase) =>
        list.map((e) =>
          e.matrixIndex === matrixIndex ? { ...e, rawBytes, displayLabel: label, isModified: true } : e,
        );
      setKeyboardState({
        ...keyboardState,
        keymapBase: layer === 0 ? patchList(keyboardState.keymapBase) : keyboardState.keymapBase,
        keymapFn: layer === 1 ? patchList(keyboardState.keymapFn) : keyboardState.keymapFn,
      });
    });
  };

  const handleResetKeyToFactory = (layer: 0 | 1, matrixIndex: number) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('已恢复该键出厂默认映射', async () => {
      const restoredBytes = await adapter.resetKeyToFactory(
        keyboardHandle,
        keyboardState.activeProfile,
        layer,
        matrixIndex,
        keyboardState.factoryKeymapBytes,
        { readOnly, onLog: appendLog },
      );
      const label = formatKeyEntryLabel(restoredBytes);
      const patchList = (list: typeof keyboardState.keymapBase) =>
        list.map((e) =>
          e.matrixIndex === matrixIndex
            ? { ...e, rawBytes: restoredBytes, displayLabel: label, isModified: false }
            : e,
        );
      setKeyboardState({
        ...keyboardState,
        keymapBase: layer === 0 ? patchList(keyboardState.keymapBase) : keyboardState.keymapBase,
        keymapFn: layer === 1 ? patchList(keyboardState.keymapFn) : keyboardState.keymapFn,
      });
    });
  };

  const handleUpdatePointerErgoConfig = async (next: PointerErgoConfigDto) => {
    setBusy(true);
    try {
      const updated = await setMacPointerConfig(next);
      setPointerErgoStatus(updated);
      try {
        localStorage.setItem(POINTER_ERGO_STORAGE_KEY, JSON.stringify(updated.config));
      } catch {
        // ignore
      }
      pushToast('success', 'macOS 鼠标手感设置已实时生效');
    } catch (err) {
      pushToast('warn', String(err));
      getMacPointerStatus().then((st) => st && setPointerErgoStatus(st)).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAccessibility = async () => {
    try {
      const trusted = await requestMacAccessibility();
      const st = await getMacPointerStatus();
      if (st) setPointerErgoStatus(st);
      pushToast(
        trusted ? 'success' : 'info',
        trusted
          ? 'macOS 辅助功能已授权，现在可开启独立鼠标滚轮反转'
          : '已打开系统设置 → 辅助功能，请勾选 PulseHID 后点击「重新检测」',
      );
    } catch (err) {
      pushToast('error', String(err));
    }
  };

  const handleRestorePointerDefault = async () => {
    setBusy(true);
    try {
      const st = await restoreMacPointerDefault();
      setPointerErgoStatus(st);
      try {
        localStorage.removeItem(POINTER_ERGO_STORAGE_KEY);
      } catch {
        // ignore
      }
      pushToast('info', '已恢复 macOS 原始鼠标加速曲线并停止滚轮反转');
    } catch (err) {
      pushToast('error', String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSetSideLighting = (sideLight: KeyboardSideLightingState) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('侧边灯箱设置已更新', async () => {
      const nextRaw = await adapter.setSideLighting(
        keyboardHandle,
        keyboardState.activeProfile,
        keyboardState.rawSettingsBlock,
        sideLight,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState({
        ...keyboardState,
        lighting: { ...keyboardState.lighting, sideLight },
        rawSettingsBlock: nextRaw,
      });
    });
  };

  const handlePreviewLivePerKeyRgb = (perKeyRgb: Record<number, string>) => {
    if (!keyboardHandle || !keyboardState || readOnly) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    const maxSlot = keyboardState.keys.reduce((m, k) => Math.max(m, k.matrixIndex), 67);
    adapter
      .previewLivePerKeyRgb(keyboardHandle, perKeyRgb, maxSlot, { readOnly: false, onLog: appendLog })
      .catch(() => {});
  };

  const handleSavePerKeyRgb = (perKeyRgb: Record<number, string>) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    const maxSlot = keyboardState.keys.reduce((m, k) => Math.max(m, k.matrixIndex), 67);
    runAction('单键自定义 RGB 已写入板载并切入自定义光效', async () => {
      const nextColorBlock = await adapter.writePerKeyRgb(
        keyboardHandle,
        keyboardState.activeProfile,
        perKeyRgb,
        keyboardState.rawKeyColorsBlock,
        maxSlot,
        { readOnly, onLog: appendLog },
      );
      const nextLighting: KeyboardLightingState = { ...keyboardState.lighting, effectId: 0 };
      const nextRawSettings = await adapter.setLighting(
        keyboardHandle,
        keyboardState.activeProfile,
        keyboardState.rawSettingsBlock,
        nextLighting,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState({
        ...keyboardState,
        lighting: nextLighting,
        perKeyRgb,
        rawKeyColorsBlock: nextColorBlock,
        rawSettingsBlock: nextRawSettings,
      });
    });
  };

  const handleSavePairBinding = (
    kind: KeyPairBindingKind,
    keyAMatrix: number,
    keyBMatrix: number,
    socdPriority: SocdPriority,
  ) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`已写入硬件 ${kind.toUpperCase()} 双键配对`, async () => {
      const next = await adapter.savePairBinding(
        keyboardHandle,
        keyboardState,
        kind,
        keyAMatrix,
        keyBMatrix,
        socdPriority,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState(next);
    });
  };

  const handleSaveModTapBinding = (
    matrixIndex: number,
    tapAction: MchoseActionBytes,
    holdAction: MchoseActionBytes,
    holdMs: number,
  ) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`已写入硬件 Mod-Tap（${holdMs}ms）`, async () => {
      const next = await adapter.saveModTapBinding(
        keyboardHandle,
        keyboardState,
        matrixIndex,
        tapAction,
        holdAction,
        holdMs,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState(next);
    });
  };

  const handleSaveToggleBinding = (matrixIndex: number, targetAction: MchoseActionBytes) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('已写入硬件 Toggle 切换锁定', async () => {
      const next = await adapter.saveToggleBinding(
        keyboardHandle,
        keyboardState,
        matrixIndex,
        targetAction,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState(next);
    });
  };

  const handleSaveDksBinding = (
    matrixIndex: number,
    pointsMm: [number, number, number, number],
    actions: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot],
  ) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('已写入硬件 DKS 四段动态键程', async () => {
      const next = await adapter.saveDksBinding(
        keyboardHandle,
        keyboardState,
        matrixIndex,
        pointsMm,
        actions,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState(next);
    });
  };

  const handleRemoveAdvancedBinding = (matrixIndex: number, partnerMatrixIndex?: number) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('已解除高级绑定并恢复出厂键位', async () => {
      const next = await adapter.removeAdvancedBinding(
        keyboardHandle,
        keyboardState,
        matrixIndex,
        partnerMatrixIndex,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState(next);
    });
  };

  const handleSaveMacros = (macros: OnboardMacroSlot[]) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('16 槽板载宏已写入并校验通过', async () => {
      const saved = await adapter.writeMacros(
        keyboardHandle,
        macros,
        keyboardState.macroMemoryBytes,
        { readOnly, onLog: appendLog },
      );
      setKeyboardState({ ...keyboardState, macros: saved });
    });
  };

  const handleBindMacroToKey = (
    matrixIndex: number,
    macroIndex: number,
    mode: OnboardMacroMode,
  ) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction(`已将宏 #${macroIndex + 1} 绑定到选中键位`, async () => {
      await adapter.bindMacroToKey(
        keyboardHandle,
        keyboardState.activeProfile,
        0,
        matrixIndex,
        macroIndex,
        mode,
        { readOnly, onLog: appendLog },
      );
      const refreshed = await adapter.readConfig(keyboardHandle, { readOnly: true, onLog: appendLog });
      setKeyboardState(refreshed);
    });
  };

  const handleExportKbBackup = () => {
    if (!keyboardHandle || !keyboardState) return;
    const backup = getKeyboardAdapter(keyboardHandle).exportBackup(keyboardState);
    triggerJsonDownload(`pulsehid-${backup.deviceId}-${new Date().toISOString().slice(0, 10)}.json`, backup);
    pushToast('info', '已导出磁轴 68 键 JSON 备份');
  };

  const handleImportKbBackup = (backup: HallEffectConfigBackupV1) => {
    if (!keyboardHandle || !keyboardState) return;
    const adapter = getKeyboardAdapter(keyboardHandle);
    runAction('磁轴键盘 JSON 配置已恢复', async () => {
      const next = await adapter.applyBackup(keyboardHandle, backup, keyboardState, {
        readOnly,
        onLog: appendLog,
      });
      setKeyboardState(next);
    });
  };

  const handleSetKbLiveTravelMode = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      const handle = keyboardHandleRef.current;
      const st = keyboardStateRef.current;
      if (!handle || !st || handle instanceof MockHidDeviceHandle) return false;
      if (enabled && readOnlyRef.current) return false;
      try {
        const adapter = getKeyboardAdapter(handle);
        const nextRaw = await adapter.setLiveTravelMode(
          handle,
          st.activeProfile,
          st.rawSettingsBlock,
          enabled,
          { readOnly: false, onLog: appendLog },
        );
        setKeyboardState((prev) => (prev ? { ...prev, rawSettingsBlock: nextRaw } : prev));
        return true;
      } catch {
        return false;
      }
    },
    [appendLog],
  );

  const handleToggleAutostart = async (enabled: boolean) => {
    try {
      const next = await setAutostartEnabled(enabled);
      setAutostart(next);
      pushToast('success', next ? '已开启登录静默自启' : '已关闭登录自启');
    } catch (err) {
      pushToast('error', `设置自启失败：${String(err)}`);
    }
  };

  const handleScanAllDevices = async () => {
    try {
      const list = await transport.listDevices();
      setDiscoveredDevices(list);
      pushToast('info', `扫描到 ${list.length} 个 HID 接口`);
    } catch (err) {
      pushToast('error', String(err));
    }
  };

  const handleSafeFeatureProbe = async (reportId: number) => {
    if (!mouseHandle) return;
    const len = reportId === REPORT_ID_LONG ? LONG_PAYLOAD_LENGTH : SHORT_PAYLOAD_LENGTH;
    try {
      const raw = await mouseHandle.receiveFeatureReport(reportId, len);
      const decoded = decodeInvertedPayload(raw);
      appendLog({
        timestamp: Date.now(),
        direction: 'rx-feature',
        reportId,
        rawHex: formatBytes(raw),
        summary: `只读 GetFeature(${formatHex(reportId, 2)}) 解码: ${formatBytes(decoded.subarray(0, 12))}`,
      });
    } catch (err) {
      pushToast('error', String(err));
    }
  };

  const hasNonVerifiedDevice =
    (mouseSession !== null &&
      (mouseSession.adapter.profile.verificationTier ?? mouseSession.tier) !== 'verified') ||
    (keyboardSession !== null &&
      (keyboardSession.adapter.profile.verificationTier ?? keyboardSession.tier) !== 'verified');

  const activeUnlockDeviceName =
    section === 'keyboard' &&
    keyboardSession &&
    (keyboardSession.adapter.profile.verificationTier ?? keyboardSession.tier) !== 'verified'
      ? keyboardSession.adapter.profile.displayName
      : mouseSession &&
          (mouseSession.adapter.profile.verificationTier ?? mouseSession.tier) !== 'verified'
        ? mouseSession.adapter.profile.displayName
        : keyboardSession?.adapter.profile.displayName ?? '非 Tier 1 认证设备';

  const activeUnlockTier: VerificationTier =
    section === 'keyboard' && keyboardSession
      ? keyboardSession.adapter.profile.verificationTier ?? keyboardSession.tier
      : mouseSession
        ? mouseSession.adapter.profile.verificationTier ?? mouseSession.tier
        : 'experimental';

  const handleRequestToggleReadOnly = (nextReadOnly: boolean) => {
    if (nextReadOnly) {
      setReadOnly(true);
      pushToast('warn', '已开启只读安全锁（禁止写入硬件）');
      return;
    }
    if (hasNonVerifiedDevice) {
      setUnlockModalOpen(true);
      return;
    }
    setReadOnly(false);
    pushToast('info', '已解锁正常读写模式');
  };

  const handleConfirmUnlock = (saveSnapshot: boolean) => {
    if (saveSnapshot) {
      if (section === 'keyboard' && keyboardHandle && keyboardState) {
        const backup = getKeyboardAdapter(keyboardHandle).exportBackup(keyboardState);
        triggerJsonDownload(
          `pulsehid-snapshot-${backup.deviceId}-${new Date().toISOString().slice(0, 10)}.json`,
          backup,
        );
      } else if (mouseHandle && mouseConfig) {
        const backup = getMouseAdapter(mouseHandle).exportBackup(mouseConfig);
        try {
          localStorage.setItem(`pulsehid-auto-snapshot-${backup.deviceId}`, JSON.stringify(backup));
        } catch {
          // ignore
        }
        triggerJsonDownload(
          `pulsehid-snapshot-${backup.deviceId}-${new Date().toISOString().slice(0, 10)}.json`,
          backup,
        );
      }
    }
    setUnlockModalOpen(false);
    setReadOnly(false);
    pushToast(
      'info',
      saveSnapshot ? '已保存配置快照并解锁本次写入' : '已解锁本次会话写入权限',
    );
  };

  const handleBridgedKbAction = (
    successMsg: string,
    fn: (adapter: Extract<ResolvedKeyboardSession, { kind: 'openmouse-bridge' }>['adapter']) => Promise<void>,
  ) => {
    if (!keyboardSession || keyboardSession.kind !== 'openmouse-bridge') return;
    runAction(successMsg, async () => {
      await fn(keyboardSession.adapter);
      const refreshed = await keyboardSession.adapter.readStatus({
        readOnly: true,
        onLog: appendLog,
      });
      setBridgedKbState(refreshed);
    });
  };

  const liveMouseBattery =
    telemetry?.percent && telemetry.percent > 0
      ? telemetry.percent
      : mouseConfig?.battery?.percent && mouseConfig.battery.percent > 0
        ? mouseConfig.battery.percent
        : null;

  return (
    <div className="studio-layout">
      {/* Left Frosted Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">PH</div>
          <div>
            <div className="brand-name">PulseHID</div>
            <div className="brand-sub">
              {runtimeKind === 'tauri' ? 'macOS 原生引擎' : 'WebHID 网页版'} · AGPL-3.0
            </div>
          </div>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-label">
            <span>外设设备</span>
            <button
              className="text-btn"
              disabled={busy}
              onClick={() => autoDiscoverAll(false)}
              title="重新扫描已插入的鼠键"
            >
              ↻ 扫描
            </button>
          </div>

          <button
            className={`device-nav-card ${section === 'mouse' ? 'active' : ''}`}
            onClick={() => setSection('mouse')}
          >
            <div className="device-nav-left">
              <span className={`pulse-dot ${mouseHandle ? 'green' : 'gray'}`} />
              <div>
                <div className="device-nav-title">
                  {mouseSession?.adapter.profile.displayName ??
                    (mouseHandle ? mouseHandle.info.productName : '鼠标（未连接）')}
                </div>
                <div className="device-nav-meta">
                  {mouseConfig
                    ? `${mouseConfig.dpiStages[mouseConfig.activeDpiStage]?.dpiX ?? 800} DPI · ${mouseConfig.wirelessPollingRateHz}Hz`
                    : '支持 100+ 电竞鼠标'}
                </div>
              </div>
            </div>
            <BatteryRing percent={liveMouseBattery} />
          </button>

          <button
            className={`device-nav-card ${section === 'keyboard' ? 'active' : ''}`}
            onClick={() => setSection('keyboard')}
          >
            <div className="device-nav-left">
              <span className={`pulse-dot ${keyboardHandle ? 'green' : 'gray'}`} />
              <div>
                <div className="device-nav-title">
                  {bridgedKbState
                    ? bridgedKbState.name
                    : keyboardSession?.kind === 'native-hall-effect'
                      ? keyboardSession.adapter.profile.displayName
                      : keyboardHandle
                        ? keyboardHandle.info.productName
                        : '键盘（未连接）'}
                </div>
                <div className="device-nav-meta">
                  {keyboardState
                    ? `Profile ${keyboardState.activeProfile + 1} · ${keyboardState.macMode ? 'Mac' : 'Win'}`
                    : bridgedKbState
                      ? `${bridgedKbState.brand} · 桥接`
                      : '30 款迈从 + 16 品牌'}
                </div>
              </div>
            </div>
            <span className="kb-mini-pill">
              {bridgedKbState
                ? bridgedKbState.brand.slice(0, 3).toUpperCase()
                : keyboardState
                  ? String(keyboardState.keys.length)
                  : 'HE'}
            </span>
          </button>

          <button
            className={`device-nav-card ${section === 'pointer' ? 'active' : ''}`}
            onClick={() => setSection('pointer')}
          >
            <div className="device-nav-left">
              <span
                className={`pulse-dot ${
                  pointerErgoStatus?.effective_accel_disabled || pointerErgoStatus?.scroll_tap_running
                    ? 'green'
                    : 'gray'
                }`}
              />
              <div>
                <div className="device-nav-title">macOS 鼠标手感</div>
                <div className="device-nav-meta">
                  {pointerErgoStatus?.effective_accel_disabled
                    ? '线性无加速'
                    : '系统默认曲线'}
                  {pointerErgoStatus?.scroll_tap_running ? ' · 滚轮反转' : ''}
                </div>
              </div>
            </div>
            <span className="kb-mini-pill">MAC</span>
          </button>

          <button
            className={`device-nav-card ${section === 'autoscene' ? 'active' : ''}`}
            onClick={() => setSection('autoscene')}
          >
            <div className="device-nav-left">
              <span className={`pulse-dot ${autoSceneState.enabled ? 'green' : 'gray'}`} />
              <div>
                <div className="device-nav-title">App 自动场景联动</div>
                <div className="device-nav-meta">
                  {autoSceneState.enabled
                    ? `已启用 · ${autoSceneState.rules.filter((r) => r.enabled).length} 条规则`
                    : 'macOS 前台应用自动切换'}
                </div>
              </div>
            </div>
            <span className="kb-mini-pill">APP</span>
          </button>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-label">
            <span>键鼠联合场景</span>
            <button
              className="text-btn"
              onClick={() => {
                const id = `scene-${Date.now()}`;
                persistScenes([
                  ...scenes,
                  { id, name: '自定义场景', icon: '⚡', mouseDpiStage: 0, keyboardProfileIndex: 2 },
                ]);
                setEditingSceneId(id);
              }}
            >
              + 新增
            </button>
          </div>

          <div className="scene-list">
            {scenes.map((sc) => {
              const isEditing = editingSceneId === sc.id;
              return (
                <div
                  key={sc.id}
                  className={`scene-card ${activeSceneId === sc.id ? 'active' : ''}`}
                >
                  {isEditing ? (
                    <div className="scene-editor">
                      <input
                        className="mini-input"
                        value={sc.name}
                        onChange={(e) =>
                          persistScenes(
                            scenes.map((s) => (s.id === sc.id ? { ...s, name: e.target.value } : s)),
                          )
                        }
                      />
                      <div className="scene-editor-row">
                        <select
                          className="mini-input"
                          value={sc.mouseDpiStage}
                          onChange={(e) =>
                            persistScenes(
                              scenes.map((s) =>
                                s.id === sc.id ? { ...s, mouseDpiStage: Number(e.target.value) } : s,
                              ),
                            )
                          }
                        >
                          {[0, 1, 2, 3, 4, 5].map((i) => (
                            <option key={i} value={i}>
                              鼠标档位 {i + 1}
                            </option>
                          ))}
                        </select>
                        <select
                          className="mini-input"
                          value={sc.keyboardProfileIndex}
                          onChange={(e) =>
                            persistScenes(
                              scenes.map((s) =>
                                s.id === sc.id
                                  ? { ...s, keyboardProfileIndex: Number(e.target.value) }
                                  : s,
                              ),
                            )
                          }
                        >
                          {[0, 1, 2, 3].map((i) => (
                            <option key={i} value={i}>
                              键盘 P{i + 1}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="row" style={{ marginBottom: 0 }}>
                        {scenes.length > 1 && (
                          <button
                            className="text-btn danger-text"
                            onClick={() => {
                              persistScenes(scenes.filter((s) => s.id !== sc.id));
                              setEditingSceneId(null);
                            }}
                          >
                            删除
                          </button>
                        )}
                        <button className="text-btn" onClick={() => setEditingSceneId(null)}>
                          完成
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="scene-card-row">
                      <button
                        className="scene-trigger"
                        disabled={busy}
                        onClick={() => handleApplyScene(sc)}
                      >
                        <span className="scene-icon">{sc.icon}</span>
                        <div>
                          <div className="scene-name">{sc.name}</div>
                          <div className="scene-sub">
                            鼠档{sc.mouseDpiStage + 1} · 键P{sc.keyboardProfileIndex + 1}
                          </div>
                        </div>
                      </button>
                      <button
                        className="icon-btn"
                        title="自定义场景映射"
                        onClick={() => setEditingSceneId(sc.id)}
                      >
                        ✎
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="theme-switcher" role="group" aria-label="界面外观切换">
            {(
              [
                ['system', '自动'],
                ['light', '浅色'],
                ['dark', '深色'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`theme-seg-btn ${themePref === mode ? 'active' : ''}`}
                onClick={() => handleChangeThemePref(mode)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="lock-toggle">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(e) => handleRequestToggleReadOnly(e.target.checked)}
            />
            <span>{readOnly ? '🔒 只读保护中' : '🔓 正常读写模式'}</span>
          </label>

          <div className="footer-btn-row">
            <button
              className={`btn ghost ${section === 'inspector' ? 'active-btn' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setSection('inspector')}
            >
              HID 诊断
            </button>
            <button
              className="btn ghost"
              style={{ flex: 1 }}
              onClick={() => setReportModalOpen(true)}
            >
              上报设备
            </button>
          </div>

          <div className="footer-meta-row">
            <button
              className="text-btn"
              disabled={busy}
              onClick={handleStartDualVirtualDemo}
            >
              加载双设备虚拟演示
            </button>
            <a
              className="agpl-source-link"
              href="https://github.com/GRERAT666708/pulsehid"
              target="_blank"
              rel="noopener noreferrer"
              title="PulseHID 完整源码（GNU AGPL-3.0-or-later）"
            >
              开源源码 ↗
            </a>
          </div>
        </div>
      </aside>

      {/* Right Main Workspace */}
      <main className="workspace">
        {section === 'mouse' && (
          <MousePanel
            runtimeKind={runtimeKind}
            readOnly={readOnly}
            busy={busy}
            handle={mouseHandle}
            profile={mouseSession?.adapter.profile ?? null}
            protocolSource={mouseSession?.kind ?? 'native'}
            verificationTier={
              mouseSession?.adapter.profile.verificationTier ?? mouseSession?.tier ?? 'verified'
            }
            config={mouseConfig}
            telemetry={telemetry}
            btBatteries={btBatteries}
            autostart={autostart}
            onConnectMouse={handleConnectMouse}
            onLoadVirtualMouse={() => bindAndReadMouse(createVirtualA7Handle(), false)}
            onOpenDeviceReport={() => setReportModalOpen(true)}
            onToggleAutostart={handleToggleAutostart}
            onRefresh={() => mouseHandle && bindAndReadMouse(mouseHandle, false, mouseSession ?? undefined)}
            onSwitchActiveDpiStage={handleSwitchActiveDpiStage}
            onApplyDpi={handleApplyDpi}
            onSetPollingRate={handleSetPollingRate}
            onSetSensorFlags={handleSetSensorFlags}
            onSetDebounce={handleSetDebounce}
            onSetSleepMinutes={handleSetSleepMinutes}
            onSetButtonMapping={handleSetButtonMapping}
            onResetButtons={handleResetButtons}
            onExportBackup={handleExportMouseBackup}
            onImportBackup={handleImportMouseBackup}
          />
        )}

        {section === 'keyboard' &&
          (keyboardSession?.kind === 'openmouse-bridge' && keyboardHandle && bridgedKbState ? (
            <BridgedKeyboardPanel
              readOnly={readOnly}
              busy={busy}
              tier={keyboardSession.adapter.profile.verificationTier ?? keyboardSession.tier}
              handle={keyboardHandle}
              state={bridgedKbState}
              onRefresh={() => bindAndReadKeyboard(keyboardHandle, false, keyboardSession)}
              onSetActiveProfile={(slot) =>
                handleBridgedKbAction(`已切换至 Profile ${slot + 1}`, (ad) =>
                  ad.setActiveProfile(slot, { readOnly, onLog: appendLog }),
                )
              }
              onSetPollingRate={(hz) =>
                handleBridgedKbAction(`键盘回报率已设为 ${hz} Hz`, (ad) =>
                  ad.setPollingRate(hz, { readOnly, onLog: appendLog }),
                )
              }
              onSetBrightness={(v) =>
                handleBridgedKbAction(`背光亮度已设为 ${v}`, (ad) =>
                  ad.setBrightness(v, { readOnly, onLog: appendLog }),
                )
              }
              onSetLightingEffect={(ef) =>
                handleBridgedKbAction(`已切换灯效：${ef}`, (ad) =>
                  ad.setLightingEffect(ef, { readOnly, onLog: appendLog }),
                )
              }
              onOpenDeviceReport={() => setReportModalOpen(true)}
            />
          ) : (
            <HallEffectPanel
              resolvedTheme={resolvedTheme}
              readOnly={readOnly}
              busy={busy}
              handle={keyboardHandle}
              profile={keyboardSession?.adapter.profile ?? null}
              verificationTier={
                keyboardSession?.adapter.profile.verificationTier ?? keyboardSession?.tier ?? 'verified'
              }
              state={keyboardState}
              onConnectKeyboard={handleConnectKeyboard}
              onLoadVirtualKeyboard={() => bindAndReadKeyboard(createVirtualAce68Handle(), false)}
              onOpenDeviceReport={() => setReportModalOpen(true)}
              onRefresh={() =>
                keyboardHandle &&
                bindAndReadKeyboard(keyboardHandle, false, keyboardSession ?? undefined)
              }
              onSwitchProfile={handleSwitchKbProfile}
              onToggleMacMode={handleToggleMacMode}
              onCommitKeys={handleCommitKbKeys}
              onApplySafeTypingPreset={handleApplySafeTyping}
              onSetLighting={handleSetLighting}
              onSetSideLighting={handleSetSideLighting}
              onPreviewLivePerKeyRgb={handlePreviewLivePerKeyRgb}
              onSavePerKeyRgb={handleSavePerKeyRgb}
              onSetKeyBinding={handleSetKeyBinding}
              onResetKeyToFactory={handleResetKeyToFactory}
              onSavePairBinding={handleSavePairBinding}
              onSaveModTapBinding={handleSaveModTapBinding}
              onSaveToggleBinding={handleSaveToggleBinding}
              onSaveDksBinding={handleSaveDksBinding}
              onRemoveAdvancedBinding={handleRemoveAdvancedBinding}
              onSaveMacros={handleSaveMacros}
              onBindMacroToKey={handleBindMacroToKey}
              onExportBackup={handleExportKbBackup}
              onImportBackup={handleImportKbBackup}
              onSetLiveTravelMode={handleSetKbLiveTravelMode}
            />
          ))}

        {section === 'pointer' && (
          <PointerErgoPanel
            runtimeKind={runtimeKind}
            status={pointerErgoStatus}
            busy={busy}
            onUpdateConfig={handleUpdatePointerErgoConfig}
            onRefreshStatus={() =>
              getMacPointerStatus().then((st) => st && setPointerErgoStatus(st)).catch(() => {})
            }
            onRequestAccessibility={handleRequestAccessibility}
            onRestoreDefault={handleRestorePointerDefault}
          />
        )}

        {section === 'autoscene' && (
          <AutoScenePanel
            runtimeKind={runtimeKind}
            scenes={scenes}
            state={autoSceneState}
            frontmostApp={frontmostApp}
            readOnly={readOnly}
            onChange={persistAutoSceneState}
          />
        )}

        {section === 'inspector' && (
          <section className="card fade-in">
            <div className="row">
              <h2 style={{ margin: 0 }}>HID 只读诊断与实时报文日志</h2>
              <div className="badge-row">
                <button className="btn primary" onClick={() => setReportModalOpen(true)}>
                  上报我的设备（脱敏导出）
                </button>
                <button className="btn" onClick={handleScanAllDevices}>
                  扫描当前 HID 接口
                </button>
                <button
                  className="btn"
                  disabled={!mouseHandle}
                  onClick={() => handleSafeFeatureProbe(REPORT_ID_SHORT)}
                >
                  只读 GetFeature 0x11
                </button>
                <button
                  className="btn"
                  disabled={!mouseHandle}
                  onClick={() => handleSafeFeatureProbe(REPORT_ID_LONG)}
                >
                  只读 GetFeature 0x12
                </button>
              </div>
            </div>

            {discoveredDevices.length > 0 && (
              <div className="log-box" style={{ marginBottom: 12 }}>
                {discoveredDevices.map((d) => (
                  <div key={d.info.id}>
                    {formatHex(d.info.vendorId)}:{formatHex(d.info.productId)} | Page{' '}
                    {formatHex(d.info.usagePage)} Usage {formatHex(d.info.usage)} | Iface{' '}
                    {d.info.interfaceNumber ?? '-'} | {d.info.productName}
                  </div>
                ))}
              </div>
            )}

            <div className="log-box">
              {logs.length === 0 ? (
                <div className="muted">暂无报文日志。连接设备或进行调参后将实时记录 TX/RX 帧。</div>
              ) : (
                logs.map((entry, idx) => (
                  <div key={`${entry.timestamp}-${idx}`}>
                    [{entry.direction}] id={formatHex(entry.reportId, 2)} | {entry.summary} | {entry.rawHex}
                  </div>
                ))
              )}
            </div>

            <div className="notice">
              合规声明：PulseHID 为独立 <strong>GNU AGPL-3.0-or-later</strong> 开源社区项目（多品牌协议桥接由 <code>@openmouse/protocol</code> 与 <code>@openmouse/keyboard-protocol</code> 驱动），与迈从（MCHOSE）及任何外设厂商无官方关联。本项目永久不提供固件刷写（OTA/DFU）或底层出厂磁力校准写入功能。
            </div>
          </section>
        )}
      </main>

      <WriteUnlockModal
        open={unlockModalOpen}
        deviceName={activeUnlockDeviceName}
        tier={activeUnlockTier}
        canAutoBackup={Boolean(
          (section === 'keyboard' && keyboardHandle && keyboardState) ||
            (mouseHandle && mouseConfig),
        )}
        onConfirm={handleConfirmUnlock}
        onCancel={() => setUnlockModalOpen(false)}
      />

      <DeviceReportModal
        open={reportModalOpen}
        runtimeKind={runtimeKind}
        transport={transport}
        appVersion="0.3.0"
        onClose={() => setReportModalOpen(false)}
        onToast={pushToast}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
