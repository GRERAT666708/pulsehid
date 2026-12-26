import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  formatHex,
  MockHidDeviceHandle,
  type HallEffectConfigBackupV1,
  type HallEffectConfigState,
  type HallEffectKeyConfig,
  type HidDeviceHandle,
  type KeyboardLightingState,
  type SocdPairConfig,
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
  subscribeWindowWillHide,
} from '../../transports/tauri.js';
import { FloatingSaveBar } from '../common/FloatingSaveBar.js';
import { VerificationBadge } from '../common/VerificationBadge.js';
import { HallEffectBoard, type KeyboardVisualTheme } from './HallEffectBoard.js';
import { MagneticSwitchSvg } from './MagneticSwitchSvg.js';

export interface HallEffectPanelProps {
  resolvedTheme: 'light' | 'dark';
  readOnly: boolean;
  busy: boolean;
  handle: HidDeviceHandle | null;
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
  onSetKeyBinding: (layer: 0 | 1, matrixIndex: number, rawBytes: [number, number, number]) => void;
  onResetKeyToFactory: (layer: 0 | 1, matrixIndex: number) => void;
  onUpdateSocdPairs: (pairs: SocdPairConfig[]) => void;
  onExportBackup: () => void;
  onImportBackup: (backup: HallEffectConfigBackupV1) => void;
  onSetLiveTravelMode: (enabled: boolean) => Promise<boolean>;
}

type KbSubTab = 'trigger' | 'keymap' | 'lighting' | 'socd';
type KbThemePref = 'auto' | KeyboardVisualTheme;

const ACTUATION_PRESETS = [0.2, 0.4, 0.8, 1.2, 1.5, 2.0];
const COLOR_SWATCHES = ['#3b82f6', '#10b981', '#06b6d4', '#8b5cf6', '#ec4899', '#f59e0b', '#ef4444', '#ffffff'];

// Anti-vibration thresholds for live visual tracking (never affects hardware actuation)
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
  onSetKeyBinding,
  onResetKeyToFactory,
  onUpdateSocdPairs,
  onExportBackup,
  onImportBackup,
  onSetLiveTravelMode,
}: HallEffectPanelProps) {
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

  // Live hardware analog key-travel telemetry state (0xA0 reports)
  const [liveTravelWanted, setLiveTravelWanted] = useState(true);
  const [liveTrackingActive, setLiveTrackingActive] = useState(false);
  const [followPressedKey, setFollowPressedKey] = useState(true);
  const [activeLiveKeyCode, setActiveLiveKeyCode] = useState<string | null>(null);
  const [liveTravelMap, setLiveTravelMap] = useState<Record<string, number>>({});
  const travelBufferRef = useRef<Record<string, number>>({});
  const travelDirtyRef = useRef(false);
  const keyTrackersRef = useRef<Map<string, LiveKeyTracker>>(new Map());
  const liveEnabledOnDeviceRef = useRef(false);

  const [draftActuation, setDraftActuation] = useState<number>(1.5);
  const [draftRtEnabled, setDraftRtEnabled] = useState<boolean>(false);
  const [draftRtPress, setDraftRtPress] = useState<number>(0.3);
  const [draftRtRelease, setDraftRtRelease] = useState<number>(0.3);
  const [draftTopDz, setDraftTopDz] = useState<number>(0.1);
  const [draftBottomDz, setDraftBottomDz] = useState<number>(0.1);

  const isRealKeyboard = Boolean(handle && !(handle instanceof MockHidDeviceHandle));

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
    setDraftRtPress(primarySelected.rtPressMm);
    setDraftRtRelease(primarySelected.rtReleaseMm);
    setDraftTopDz(primarySelected.topDeadZoneMm);
    setDraftBottomDz(primarySelected.bottomDeadZoneMm);
    setTriggerDirty(false);
    setConfirmBulkDanger(false);
  }, [primarySelected?.keyCode, state?.activeProfile]);

  // 60fps RAF flush + 30ms sustained-press promotion + stale-bump auto-cleanup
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
        // Promote deliberate steady hold once sustained >= 30ms above 0.35mm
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
        // Expire abandoned vibration candidate that stopped reporting
        if (!tr.awake && tr.candidateSince !== null && now - tr.lastSeenAt > 180) {
          tr.candidateSince = null;
          tr.lastMm = 0;
        }
        // Auto-release stale shallow reading if keyboard never sent a trailing 0x00 frame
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

  // Manage real-time hardware analog travel telemetry lifecycle:
  // Auto-starts on Trigger tab when real keyboard is connected & writable,
  // and cleanly disables hardware telemetry bit on tab switch, readOnly lock, window hide, or unmount.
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
    let unlistenWebHid: (() => void) | null = null;

    const ingestSample = (
      entry: [number, number, number],
      rawTravel: number,
      detailByte: number,
      direction: number,
    ) => {
      // Verified on physical Ace 68 Air-III (0x41E4:0x2132):
      // rawTravel is big-endian 0.10mm units (0..40 => 0.0..4.0mm).
      if (rawTravel > 42) return;
      const keyCode = resolveKeyCodeFromFactoryEntry(entry);
      if (!keyCode) return;

      const now = performance.now();
      let tr = keyTrackersRef.current.get(keyCode);
      if (!tr) {
        tr = { awake: false, candidateSince: null, lastMm: 0, lastDirection: 0xff, lastSeenAt: now };
        keyTrackersRef.current.set(keyCode, tr);
      }

      // Filter out unpressed idle baseline drift pings
      if (!tr.awake && direction === 0xff && detailByte <= 0x10 && rawTravel > 0) {
        return;
      }

      const mm = Math.max(0, Math.min(4.0, Math.round((rawTravel / 10) * 100) / 100));
      tr.lastSeenAt = now;
      tr.lastDirection = direction;
      tr.lastMm = mm;

      if (!tr.awake) {
        // Anti-vibration gate: require >= 0.35mm sustained for >= 30ms before waking animation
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
      unlistenWebHid?.();
      setLiveTrackingActive(false);
      shutdownHardware();
    };
    // Intentionally scoped to hardware handle, profile, subTab, readOnly, and user toggle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRealKeyboard, handle?.info.id, state?.activeProfile, subTab, liveTravelWanted, readOnly]);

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
      // macOS suppresses keyup for non-modifier keys while Meta is held; clear cleanly when Meta releases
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
        <h2>尚未检测到兼容磁轴 / 客制化键盘</h2>
        <p className="muted" style={{ maxWidth: 520, textAlign: 'center' }}>
          插入 USB-C 键盘后将自动发现：迈从 Ace 68 Air-III 将自动进入旗舰磁轴实时行程工作台，其余{' '}
          <strong>Wooting / ATK / Keychron / AULA / VIA 等 16 品牌键盘</strong>将通过多品牌桥接层安全接入。
        </p>
        <div className="badge-row" style={{ marginTop: 14, justifyContent: 'center' }}>
          <button className="btn primary" disabled={busy} onClick={onConnectKeyboard}>
            连接键盘（16 品牌）
          </button>
          <button className="btn" disabled={busy} onClick={onLoadVirtualKeyboard}>
            加载虚拟 Ace 68 演示
          </button>
          {onOpenDeviceReport && (
            <button className="btn ghost" onClick={onOpenDeviceReport}>
              上报我的设备
            </button>
          )}
        </div>
        {kbBrands && (
          <div className="brand-chip-wall">
            {kbBrands.brands.map((b) => (
              <span key={b} className="brand-chip">
                {b}
              </span>
            ))}
          </div>
        )}
      </section>
    );
  }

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
    const updated = state.keys
      .filter((k) => set.has(k.keyCode))
      .map((k) => ({
        ...k,
        mode: (draftRtEnabled ? 2 : 1) as 0 | 1 | 2,
        actuationMm: draftActuation,
        rapidTriggerEnabled: draftRtEnabled,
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
      if (parsed.schemaVersion !== 1 || !parsed.config || !Array.isArray(parsed.config.keys)) {
        throw new Error('JSON 格式不匹配（需要 PulseHID 磁轴备份文件）');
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

  return (
    <div className="panel-stack fade-in">
      {/* Header bar */}
      <div className="panel-header-bar">
        <div>
          <h2 className="panel-title">
            {handle?.info.productName ?? 'Ace 68 Air-III'}
            <VerificationBadge tier="verified" />
            <span className="pill-tag">原生驱动</span>
            <span className="pill-tag">固件 {state.firmwareVersion ?? '-'}</span>
            <span className="pill-tag">{state.pollingRateHz} Hz</span>
          </h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            {handle
              ? `${formatHex(handle.info.vendorId)}:${formatHex(handle.info.productId)} · 68 键磁轴`
              : '68 键磁轴'}
            {state.buildDate ? ` · ${state.buildDate}` : ''}
          </p>
        </div>

        <div className="badge-row">
          <div className="segmented-tabs">
            <button
              className={`seg-btn ${subTab === 'trigger' ? 'active' : ''}`}
              onClick={() => setSubTab('trigger')}
            >
              磁轴行程
            </button>
            <button
              className={`seg-btn ${subTab === 'keymap' ? 'active' : ''}`}
              onClick={() => setSubTab('keymap')}
            >
              改键与 Fn 层
            </button>
            <button
              className={`seg-btn ${subTab === 'lighting' ? 'active' : ''}`}
              onClick={() => setSubTab('lighting')}
            >
              RGB 灯光
            </button>
            <button
              className={`seg-btn ${subTab === 'socd' ? 'active' : ''}`}
              onClick={() => setSubTab('socd')}
            >
              SOCD 与备份
            </button>
          </div>
          <button
            className="btn danger"
            disabled={busy || readOnly}
            title="鼠标一键救场：将全部 68 键恢复为 1.50mm 并关闭 Rapid Trigger"
            onClick={onApplySafeTypingPreset}
          >
            🛟 1.5mm 急救
          </button>
        </div>
      </div>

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
            macOS 键位模式
          </label>
          <button className="btn ghost" disabled={busy || !handle} onClick={onRefresh}>
            ↻ 刷新
          </button>
        </div>
      </div>

      {/* Interactive 68-Key Board (shared across Trigger / Keymap / Lighting modes!) */}
      <section className="card" style={{ padding: 14 }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <span className="muted" style={{ fontSize: 12 }}>
            {subTab === 'trigger' &&
              `已选 ${selectedCodes.length} 键 · 支持鼠标直接拖拽拉框批量选键，或按住 ⌘/Shift 点选`}
            {subTab === 'keymap' &&
              `当前编辑：${keymapLayer === 0 ? '基础层 (Layer 0)' : 'Fn 组合层 (Layer 1)'} · 点击任意键即可改键`}
            {subTab === 'lighting' &&
              `实时灯光氛围预览 · 当前灯效：${KB_LIGHTING_EFFECTS.find((e) => e.id === state.lighting.effectId)?.name ?? '自定义'}`}
            {subTab === 'socd' && '68 键物理布局预览（敲击实体键盘实时点亮）'}
          </span>
          <div className="badge-row">
            {subTab === 'trigger' && (
              <>
                <button className="mini-chip" onClick={() => selectPreset('wasd')}>
                  选 WASD
                </button>
                <button className="mini-chip" onClick={() => selectPreset('alpha')}>
                  选字母区
                </button>
                <button className="mini-chip" onClick={() => selectPreset('all')}>
                  全选 68 键
                </button>
              </>
            )}
            <div className="theme-pills" title="切换键盘客制化配色（自动模式随系统浅/深切换）">
              {(
                [
                  ['auto', '自动'],
                  ['oblivion', '石墨灰'],
                  ['silver', '银白铝'],
                  ['obsidian', '黑曜石'],
                ] as const
              ).map(([id, label]) => (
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
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <HallEffectBoard
          mode={subTab === 'lighting' ? 'lighting' : subTab === 'keymap' ? 'keymap' : 'trigger'}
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
          selectedCodes={selectedCodes}
          pressedCodes={pressedCodes}
          liveTravelMap={liveTrackingActive ? liveTravelMap : undefined}
          onChangeSelection={setSelectedCodes}
        />
      </section>

      {/* Sub-tab 1: Magnetic Trigger & RT + Animated Cutaway */}
      {subTab === 'trigger' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              触发行程与 Rapid Trigger（
              {selectedCodes.length === 1
                ? primarySelected?.label ?? '-'
                : `批量 ${selectedCodes.length} 键`}
              ）
            </h3>

            <div className="row">
              <span className="muted">触发行程（Actuation）</span>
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

            <label className="toggle-row" style={{ marginBottom: 12 }}>
              <div>
                <strong>Rapid Trigger（快速触发）</strong>
                <div className="muted" style={{ fontSize: 12 }}>抬起即重置、再按即触发，FPS 急停核心</div>
              </div>
              <input
                type="checkbox"
                checked={draftRtEnabled}
                disabled={readOnly || busy}
                onChange={(e) => {
                  setDraftRtEnabled(e.target.checked);
                  setTriggerDirty(true);
                }}
              />
            </label>

            {draftRtEnabled && (
              <>
                <div className="row">
                  <span className="muted">RT 按下 / 抬起灵敏度</span>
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
              <span className="muted">顶部 / 底部死区（Dead Zone）</span>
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
                <strong>防误触二次确认：</strong>你正在将 {selectedCodes.length} 键批量设为{' '}
                {draftActuation.toFixed(2)}mm（&lt; 0.15mm），可能造成轻放即误触。确认写入？
                <div className="badge-row" style={{ marginTop: 8 }}>
                  <button className="btn danger" onClick={() => handleApplyTrigger(true)}>
                    确认写入极低行程
                  </button>
                  <button className="btn" onClick={() => setConfirmBulkDanger(false)}>
                    取消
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

      {/* Sub-tab 2: Keymap & Fn Layer */}
      {subTab === 'keymap' && primarySelected && (
        <div className="grid-2 fade-in">
          <section className="card">
            <div className="row">
              <h3 style={{ margin: 0 }}>层切换与当前键位</h3>
              <div className="segmented-tabs">
                <button
                  className={`seg-btn ${keymapLayer === 0 ? 'active' : ''}`}
                  onClick={() => setKeymapLayer(0)}
                >
                  基础层
                </button>
                <button
                  className={`seg-btn ${keymapLayer === 1 ? 'active' : ''}`}
                  onClick={() => setKeymapLayer(1)}
                >
                  Fn 组合层
                </button>
              </div>
            </div>

            <div className="row">
              <span className="muted">当前选中物理键</span>
              <strong>
                {primarySelected.label}（PCB 槽位 #{primarySelected.matrixIndex}）
              </strong>
            </div>
            <div className="row">
              <span className="muted">当前映射结果</span>
              <strong style={{ color: 'var(--accent-text)' }}>
                {selectedKeymapEntry?.displayLabel ?? primarySelected.label}
              </strong>
            </div>

            <button
              className="btn"
              style={{ marginTop: 8 }}
              disabled={readOnly || busy}
              onClick={() => onResetKeyToFactory(keymapLayer, primarySelected.matrixIndex)}
            >
              ↺ 一键恢复此键出厂默认（按 0x07 出厂表）
            </button>
          </section>

          <section className="card">
            <h3 style={{ marginTop: 0 }}>快捷改键（点击即写入板载）</h3>
            {(['mac', 'fn', 'basic'] as const).map((cat) => (
              <div key={cat} style={{ marginBottom: 12 }}>
                <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
                  {cat === 'mac' ? 'macOS 高频快捷键' : cat === 'fn' ? 'F 区与方向键' : '基础修饰键与功能键'}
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
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* Sub-tab 3: RGB Lighting (24 Effects) */}
      {subTab === 'lighting' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <h3 style={{ marginTop: 0 }}>24 种内置 RGB 灯效（即点即生效）</h3>
            <div className="preset-grid">
              {KB_LIGHTING_EFFECTS.map((eff) => (
                <button
                  key={eff.id}
                  className={`preset-btn ${state.lighting.effectId === eff.id ? 'active' : ''}`}
                  disabled={readOnly || busy}
                  onClick={() => onSetLighting({ ...state.lighting, effectId: eff.id })}
                >
                  {eff.name}
                </button>
              ))}
            </div>
          </section>

          <section className="card">
            <h3 style={{ marginTop: 0 }}>亮度、速度与自定义色彩</h3>

            <div className="row">
              <span className="muted">灯光亮度（松手生效）</span>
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
              <span className="muted">动画速度（松手生效）</span>
              <strong>档位 {(draftSpeed ?? state.lighting.speed) + 1} / 5</strong>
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
                使用自定义单色（关闭则用预设彩虹色盘）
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
      )}

      {/* Sub-tab 4: SOCD & JSON Backup */}
      {subTab === 'socd' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <div className="row">
              <h3 style={{ margin: 0 }}>SOCD 急停配对</h3>
              <span className="badge warn">预设保存 · 待实机核对 SOCD 写字节</span>
            </div>
            {state.socdPairs.map((pair) => (
              <div className="row" key={pair.id}>
                <code>
                  {pair.keyA} ↔ {pair.keyB}
                </code>
                <select
                  className="btn"
                  value={pair.mode}
                  onChange={(e) =>
                    onUpdateSocdPairs(
                      state.socdPairs.map((p) =>
                        p.id === pair.id
                          ? { ...p, mode: e.target.value as SocdPairConfig['mode'] }
                          : p,
                      ),
                    )
                  }
                >
                  <option value="last-input">后输入优先（Last Input）</option>
                  <option value="neutral">同时按下回中（Neutral）</option>
                  <option value="first-priority">先输入优先</option>
                </select>
              </div>
            ))}
          </section>

          <section className="card">
            <h3 style={{ marginTop: 0 }}>68 键磁轴配置 JSON 备份与恢复</h3>
            <p className="muted">导出全部 68 键行程、RT、死区与 Mac 模式快照，随时一键恢复。</p>
            {importError && <p style={{ color: 'var(--red)', fontSize: 12 }}>{importError}</p>}
            <div className="badge-row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={onExportBackup}>
                导出配置 JSON
              </button>
              <label
                className="btn primary"
                style={{
                  opacity: readOnly || busy ? 0.45 : 1,
                  pointerEvents: readOnly || busy ? 'none' : 'auto',
                }}
              >
                导入并恢复 JSON
                <input
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={handleFileImport}
                />
              </label>
            </div>
          </section>
        </div>
      )}

      <FloatingSaveBar
        visible={triggerDirty && subTab === 'trigger'}
        summary={`已修改 ${selectedCodes.length} 颗按键的磁轴触发参数（${draftActuation.toFixed(2)}mm）`}
        busy={busy}
        readOnly={readOnly}
        onApply={() => handleApplyTrigger(false)}
        onDiscard={discardTrigger}
      />
    </div>
  );
}
