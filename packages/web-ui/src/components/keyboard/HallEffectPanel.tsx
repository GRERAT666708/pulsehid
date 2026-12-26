import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  formatHex,
  MockHidDeviceHandle,
  type DeviceProfileDefinition,
  type DksActionSlot,
  type HallEffectCapabilities,
  type HallEffectConfigBackupV1,
  type HallEffectConfigState,
  type HallEffectKeyConfig,
  type HidDeviceHandle,
  type KeyboardLightingState,
  type KeyboardSideLightingState,
  type KeyPairBindingKind,
  type MchoseActionBytes,
  type OnboardMacroMode,
  type OnboardMacroSlot,
  type SocdPriority,
  type VerificationTier,
} from '@pulsehid/hid-core';
import {
  BULK_LOW_ACTUATION_WARNING_MM,
  decodeLiveTravelReport,
  KB_LIGHTING_EFFECTS,
  KEYMAP_QUICK_PRESETS,
  resolveKeyCodeFromFactoryEntry,
  SUPPORTED_BRAND_CATALOG,
} from '@pulsehid/protocols';
import {
  isTauriRuntime,
  startKbTravelStream,
  stopKbTravelStream,
  subscribeKbTravelBatch,
  subscribeWindowDidShow,
  subscribeWindowWillHide,
} from '../../transports/tauri.js';
import { useI18n } from '../../i18n/index.js';
import {
  localizeBrandChip,
  localizeDeviceDisplayName,
  localizeKeyEntryDisplayLabel,
  localizeKeymapPresetLabel,
  localizeLightingEffect,
} from '../../i18n/catalog-l10n.js';
import { FloatingSaveBar } from '../common/FloatingSaveBar.js';
import { VerificationBadge } from '../common/VerificationBadge.js';
import { AdvancedKeysPanel } from './AdvancedKeysPanel.js';
import { HallEffectBoard, type KeyboardVisualTheme } from './HallEffectBoard.js';
import { MacroEditorPanel } from './MacroEditorPanel.js';
import { MagneticSwitchSvg } from './MagneticSwitchSvg.js';
import { PerKeyRgbEditor } from './PerKeyRgbEditor.js';

export interface HallEffectPanelProps {
  resolvedTheme: 'light' | 'dark';
  readOnly: boolean;
  busy: boolean;
  handle: HidDeviceHandle | null;
  availableKeyboards?: Array<{ id: string; label: string }>;
  onSelectKeyboard?: (id: string) => void;
  profile?: DeviceProfileDefinition | null;
  verificationTier?: VerificationTier;
  state: HallEffectConfigState | null;
  onConnectKeyboard: () => void;
  onLoadVirtualKeyboard: () => void;
  onOpenDeviceReport?: () => void;
  onRefresh: () => void;
  onSwitchProfile: (profileIndex: number) => void;
  onToggleMacMode: (macMode: boolean) => void;
  onCommitKeys: (updatedKeys: HallEffectKeyConfig[]) => void;
  onApplySafeTypingPreset: () => void;
  onSetLighting: (lighting: KeyboardLightingState) => void;
  onSetSideLighting: (sideLight: KeyboardSideLightingState) => void;
  onPreviewLivePerKeyRgb: (perKeyRgb: Record<number, string>) => void;
  onSavePerKeyRgb: (perKeyRgb: Record<number, string>) => void;
  onSetKeyBinding: (layer: 0 | 1, matrixIndex: number, rawBytes: MchoseActionBytes) => void;
  onResetKeyToFactory: (layer: 0 | 1, matrixIndex: number) => void;
  onSavePairBinding: (
    kind: KeyPairBindingKind,
    keyAMatrix: number,
    keyBMatrix: number,
    socdPriority: SocdPriority,
  ) => void;
  onSaveModTapBinding: (
    matrixIndex: number,
    tapAction: MchoseActionBytes,
    holdAction: MchoseActionBytes,
    holdMs: number,
  ) => void;
  onSaveToggleBinding: (matrixIndex: number, targetAction: MchoseActionBytes) => void;
  onSaveDksBinding: (
    matrixIndex: number,
    pointsMm: [number, number, number, number],
    actions: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot],
  ) => void;
  onRemoveAdvancedBinding: (matrixIndex: number, partnerMatrixIndex?: number) => void;
  onSaveMacros: (macros: OnboardMacroSlot[]) => void;
  onBindMacroToKey: (matrixIndex: number, macroIndex: number, mode: OnboardMacroMode) => void;
  onExportBackup: () => void;
  onImportBackup: (backup: HallEffectConfigBackupV1) => void;
  onSetLiveTravelMode: (enabled: boolean) => Promise<boolean>;
}

type KbSubTab = 'trigger' | 'keymap' | 'advanced' | 'macros' | 'lighting';
type KbThemePref = 'auto' | KeyboardVisualTheme;

const ACTUATION_PRESETS = [0.2, 0.4, 0.8, 1.2, 1.5, 2.0];
const COLOR_SWATCHES = ['#3b82f6', '#10b981', '#06b6d4', '#8b5cf6', '#ec4899', '#f59e0b', '#ef4444', '#ffffff'];

const LIVE_WAKE_THRESHOLD_MM = 0.35;
const LIVE_WAKE_SUSTAIN_MS = 30;
const LIVE_STALE_SHALLOW_MS = 450;

interface LiveKeyTracker {
  awake: boolean;
  candidateSince: number | null;
  lastMm: number;
  lastDirection: number;
  lastSeenAt: number;
}

export function HallEffectPanel({
  resolvedTheme,
  readOnly,
  busy,
  handle,
  availableKeyboards = [],
  onSelectKeyboard,
  profile,
  verificationTier = 'verified',
  state,
  onConnectKeyboard,
  onLoadVirtualKeyboard,
  onOpenDeviceReport,
  onRefresh,
  onSwitchProfile,
  onToggleMacMode,
  onCommitKeys,
  onApplySafeTypingPreset,
  onSetLighting,
  onSetSideLighting,
  onPreviewLivePerKeyRgb,
  onSavePerKeyRgb,
  onSetKeyBinding,
  onResetKeyToFactory,
  onSavePairBinding,
  onSaveModTapBinding,
  onSaveToggleBinding,
  onSaveDksBinding,
  onRemoveAdvancedBinding,
  onSaveMacros,
  onBindMacroToKey,
  onExportBackup,
  onImportBackup,
  onSetLiveTravelMode,
}: HallEffectPanelProps) {
  const { locale, pick } = useI18n();
  const [subTab, setSubTab] = useState<KbSubTab>('trigger');
  const [kbThemePref, setKbThemePref] = useState<KbThemePref>(() => {
    try {
      const saved = localStorage.getItem('pulsehid-kb-theme') ?? localStorage.getItem('openhid-kb-theme');
      if (saved === 'auto' || saved === 'oblivion' || saved === 'silver' || saved === 'obsidian') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'auto';
  });
  const effectiveKbTheme: KeyboardVisualTheme =
    kbThemePref === 'auto' ? (resolvedTheme === 'light' ? 'silver' : 'oblivion') : kbThemePref;

  const [keymapLayer, setKeymapLayer] = useState<0 | 1>(0);
  const [selectedCodes, setSelectedCodes] = useState<string[]>(['KeyW']);
  const [pressedCodes, setPressedCodes] = useState<Set<string>>(() => new Set());
  const [confirmBulkDanger, setConfirmBulkDanger] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [triggerDirty, setTriggerDirty] = useState(false);
  const [draftBrightness, setDraftBrightness] = useState<number | null>(null);
  const [draftSpeed, setDraftSpeed] = useState<number | null>(null);

  // Per-Key RGB painter state
  const [paintMode, setPaintMode] = useState(false);
  const [brushColor, setBrushColor] = useState('#38bdf8');
  const [liveRamPreview, setLiveRamPreview] = useState(true);
  const [draftPerKeyRgb, setDraftPerKeyRgb] = useState<Record<number, string>>({});
  const [perKeyDirty, setPerKeyDirty] = useState(false);
  const livePreviewTimerRef = useRef<number | null>(null);

  // Live hardware analog key-travel telemetry state (0xA0 reports)
  const [liveTravelWanted, setLiveTravelWanted] = useState(true);
  const [liveTrackingActive, setLiveTrackingActive] = useState(false);
  const [resumeLiveTick, setResumeLiveTick] = useState(0);
  const [followPressedKey, setFollowPressedKey] = useState(true);
  const [activeLiveKeyCode, setActiveLiveKeyCode] = useState<string | null>(null);
  const [liveTravelMap, setLiveTravelMap] = useState<Record<string, number>>({});
  const travelBufferRef = useRef<Record<string, number>>({});
  const travelDirtyRef = useRef(false);
  const keyTrackersRef = useRef<Map<string, LiveKeyTracker>>(new Map());
  const liveEnabledOnDeviceRef = useRef(false);

  const [draftActuation, setDraftActuation] = useState<number>(1.5);
  const [draftRtEnabled, setDraftRtEnabled] = useState<boolean>(false);
  const [draftContinuousRt, setDraftContinuousRt] = useState<boolean>(false);
  const [draftRtPress, setDraftRtPress] = useState<number>(0.3);
  const [draftRtRelease, setDraftRtRelease] = useState<number>(0.3);
  const [draftTopDz, setDraftTopDz] = useState<number>(0.1);
  const [draftBottomDz, setDraftBottomDz] = useState<number>(0.1);

  const isRealKeyboard = Boolean(handle && !(handle instanceof MockHidDeviceHandle));
  const heCaps: HallEffectCapabilities | null =
    profile?.capabilities.kind === 'hall-effect-keyboard' ? profile.capabilities : null;

  useEffect(() => {
    if (!state) return;
    setDraftPerKeyRgb(state.perKeyRgb ?? {});
    setPerKeyDirty(false);
  }, [state?.perKeyRgb, state?.activeProfile]);

  useEffect(() => {
    if (subTab !== 'lighting') {
      setPaintMode(false);
      if (livePreviewTimerRef.current !== null) {
        window.clearTimeout(livePreviewTimerRef.current);
        livePreviewTimerRef.current = null;
      }
    }
    return () => {
      if (livePreviewTimerRef.current !== null) {
        window.clearTimeout(livePreviewTimerRef.current);
        livePreviewTimerRef.current = null;
      }
    };
  }, [subTab]);

  const primarySelected = useMemo(() => {
    if (!state) return null;
    const code = selectedCodes[0];
    return state.keys.find((k) => k.keyCode === code) ?? state.keys[0] ?? null;
  }, [state, selectedCodes]);

  const displayedSwitchKey = useMemo(() => {
    if (!state) return null;
    if (liveTrackingActive && followPressedKey && activeLiveKeyCode) {
      const found = state.keys.find((k) => k.keyCode === activeLiveKeyCode);
      if (found) return found;
    }
    return primarySelected;
  }, [state, liveTrackingActive, followPressedKey, activeLiveKeyCode, primarySelected]);

  useEffect(() => {
    if (!primarySelected) return;
    setDraftActuation(primarySelected.actuationMm);
    setDraftRtEnabled(primarySelected.rapidTriggerEnabled);
    setDraftContinuousRt(primarySelected.continuousRt);
    setDraftRtPress(primarySelected.rtPressMm);
    setDraftRtRelease(primarySelected.rtReleaseMm);
    setDraftTopDz(primarySelected.topDeadZoneMm);
    setDraftBottomDz(primarySelected.bottomDeadZoneMm);
    setTriggerDirty(false);
    setConfirmBulkDanger(false);
  }, [primarySelected?.keyCode, state?.activeProfile]);

  // 60fps RAF flush for 0xA0 live travel tracking
  useEffect(() => {
    if (!liveTrackingActive) {
      travelBufferRef.current = {};
      keyTrackersRef.current.clear();
      travelDirtyRef.current = false;
      setLiveTravelMap({});
      setActiveLiveKeyCode(null);
      return;
    }
    let rafId = 0;
    const pump = () => {
      const now = performance.now();
      keyTrackersRef.current.forEach((tr, keyCode) => {
        if (
          !tr.awake &&
          tr.candidateSince !== null &&
          tr.lastMm >= LIVE_WAKE_THRESHOLD_MM &&
          now - tr.candidateSince >= LIVE_WAKE_SUSTAIN_MS
        ) {
          tr.awake = true;
          travelBufferRef.current[keyCode] = tr.lastMm;
          travelDirtyRef.current = true;
          if (tr.lastDirection === 0x01) {
            setActiveLiveKeyCode((cur) => (cur === keyCode ? cur : keyCode));
          }
        }
        if (!tr.awake && tr.candidateSince !== null && now - tr.lastSeenAt > 180) {
          tr.candidateSince = null;
          tr.lastMm = 0;
        }
        if (tr.awake && tr.lastMm < 1.2 && now - tr.lastSeenAt > LIVE_STALE_SHALLOW_MS) {
          tr.awake = false;
          tr.candidateSince = null;
          tr.lastMm = 0;
          delete travelBufferRef.current[keyCode];
          travelDirtyRef.current = true;
        }
      });

      if (travelDirtyRef.current) {
        travelDirtyRef.current = false;
        setLiveTravelMap({ ...travelBufferRef.current });
      }
      rafId = requestAnimationFrame(pump);
    };
    rafId = requestAnimationFrame(pump);
    return () => cancelAnimationFrame(rafId);
  }, [liveTrackingActive]);

  // Manage real-time hardware analog travel telemetry lifecycle (0xA0)
  useEffect(() => {
    const shouldRun = Boolean(
      isRealKeyboard && handle && state && subTab === 'trigger' && liveTravelWanted && !readOnly,
    );
    if (!shouldRun || !handle) {
      setLiveTrackingActive(false);
      return;
    }

    let cancelled = false;
    let unlistenBatch: (() => void) | null = null;
    let unlistenHide: (() => void) | null = null;
    let unlistenShow: (() => void) | null = null;
    let unlistenWebHid: (() => void) | null = null;

    const ingestSample = (
      entry: [number, number, number],
      rawTravel: number,
      detailByte: number,
      direction: number,
    ) => {
      if (rawTravel > 42) return;
      const keyCode = resolveKeyCodeFromFactoryEntry(entry);
      if (!keyCode) return;

      const now = performance.now();
      let tr = keyTrackersRef.current.get(keyCode);
      if (!tr) {
        tr = { awake: false, candidateSince: null, lastMm: 0, lastDirection: 0xff, lastSeenAt: now };
        keyTrackersRef.current.set(keyCode, tr);
      }

      if (!tr.awake && direction === 0xff && detailByte <= 0x10 && rawTravel > 0) {
        return;
      }

      const mm = Math.max(0, Math.min(4.0, Math.round((rawTravel / 10) * 100) / 100));
      tr.lastSeenAt = now;
      tr.lastDirection = direction;
      tr.lastMm = mm;

      if (!tr.awake) {
        if (mm >= LIVE_WAKE_THRESHOLD_MM && direction === 0x01) {
          if (tr.candidateSince === null) {
            tr.candidateSince = now;
            return;
          }
          if (now - tr.candidateSince < LIVE_WAKE_SUSTAIN_MS) {
            return;
          }
          tr.awake = true;
        } else {
          tr.candidateSince = null;
          return;
        }
      } else if (mm <= 0.1) {
        tr.awake = false;
        tr.candidateSince = null;
      }

      const prev = travelBufferRef.current[keyCode] ?? 0;
      const nextVal = tr.awake ? mm : 0;
      if (Math.abs(prev - nextVal) >= 0.01 || (nextVal === 0 && prev !== 0)) {
        if (nextVal <= 0.1) {
          delete travelBufferRef.current[keyCode];
        } else {
          travelBufferRef.current[keyCode] = nextVal;
        }
        travelDirtyRef.current = true;
      }
      if (tr.awake && nextVal >= LIVE_WAKE_THRESHOLD_MM && direction === 0x01) {
        setActiveLiveKeyCode((cur) => (cur === keyCode ? cur : keyCode));
      }
    };

    const shutdownHardware = () => {
      if (isTauriRuntime()) {
        stopKbTravelStream().catch(() => {});
      }
      if (liveEnabledOnDeviceRef.current) {
        liveEnabledOnDeviceRef.current = false;
        onSetLiveTravelMode(false).catch(() => {});
      }
    };

    const onVisibility = () => {
      if (document.hidden && liveEnabledOnDeviceRef.current) {
        shutdownHardware();
        setLiveTrackingActive(false);
      } else if (!document.hidden && !liveEnabledOnDeviceRef.current) {
        setResumeLiveTick((t) => t + 1);
      }
    };

    (async () => {
      try {
        const ok = await onSetLiveTravelMode(true);
        if (cancelled) {
          if (ok) onSetLiveTravelMode(false).catch(() => {});
          return;
        }
        if (!ok) {
          setLiveTrackingActive(false);
          return;
        }
        liveEnabledOnDeviceRef.current = true;
        setLiveTrackingActive(true);

        if (isTauriRuntime()) {
          unlistenBatch = await subscribeKbTravelBatch((samples) => {
            for (const s of samples) {
              ingestSample(s.entry, s.raw_travel, s.detail_byte, s.direction);
            }
          });
          unlistenHide = await subscribeWindowWillHide(() => {
            shutdownHardware();
            setLiveTrackingActive(false);
          });
          unlistenShow = await subscribeWindowDidShow(() => {
            if (!liveEnabledOnDeviceRef.current) {
              setResumeLiveTick((t) => t + 1);
            }
          });
          if (!cancelled) {
            await startKbTravelStream(handle.info.id);
          }
        } else {
          unlistenWebHid = handle.onInputReport((_rid, data) => {
            const decoded = decodeLiveTravelReport(data);
            if (decoded) {
              ingestSample(decoded.entry, decoded.rawTravel, decoded.detailByte, decoded.direction);
            }
          });
        }
      } catch {
        if (!cancelled) setLiveTrackingActive(false);
      }
    })();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', shutdownHardware);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', shutdownHardware);
      unlistenBatch?.();
      unlistenHide?.();
      unlistenShow?.();
      unlistenWebHid?.();
      setLiveTrackingActive(false);
      shutdownHardware();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRealKeyboard, handle?.info.id, state?.activeProfile, subTab, liveTravelWanted, readOnly, resumeLiveTick]);

  useEffect(() => {
    const clearAllPressed = () => {
      setPressedCodes((prev) => (prev.size === 0 ? prev : new Set()));
    };
    const onDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      setPressedCodes((prev) => {
        if (prev.has(e.code)) return prev;
        const next = new Set(prev);
        next.add(e.code);
        return next;
      });
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Meta') {
        clearAllPressed();
        return;
      }
      setPressedCodes((prev) => {
        if (!prev.has(e.code)) return prev;
        const next = new Set(prev);
        next.delete(e.code);
        return next;
      });
    };
    const onVisChange = () => {
      if (document.hidden) clearAllPressed();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', clearAllPressed);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', clearAllPressed);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  if (!state) {
    const kbBrands = SUPPORTED_BRAND_CATALOG.find((g) => g.category === 'keyboard');
    return (
      <section className="card empty-hero">
        <div className="empty-icon">⌨️</div>
        <h2>{pick('尚未检测到兼容磁轴 / 客制化键盘', 'No Compatible Hall-Effect / Custom Keyboard Detected')}</h2>
        <p className="muted" style={{ maxWidth: 560, textAlign: 'center' }}>
          {pick(
            <>
              插入 USB-C 键盘后将自动发现：<strong>全部 30 款迈从 glw 磁轴键盘</strong>（Ace 60 / Ace 68 / Ace 75 / Jet 75 / Mix 87 / G75 / G87 / K99 等）将直连原生磁轴旗舰工作台（含真硬件 SOCD / RS / LT / DKS / 宏 / 单键 RGB），其余{' '}
              <strong>Wooting / ATK / Keychron / AULA / VIA 等 16 品牌键盘</strong>通过多品牌桥接层安全接入。
            </>,
            <>
              Plug in a USB-C keyboard to auto-connect: <strong>30 MCHOSE glw Hall-Effect keyboards</strong> (Ace 60 / Ace 68 / Ace 75 / Jet 75 / Mix 87 / G75 / G87 / K99) open the full native Hall-Effect studio (SOCD, RS, LT, DKS, Macros, Per-Key RGB), while{' '}
              <strong>Wooting, ATK, Keychron, AULA, QMK/VIA & 16 brands</strong> connect safely via the multi-brand bridge.
            </>,
          )}
        </p>
        <div className="badge-row" style={{ marginTop: 14, justifyContent: 'center' }}>
          <button className="btn primary" disabled={busy} onClick={onConnectKeyboard}>
            {pick('连接键盘（30 款迈从 + 16 品牌）', 'Connect Keyboard (30 MCHOSE + 16 Brands)')}
          </button>
          <button className="btn" disabled={busy} onClick={onLoadVirtualKeyboard}>
            {pick('加载虚拟 Ace 68 演示', 'Load Virtual Ace 68 Demo')}
          </button>
          {onOpenDeviceReport && (
            <button className="btn ghost" onClick={onOpenDeviceReport}>
              {pick('上报我的设备', 'Report My Device')}
            </button>
          )}
        </div>
        {kbBrands && (
          <div className="brand-chip-wall">
            {kbBrands.brands.map((b) => (
              <span key={b} className="brand-chip">
                {localizeBrandChip(b, locale)}
              </span>
            ))}
          </div>
        )}
      </section>
    );
  }

  const scheduleLiveRgbPreview = (nextMap: Record<number, string>) => {
    if (!liveRamPreview || readOnly) return;
    if (livePreviewTimerRef.current !== null) {
      window.clearTimeout(livePreviewTimerRef.current);
    }
    livePreviewTimerRef.current = window.setTimeout(() => {
      livePreviewTimerRef.current = null;
      onPreviewLivePerKeyRgb(nextMap);
    }, 110);
  };

  const handlePaintKey = (matrixIndex: number) => {
    setDraftPerKeyRgb((prev) => {
      const next = { ...prev, [matrixIndex]: brushColor };
      scheduleLiveRgbPreview(next);
      return next;
    });
    setPerKeyDirty(true);
  };

  const handleApplyZonePreset = (
    preset: 'fps' | 'moba' | 'macos' | 'rainbow' | 'fill' | 'clear',
  ) => {
    const next: Record<number, string> = {};
    const fpsMain = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
    const fpsUtil = new Set(['ShiftLeft', 'ControlLeft', 'Space', 'KeyR', 'KeyE', 'KeyQ', 'Digit1', 'Digit2', 'Digit3']);
    const mobaSkills = new Set(['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyD', 'KeyF']);
    const macMods = new Set(['MetaLeft', 'AltLeft', 'ControlLeft', 'ShiftLeft', 'Escape', 'CapsLock', 'Enter', 'Backspace']);

    state.keys.forEach((k, idx) => {
      if (preset === 'clear') {
        next[k.matrixIndex] = '#000000';
      } else if (preset === 'fill') {
        next[k.matrixIndex] = brushColor;
      } else if (preset === 'fps') {
        next[k.matrixIndex] = fpsMain.has(k.keyCode)
          ? '#ef4444'
          : fpsUtil.has(k.keyCode)
            ? '#38bdf8'
            : '#1e293b';
      } else if (preset === 'moba') {
        next[k.matrixIndex] = mobaSkills.has(k.keyCode) ? '#a855f7' : '#0f172a';
      } else if (preset === 'macos') {
        next[k.matrixIndex] = macMods.has(k.keyCode) ? '#3b82f6' : '#cbd5e1';
      } else if (preset === 'rainbow') {
        const palette = ['#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
        next[k.matrixIndex] = palette[(idx + k.row * 2) % palette.length];
      }
    });
    setDraftPerKeyRgb(next);
    setPerKeyDirty(true);
    setPaintMode(true);
    scheduleLiveRgbPreview(next);
  };

  const selectPreset = (kind: 'wasd' | 'all' | 'alpha') => {
    if (kind === 'wasd') setSelectedCodes(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
    else if (kind === 'all') setSelectedCodes(state.keys.map((k) => k.keyCode));
    else setSelectedCodes(state.keys.filter((k) => k.keyCode.startsWith('Key')).map((k) => k.keyCode));
  };

  const handleApplyTrigger = (forceConfirmed = false) => {
    const isBulkLow = selectedCodes.length >= 10 && draftActuation < BULK_LOW_ACTUATION_WARNING_MM;
    if (isBulkLow && !forceConfirmed) {
      setConfirmBulkDanger(true);
      return;
    }
    setConfirmBulkDanger(false);
    const set = new Set(selectedCodes);
    const nextMode: 0 | 1 | 2 = !draftRtEnabled ? 0 : draftContinuousRt ? 2 : 1;
    const updated = state.keys
      .filter((k) => set.has(k.keyCode))
      .map((k) => ({
        ...k,
        mode: nextMode,
        actuationMm: draftActuation,
        rapidTriggerEnabled: draftRtEnabled,
        continuousRt: draftRtEnabled && draftContinuousRt,
        rtPressMm: draftRtPress,
        rtReleaseMm: draftRtRelease,
        topDeadZoneMm: draftTopDz,
        bottomDeadZoneMm: draftBottomDz,
      }));
    onCommitKeys(updated);
    setTriggerDirty(false);
  };

  const discardTrigger = () => {
    if (!primarySelected) return;
    setDraftActuation(primarySelected.actuationMm);
    setDraftRtEnabled(primarySelected.rapidTriggerEnabled);
    setDraftContinuousRt(primarySelected.continuousRt);
    setDraftRtPress(primarySelected.rtPressMm);
    setDraftRtRelease(primarySelected.rtReleaseMm);
    setDraftTopDz(primarySelected.topDeadZoneMm);
    setDraftBottomDz(primarySelected.bottomDeadZoneMm);
    setTriggerDirty(false);
    setConfirmBulkDanger(false);
  };

  const handleFileImport = async (ev: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as HallEffectConfigBackupV1;
      if (
        (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) ||
        !parsed.config ||
        !Array.isArray(parsed.config.keys)
      ) {
        throw new Error(
          pick(
            'JSON 格式不匹配（需要 PulseHID 磁轴备份文件）',
            'Invalid JSON format (expected a PulseHID Hall-Effect backup file)',
          ),
        );
      }
      onImportBackup(parsed);
    } catch (err) {
      setImportError(String(err));
    } finally {
      ev.target.value = '';
    }
  };

  const activeLayerEntries = keymapLayer === 0 ? state.keymapBase : state.keymapFn;
  const selectedKeymapEntry =
    activeLayerEntries.find((e) => e.keyCode === primarySelected?.keyCode) ?? activeLayerEntries[0];

  const boardMode =
    subTab === 'lighting'
      ? paintMode
        ? 'perkey-rgb'
        : 'lighting'
      : subTab === 'keymap'
        ? 'keymap'
        : subTab === 'advanced' || subTab === 'macros'
          ? 'advanced'
          : 'trigger';

  return (
    <div className="panel-stack fade-in">
      {/* Header bar */}
      <div className="panel-header-bar">
        <div>
          <h2 className="panel-title">
            {localizeDeviceDisplayName(
              profile?.displayName ?? handle?.info.productName ?? 'Ace 68 Air-III',
              locale,
            )}
            <VerificationBadge tier={verificationTier} />
            <span className="pill-tag">{pick('原生 glw 旗舰', 'Native glw')}</span>
            <span className="pill-tag">
              {pick('固件', 'FW')} {state.firmwareVersion ?? '-'}
            </span>
            <span className="pill-tag">{state.pollingRateHz} Hz</span>
          </h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            {handle
              ? `${formatHex(handle.info.vendorId)}:${formatHex(handle.info.productId)} · ${heCaps?.layoutName ?? pick(`${state.keys.length} 键磁轴`, `${state.keys.length}-Key Hall-Effect`)}`
              : pick(`${state.keys.length} 键磁轴`, `${state.keys.length}-Key Hall-Effect`)}
            {state.buildDate ? ` · ${state.buildDate}` : ''}
          </p>
        </div>

        <div className="badge-row">
          <div className="segmented-tabs">
            <button
              className={`seg-btn ${subTab === 'trigger' ? 'active' : ''}`}
              onClick={() => setSubTab('trigger')}
            >
              {pick('磁轴行程', 'Actuation & RT')}
            </button>
            <button
              className={`seg-btn ${subTab === 'keymap' ? 'active' : ''}`}
              onClick={() => setSubTab('keymap')}
            >
              {pick('改键与备份', 'Keymap & Backup')}
            </button>
            <button
              className={`seg-btn ${subTab === 'advanced' ? 'active' : ''}`}
              onClick={() => setSubTab('advanced')}
            >
              {pick('高级按键', 'Advanced Keys')}
            </button>
            <button
              className={`seg-btn ${subTab === 'macros' ? 'active' : ''}`}
              onClick={() => setSubTab('macros')}
            >
              {pick('板载宏', 'Macros')}
            </button>
            <button
              className={`seg-btn ${subTab === 'lighting' ? 'active' : ''}`}
              onClick={() => setSubTab('lighting')}
            >
              {pick('RGB 灯光', 'RGB Lighting')}
            </button>
          </div>
          <button
            className="btn danger"
            disabled={busy || readOnly}
            title={pick(
              '鼠标一键救场：将全部按键恢复为 1.50mm 并关闭 Rapid Trigger',
              'One-click recovery: reset all keys to 1.50mm actuation with Rapid Trigger off',
            )}
            onClick={onApplySafeTypingPreset}
          >
            {pick('🛟 1.5mm 急救', '🛟 1.5mm Safe Reset')}
          </button>
        </div>
      </div>

      {/* Multi-Keyboard Quick Switcher (shown only when >= 2 keyboards are plugged in) */}
      {availableKeyboards.length >= 2 && onSelectKeyboard && (
        <div className="device-switcher-bar">
          <span className="muted" style={{ fontSize: 12 }}>
            {pick(`已接入 ${availableKeyboards.length} 把键盘：`, `${availableKeyboards.length} Keyboards Connected:`)}
          </span>
          <div className="pill-group">
            {availableKeyboards.map((kb) => (
              <button
                key={kb.id}
                type="button"
                className={`pill ${handle?.info.id === kb.id ? 'active' : ''}`}
                disabled={busy}
                onClick={() => onSelectKeyboard(kb.id)}
              >
                {localizeDeviceDisplayName(kb.label, locale)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Profile + Mac Mode Strip */}
      <div className="row" style={{ marginBottom: 0 }}>
        <div className="pill-group">
          {[0, 1, 2, 3].map((idx) => (
            <button
              key={idx}
              className={`pill ${state.activeProfile === idx ? 'active' : ''}`}
              disabled={busy || readOnly}
              onClick={() => onSwitchProfile(idx)}
            >
              Profile {idx + 1}
            </button>
          ))}
        </div>

        <div className="badge-row">
          <label className="badge" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={state.macMode}
              disabled={busy || readOnly}
              onChange={(e) => onToggleMacMode(e.target.checked)}
              style={{ marginRight: 6 }}
            />
            {pick('macOS 键位模式', 'macOS Layout Mode')}
          </label>
          <button className="btn ghost" disabled={busy || !handle} onClick={onRefresh}>
            {pick('↻ 刷新', '↻ Refresh')}
          </button>
        </div>
      </div>

      {/* Interactive Parametric Board (60%/68%/75%/87%/99% shared across all 5 sub-tabs) */}
      <section className="card" style={{ padding: 14 }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <span className="muted" style={{ fontSize: 12 }}>
            {subTab === 'trigger' &&
              pick(
                `已选 ${selectedCodes.length} 键 · 支持鼠标拖拽拉框批量选键，或按住 ⌘/Shift 点选`,
                `${selectedCodes.length} key(s) selected · Drag to marquee-select or hold ⌘/Shift to multi-select`,
              )}
            {subTab === 'keymap' &&
              pick(
                `当前编辑：${keymapLayer === 0 ? '基础层 (Layer 0)' : 'Fn 组合层 (Layer 1)'} · 点击任意键即可改键`,
                `Editing: ${keymapLayer === 0 ? 'Base Layer (Layer 0)' : 'Fn Layer (Layer 1)'} · Click any key to remap`,
              )}
            {subTab === 'advanced' &&
              pick(
                `高级磁轴总览（SOCD / RS / LT / MT / TGL / DKS）· 点击任意键作为 Mod-Tap / Toggle / DKS 目标`,
                `Advanced Hall-Effect Overview (SOCD / RS / LT / MT / TGL / DKS) · Click any key as Mod-Tap / Toggle / DKS target`,
              )}
            {subTab === 'macros' &&
              pick(
                `点击任意键选中绑定目标（当前选中：[${primarySelected?.label ?? '-'}]）`,
                `Click any key to select macro target (Selected: [${primarySelected?.label ?? '-'}])`,
              )}
            {subTab === 'lighting' &&
              (paintMode
                ? pick(
                    `🖌 单键涂色画板进行中 · 单击或按住拖拽涂色（当前画笔 ${brushColor.toUpperCase()}）`,
                    `🖌 Per-Key Painter active · Click or drag to paint (Brush ${brushColor.toUpperCase()})`,
                  )
                : pick(
                    `实时灯光氛围预览 · 当前灯效：${KB_LIGHTING_EFFECTS.find((e) => e.id === state.lighting.effectId)?.name ?? '自定义'}`,
                    `Live Lighting Preview · Effect: ${localizeLightingEffect(state.lighting.effectId, KB_LIGHTING_EFFECTS.find((e) => e.id === state.lighting.effectId)?.name ?? 'Custom', locale)}`,
                  ))}
          </span>
          <div className="badge-row">
            {subTab === 'trigger' && (
              <>
                <button className="mini-chip" onClick={() => selectPreset('wasd')}>
                  {pick('选 WASD', 'WASD')}
                </button>
                <button className="mini-chip" onClick={() => selectPreset('alpha')}>
                  {pick('选字母区', 'Alphas')}
                </button>
                <button className="mini-chip" onClick={() => selectPreset('all')}>
                  {pick(`全选 ${state.keys.length} 键`, `All ${state.keys.length}`)}
                </button>
              </>
            )}
            <div
              className="theme-pills"
              title={pick(
                '切换键盘客制化配色（自动模式随系统浅/深切换）',
                'Switch keyboard colorway (Auto pairs Silver in Light mode & Graphite in Dark mode)',
              )}
            >
              {(
                [
                  ['auto', '自动', 'Auto'],
                  ['oblivion', '石墨灰', 'Graphite'],
                  ['silver', '银白铝', 'Silver'],
                  ['obsidian', '黑曜石', 'Obsidian'],
                ] as const
              ).map(([id, zhLbl, enLbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`mini-chip ${kbThemePref === id ? 'active' : ''}`}
                  onClick={() => {
                    setKbThemePref(id);
                    try {
                      localStorage.setItem('pulsehid-kb-theme', id);
                    } catch {
                      // ignore
                    }
                  }}
                >
                  {pick(zhLbl, enLbl)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <HallEffectBoard
          mode={boardMode}
          theme={effectiveKbTheme}
          keys={state.keys}
          keymapEntries={activeLayerEntries}
          lighting={
            draftBrightness !== null || draftSpeed !== null
              ? {
                  ...state.lighting,
                  brightness: draftBrightness ?? state.lighting.brightness,
                  speed: draftSpeed ?? state.lighting.speed,
                }
              : state.lighting
          }
          perKeyRgb={draftPerKeyRgb}
          advanced={state.advanced}
          selectedCodes={selectedCodes}
          pressedCodes={pressedCodes}
          liveTravelMap={liveTrackingActive ? liveTravelMap : undefined}
          onChangeSelection={setSelectedCodes}
          onPaintKey={handlePaintKey}
        />
      </section>

      {/* Sub-tab 1: Magnetic Trigger & RT + Animated Cutaway */}
      {subTab === 'trigger' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              {pick('触发行程与 Rapid Trigger（', 'Actuation & Rapid Trigger (')}
              {selectedCodes.length === 1
                ? primarySelected?.label ?? '-'
                : pick(`批量 ${selectedCodes.length} 键`, `${selectedCodes.length} keys`)}
              {pick('）', ')')}
            </h3>

            <div className="row">
              <span className="muted">{pick('触发行程（Actuation）', 'Actuation Point')}</span>
              <strong>{draftActuation.toFixed(2)} mm</strong>
            </div>
            <input
              type="range"
              min={0.1}
              max={4.0}
              step={0.05}
              disabled={readOnly || busy}
              value={draftActuation}
              onChange={(e) => {
                setDraftActuation(Number(e.target.value));
                setTriggerDirty(true);
                setConfirmBulkDanger(false);
              }}
              style={{ width: '100%' }}
            />
            <div className="quick-chips" style={{ marginBottom: 14 }}>
              {ACTUATION_PRESETS.map((mm) => (
                <button
                  key={mm}
                  type="button"
                  className={`mini-chip ${Math.abs(draftActuation - mm) < 0.01 ? 'active' : ''}`}
                  disabled={readOnly || busy}
                  onClick={() => {
                    setDraftActuation(mm);
                    setTriggerDirty(true);
                    setConfirmBulkDanger(false);
                  }}
                >
                  {mm.toFixed(1)}mm
                </button>
              ))}
            </div>

            <label className="toggle-row" style={{ marginBottom: 10 }}>
              <div>
                <strong>{pick('Rapid Trigger（快速触发 · mode=1）', 'Rapid Trigger (mode=1)')}</strong>
                <div className="muted" style={{ fontSize: 12 }}>
                  {pick(
                    '抬起即重置、再按即触发，FPS 急停核心',
                    'Dynamic reset on lift and instant re-trigger on press',
                  )}
                </div>
              </div>
              <input
                type="checkbox"
                checked={draftRtEnabled}
                disabled={readOnly || busy}
                onChange={(e) => {
                  setDraftRtEnabled(e.target.checked);
                  if (!e.target.checked) setDraftContinuousRt(false);
                  setTriggerDirty(true);
                }}
              />
            </label>

            {draftRtEnabled && (
              <>
                <label className="toggle-row" style={{ marginBottom: 12 }}>
                  <div>
                    <strong>
                      {pick('连续快速触发（Continuous RT · mode=2）', 'Continuous Rapid Trigger (mode=2)')}
                    </strong>
                    <div className="muted" style={{ fontSize: 11 }}>
                      {pick(
                        '首次触发后全程启用动态重置直至完全抬起',
                        'Keeps dynamic RT active across full travel until fully released',
                      )}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftContinuousRt}
                    disabled={readOnly || busy}
                    onChange={(e) => {
                      setDraftContinuousRt(e.target.checked);
                      setTriggerDirty(true);
                    }}
                  />
                </label>

                <div className="row">
                  <span className="muted">
                    {pick('RT 按下 / 抬起灵敏度', 'RT Press / Release Sensitivity')}
                  </span>
                  <strong>
                    {draftRtPress.toFixed(2)} / {draftRtRelease.toFixed(2)} mm
                  </strong>
                </div>
                <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
                  <input
                    type="range"
                    min={0.05}
                    max={2.0}
                    step={0.05}
                    disabled={readOnly || busy}
                    value={draftRtPress}
                    onChange={(e) => {
                      setDraftRtPress(Number(e.target.value));
                      setTriggerDirty(true);
                    }}
                    style={{ flex: 1 }}
                  />
                  <input
                    type="range"
                    min={0.05}
                    max={2.0}
                    step={0.05}
                    disabled={readOnly || busy}
                    value={draftRtRelease}
                    onChange={(e) => {
                      setDraftRtRelease(Number(e.target.value));
                      setTriggerDirty(true);
                    }}
                    style={{ flex: 1 }}
                  />
                </div>
              </>
            )}

            <div className="row">
              <span className="muted">{pick('顶部 / 底部死区（Dead Zone）', 'Top / Bottom Dead Zone')}</span>
              <strong>
                {draftTopDz.toFixed(2)} / {draftBottomDz.toFixed(2)} mm
              </strong>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <input
                type="range"
                min={0}
                max={1.0}
                step={0.05}
                disabled={readOnly || busy}
                value={draftTopDz}
                onChange={(e) => {
                  setDraftTopDz(Number(e.target.value));
                  setTriggerDirty(true);
                }}
                style={{ flex: 1 }}
              />
              <input
                type="range"
                min={0}
                max={1.0}
                step={0.05}
                disabled={readOnly || busy}
                value={draftBottomDz}
                onChange={(e) => {
                  setDraftBottomDz(Number(e.target.value));
                  setTriggerDirty(true);
                }}
                style={{ flex: 1 }}
              />
            </div>

            {confirmBulkDanger && (
              <div className="danger-box" style={{ marginTop: 14 }}>
                <strong>{pick('防误触二次确认：', 'Ultra-Low Actuation Confirmation: ')}</strong>
                {pick(
                  `你正在将 ${selectedCodes.length} 键批量设为 ${draftActuation.toFixed(2)}mm（< 0.15mm），可能造成轻放即误触。确认写入？`,
                  `You are setting ${selectedCodes.length} keys to ${draftActuation.toFixed(2)}mm (< 0.15mm), which may trigger on light finger rest. Proceed?`,
                )}
                <div className="badge-row" style={{ marginTop: 8 }}>
                  <button className="btn danger" onClick={() => handleApplyTrigger(true)}>
                    {pick('确认写入极低行程', 'Confirm Write')}
                  </button>
                  <button className="btn" onClick={() => setConfirmBulkDanger(false)}>
                    {pick('取消', 'Cancel')}
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="card">
            {(() => {
              const focusKey = displayedSwitchKey ?? primarySelected;
              const isShowingSelected = !focusKey || focusKey.keyCode === primarySelected?.keyCode;
              const activeMm = isShowingSelected ? draftActuation : focusKey.actuationMm;
              const activeRt = isShowingSelected ? draftRtEnabled : focusKey.rapidTriggerEnabled;
              const activeRtP = isShowingSelected ? draftRtPress : focusKey.rtPressMm;
              const activeRtR = isShowingSelected ? draftRtRelease : focusKey.rtReleaseMm;
              const activeTopDz = isShowingSelected ? draftTopDz : focusKey.topDeadZoneMm;
              const activeBotDz = isShowingSelected ? draftBottomDz : focusKey.bottomDeadZoneMm;
              return (
                <MagneticSwitchSvg
                  keyLabel={focusKey?.label ?? 'W'}
                  actuationMm={activeMm}
                  rapidTriggerEnabled={activeRt}
                  rtPressMm={activeRtP}
                  rtReleaseMm={activeRtR}
                  topDeadZoneMm={activeTopDz}
                  bottomDeadZoneMm={activeBotDz}
                  isPressed={focusKey ? pressedCodes.has(focusKey.keyCode) : false}
                  liveTravelMm={
                    liveTrackingActive && focusKey
                      ? (liveTravelMap[focusKey.keyCode] ?? 0)
                      : null
                  }
                  liveTrackingActive={liveTrackingActive}
                  liveTrackingSupported={isRealKeyboard}
                  followPressedKey={followPressedKey}
                  readOnly={readOnly || busy}
                  onToggleLiveTracking={(next) => setLiveTravelWanted(next)}
                  onToggleFollowPressedKey={() => setFollowPressedKey((v) => !v)}
                  onChangeActuationMm={(mm) => {
                    if (focusKey && !isShowingSelected) {
                      setSelectedCodes([focusKey.keyCode]);
                    }
                    setDraftActuation(mm);
                    setTriggerDirty(true);
                    setConfirmBulkDanger(false);
                  }}
                />
              );
            })()}
          </section>
        </div>
      )}

      {/* Sub-tab 2: Keymap & Fn Layer + JSON Backup */}
      {subTab === 'keymap' && primarySelected && (
        <div className="panel-stack fade-in">
          <div className="grid-2">
            <section className="card">
              <div className="row">
                <h3 style={{ margin: 0 }}>{pick('层切换与当前键位', 'Layer & Selected Key')}</h3>
                <div className="segmented-tabs">
                  <button
                    className={`seg-btn ${keymapLayer === 0 ? 'active' : ''}`}
                    onClick={() => setKeymapLayer(0)}
                  >
                    {pick('基础层', 'Base Layer')}
                  </button>
                  <button
                    className={`seg-btn ${keymapLayer === 1 ? 'active' : ''}`}
                    onClick={() => setKeymapLayer(1)}
                  >
                    {pick('Fn 组合层', 'Fn Layer')}
                  </button>
                </div>
              </div>

              <div className="row">
                <span className="muted">{pick('当前选中物理键', 'Selected Physical Key')}</span>
                <strong>
                  {primarySelected.label} ({pick('PCB 槽位', 'Matrix')} #{primarySelected.matrixIndex})
                </strong>
              </div>
              <div className="row">
                <span className="muted">{pick('当前映射结果', 'Current Mapping')}</span>
                <strong style={{ color: 'var(--accent-text)' }}>
                  {selectedKeymapEntry
                    ? localizeKeyEntryDisplayLabel(selectedKeymapEntry.displayLabel, locale)
                    : primarySelected.label}
                </strong>
              </div>

              <button
                className="btn"
                style={{ marginTop: 8 }}
                disabled={readOnly || busy}
                onClick={() => onResetKeyToFactory(keymapLayer, primarySelected.matrixIndex)}
              >
                {pick('↺ 一键恢复此键出厂默认（按 0x07 出厂表）', '↺ Reset Key to Factory Default (0x07)')}
              </button>
            </section>

            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('快捷改键（点击即写入板载）', 'Quick Remap (Writes Immediately)')}
              </h3>
              {(['mac', 'fn', 'basic'] as const).map((cat) => (
                <div key={cat} style={{ marginBottom: 12 }}>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
                    {cat === 'mac'
                      ? pick('macOS 高频快捷键', 'macOS Shortcuts')
                      : cat === 'fn'
                        ? pick('F 区与方向键', 'Function & Arrow Keys')
                        : pick('基础修饰键与功能键', 'Modifiers & Basic Keys')}
                  </div>
                  <div className="pill-group">
                    {KEYMAP_QUICK_PRESETS.filter((p) => p.category === cat).map((preset) => (
                      <button
                        key={preset.label}
                        className="pill"
                        disabled={readOnly || busy}
                        onClick={() =>
                          onSetKeyBinding(keymapLayer, primarySelected.matrixIndex, preset.rawBytes)
                        }
                      >
                        {localizeKeymapPresetLabel(preset.label, locale)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          </div>

          <section className="card">
            <div className="row" style={{ marginBottom: 4 }}>
              <h3 style={{ margin: 0 }}>
                {pick('全键磁轴配置 JSON 备份与恢复（v2）', 'Full Keyboard JSON Backup & Restore (v2)')}
              </h3>
              <div className="badge-row">
                <button className="btn" onClick={onExportBackup}>
                  {pick('导出配置 JSON', 'Export JSON')}
                </button>
                <label
                  className="btn primary"
                  style={{
                    opacity: readOnly || busy ? 0.45 : 1,
                    pointerEvents: readOnly || busy ? 'none' : 'auto',
                  }}
                >
                  {pick('导入并恢复 JSON', 'Import & Restore JSON')}
                  <input
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={handleFileImport}
                  />
                </label>
              </div>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              {pick(
                '完整包含全键触发行程、RT、死区、单键 RGB 配色、侧边灯箱与板载宏快照（向后兼容 v0.1/v0.2 备份）。',
                'Includes per-key actuation, Rapid Trigger, dead zones, per-key RGB, side light-box, and onboard macros (backward compatible with v0.1/v0.2 backups).',
              )}
            </p>
            {importError && <p style={{ color: 'var(--red)', fontSize: 12 }}>{importError}</p>}
          </section>
        </div>
      )}

      {/* Sub-tab 3: True Hardware Advanced Keys */}
      {subTab === 'advanced' && (
        <AdvancedKeysPanel
          state={state}
          primarySelected={primarySelected}
          readOnly={readOnly}
          busy={busy}
          onSavePair={onSavePairBinding}
          onSaveModTap={onSaveModTapBinding}
          onSaveToggle={onSaveToggleBinding}
          onSaveDks={onSaveDksBinding}
          onRemoveBinding={onRemoveAdvancedBinding}
        />
      )}

      {/* Sub-tab 4: 16-Slot Onboard Macros */}
      {subTab === 'macros' && (
        <MacroEditorPanel
          state={state}
          primarySelected={primarySelected}
          supportsMouseMacro={Boolean(heCaps?.supportsMouseMacro)}
          readOnly={readOnly}
          busy={busy}
          onSaveMacros={onSaveMacros}
          onBindMacroToKey={onBindMacroToKey}
        />
      )}

      {/* Sub-tab 5: RGB Lighting (24 Effects + Per-Key RGB Painter + Side Light-Box) */}
      {subTab === 'lighting' && (
        <div className="fade-in">
          <div className="grid-2">
            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('24 种内置 RGB 灯效（即点即生效）', '24 Built-In RGB Effects')}
              </h3>
              <div className="preset-grid">
                {KB_LIGHTING_EFFECTS.map((eff) => (
                  <button
                    key={eff.id}
                    className={`preset-btn ${state.lighting.effectId === eff.id ? 'active' : ''}`}
                    disabled={readOnly || busy}
                    onClick={() => onSetLighting({ ...state.lighting, effectId: eff.id })}
                  >
                    {localizeLightingEffect(eff.id, eff.name, locale)}
                  </button>
                ))}
              </div>
            </section>

            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('主背光亮度、速度与色彩', 'Backlight Brightness, Speed & Color')}
              </h3>

              <div className="row">
                <span className="muted">{pick('灯光亮度（松手生效）', 'Brightness (applies on release)')}</span>
                <strong>{draftBrightness ?? state.lighting.brightness}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={readOnly || busy}
                value={draftBrightness ?? state.lighting.brightness}
                onChange={(e) => setDraftBrightness(Number(e.target.value))}
                onPointerUp={() => {
                  if (draftBrightness !== null && draftBrightness !== state.lighting.brightness) {
                    onSetLighting({ ...state.lighting, brightness: draftBrightness });
                  }
                  setDraftBrightness(null);
                }}
                onKeyUp={() => {
                  if (draftBrightness !== null && draftBrightness !== state.lighting.brightness) {
                    onSetLighting({ ...state.lighting, brightness: draftBrightness });
                  }
                  setDraftBrightness(null);
                }}
                style={{ width: '100%', marginBottom: 14 }}
              />

              <div className="row">
                <span className="muted">{pick('动画速度（松手生效）', 'Animation Speed (applies on release)')}</span>
                <strong>
                  {pick(
                    `档位 ${(draftSpeed ?? state.lighting.speed) + 1} / 5`,
                    `Level ${(draftSpeed ?? state.lighting.speed) + 1} / 5`,
                  )}
                </strong>
              </div>
              <input
                type="range"
                min={0}
                max={4}
                step={1}
                disabled={readOnly || busy}
                value={draftSpeed ?? state.lighting.speed}
                onChange={(e) => setDraftSpeed(Number(e.target.value))}
                onPointerUp={() => {
                  if (draftSpeed !== null && draftSpeed !== state.lighting.speed) {
                    onSetLighting({ ...state.lighting, speed: draftSpeed });
                  }
                  setDraftSpeed(null);
                }}
                onKeyUp={() => {
                  if (draftSpeed !== null && draftSpeed !== state.lighting.speed) {
                    onSetLighting({ ...state.lighting, speed: draftSpeed });
                  }
                  setDraftSpeed(null);
                }}
                style={{ width: '100%', marginBottom: 14 }}
              />

              <div className="row">
                <label style={{ cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    disabled={readOnly || busy}
                    checked={!state.lighting.usePresetColor}
                    onChange={(e) =>
                      onSetLighting({ ...state.lighting, usePresetColor: !e.target.checked })
                    }
                    style={{ marginRight: 6 }}
                  />
                  {pick('使用自定义单色（关闭则用预设彩虹色盘）', 'Custom Solid Color (uncheck for preset rainbow)')}
                </label>
                <input
                  type="color"
                  disabled={readOnly || busy}
                  value={state.lighting.colorHex}
                  onChange={(e) =>
                    onSetLighting({
                      ...state.lighting,
                      usePresetColor: false,
                      colorHex: e.target.value,
                    })
                  }
                  style={{ width: 34, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </div>

              <div className="swatch-row">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`color-swatch ${state.lighting.colorHex.toLowerCase() === hex ? 'active' : ''}`}
                    style={{ background: hex }}
                    disabled={readOnly || busy}
                    onClick={() =>
                      onSetLighting({ ...state.lighting, usePresetColor: false, colorHex: hex })
                    }
                  />
                ))}
              </div>
            </section>
          </div>

          <PerKeyRgbEditor
            keys={state.keys}
            paintMode={paintMode}
            brushColor={brushColor}
            liveRamPreview={liveRamPreview}
            perKeyDirty={perKeyDirty}
            supportsSideLight={Boolean(heCaps?.supportsSideLight)}
            sideLight={state.lighting.sideLight}
            readOnly={readOnly}
            busy={busy}
            onTogglePaintMode={setPaintMode}
            onChangeBrushColor={setBrushColor}
            onToggleLiveRamPreview={setLiveRamPreview}
            onApplyZonePreset={handleApplyZonePreset}
            onSavePerKeyRgb={() => {
              onSavePerKeyRgb(draftPerKeyRgb);
              setPerKeyDirty(false);
            }}
            onDiscardPerKeyRgb={() => {
              setDraftPerKeyRgb(state.perKeyRgb ?? {});
              setPerKeyDirty(false);
            }}
            onSetSideLighting={onSetSideLighting}
          />
        </div>
      )}

      <FloatingSaveBar
        visible={triggerDirty && subTab === 'trigger'}
        summary={pick(
          `已修改 ${selectedCodes.length} 颗按键的磁轴触发参数（${draftActuation.toFixed(2)}mm）`,
          `Modified actuation (${draftActuation.toFixed(2)}mm) for ${selectedCodes.length} key(s)`,
        )}
        busy={busy}
        readOnly={readOnly}
        onApply={() => handleApplyTrigger(false)}
        onDiscard={discardTrigger}
      />
    </div>
  );
}
