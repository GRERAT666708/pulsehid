import { useEffect, useState, type ChangeEvent } from 'react';
import {
  formatHex,
  type DeviceProfileDefinition,
  type DpiStage,
  type HidDeviceHandle,
  type MouseButtonMapping,
  type MouseCapabilities,
  type MouseConfigBackupV1,
  type MouseConfigState,
  type VerificationTier,
} from '@pulsehid/hid-core';
import {
  DOM_CODE_TO_MOUSE_HID_USAGE,
  encodeMouseKeyCombo,
  HID_MOD_LALT,
  HID_MOD_LCTRL,
  HID_MOD_LGUI,
  HID_MOD_LSHIFT,
  MOUSE_BUTTON_PRESET_GROUPS,
  POLLING_RATE_LIST_8K,
  SUPPORTED_BRAND_CATALOG,
} from '@pulsehid/protocols';
import { useI18n } from '../../i18n/index.js';
import {
  localizeBrandChip,
  localizeDeviceDisplayName,
  localizeMouseButtonMappingLabel,
  localizeMouseButtonName,
  localizeMousePresetLabel,
  localizePowerMode,
  localizeTelemetryKey,
} from '../../i18n/catalog-l10n.js';
import type { BluetoothBatteryInfo, TelemetrySnapshotDto } from '../../transports/tauri.js';
import { FloatingSaveBar } from '../common/FloatingSaveBar.js';
import { VerificationBadge } from '../common/VerificationBadge.js';
import { MouseVisualizerSvg } from './MouseVisualizerSvg.js';

export interface MousePanelProps {
  runtimeKind: 'tauri' | 'webhid';
  readOnly: boolean;
  busy: boolean;
  handle: HidDeviceHandle | null;
  availableMice?: Array<{ id: string; label: string }>;
  onSelectMouse?: (id: string) => void;
  profile: DeviceProfileDefinition | null;
  protocolSource: 'native' | 'openmouse-bridge';
  verificationTier: VerificationTier;
  config: MouseConfigState | null;
  telemetry: TelemetrySnapshotDto | null;
  btBatteries: BluetoothBatteryInfo[];
  autostart: boolean;
  onConnectMouse: () => void;
  onLoadVirtualMouse: () => void;
  onOpenDeviceReport: () => void;
  onToggleAutostart: (enabled: boolean) => void;
  onRefresh: () => void;
  onSwitchActiveDpiStage: (stageIndex: number) => void;
  onApplyDpi: (stages: DpiStage[], activeStage: number, stageCount: number) => void;
  onSetPollingRate: (wiredHz: number, wirelessHz: number) => void;
  onSetSensorFlags: (patch: {
    lodMm: number;
    motionSync: boolean;
    angleSnapping: boolean;
    rippleControl: boolean;
    glassMode?: boolean;
    powerMode?: string;
    angleTuning?: number;
  }) => void;
  onSetProfile?: (profileIndex: number) => void;
  onSetDebounce: (ms: number) => void;
  onSetSleepMinutes: (minutes: number) => void;
  onSetButtonMapping: (
    buttonIndex: number,
    mapping: Pick<MouseButtonMapping, 'actionKind' | 'rawType' | 'rawValue' | 'label'>,
  ) => void;
  onResetButtons: () => void;
  onExportBackup: () => void;
  onImportBackup: (backup: MouseConfigBackupV1) => void;
}

type MouseSubTab = 'performance' | 'buttons' | 'power';

const SLEEP_PRESETS_MIN = [0, 1, 3, 5, 10, 15, 30];
const DPI_QUICK_CHIPS = [400, 800, 1200, 1600, 3200, 6400];

export function MousePanel({
  runtimeKind,
  readOnly,
  busy,
  handle,
  availableMice = [],
  onSelectMouse,
  profile,
  protocolSource,
  verificationTier,
  config,
  telemetry,
  btBatteries,
  autostart,
  onConnectMouse,
  onLoadVirtualMouse,
  onOpenDeviceReport,
  onToggleAutostart,
  onRefresh,
  onSwitchActiveDpiStage,
  onApplyDpi,
  onSetPollingRate,
  onSetSensorFlags,
  onSetProfile,
  onSetDebounce,
  onSetSleepMinutes,
  onSetButtonMapping,
  onResetButtons,
  onExportBackup,
  onImportBackup,
}: MousePanelProps) {
  const { locale, pick } = useI18n();
  const [subTab, setSubTab] = useState<MouseSubTab>('performance');
  const [independentXY, setIndependentXY] = useState(false);
  const [draftStages, setDraftStages] = useState<DpiStage[] | null>(null);
  const [draftStageCount, setDraftStageCount] = useState<number | null>(null);
  const [draftDebounce, setDraftDebounce] = useState<number | null>(null);
  const [draftAngle, setDraftAngle] = useState<number | null>(null);
  const [selectedButton, setSelectedButton] = useState<number>(3); // Default to Side Back button
  const [importError, setImportError] = useState<string | null>(null);
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [capturedCombo, setCapturedCombo] = useState<{
    modMask: number;
    hidUsage: number;
    label: string;
  } | null>(null);

  // Clear uncommitted drafts whenever active mouse or onboard profile changes (prevents cross-profile overwrite)
  useEffect(() => {
    setDraftStages(null);
    setDraftStageCount(null);
    setDraftDebounce(null);
    setDraftAngle(null);
    setImportError(null);
    setRecordingShortcut(false);
    setCapturedCombo(null);
  }, [handle?.info.id, config?.profileIndex]);

  // Capture arbitrary macOS keyboard combo for mouse button remapping without triggering browser shortcuts
  useEffect(() => {
    if (!recordingShortcut) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (
        ev.key === 'Meta' ||
        ev.key === 'Control' ||
        ev.key === 'Shift' ||
        ev.key === 'Alt'
      ) {
        return;
      }
      const usage = DOM_CODE_TO_MOUSE_HID_USAGE[ev.code];
      if (!usage) return;
      let modMask = 0;
      if (ev.ctrlKey) modMask |= HID_MOD_LCTRL;
      if (ev.shiftKey) modMask |= HID_MOD_LSHIFT;
      if (ev.altKey) modMask |= HID_MOD_LALT;
      if (ev.metaKey) modMask |= HID_MOD_LGUI;
      const encoded = encodeMouseKeyCombo(modMask, usage);
      setCapturedCombo({
        modMask,
        hidUsage: usage,
        label: encoded.label,
      });
      setRecordingShortcut(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingShortcut]);

  if (!config || !handle) {
    const mouseBrands = SUPPORTED_BRAND_CATALOG.find((g) => g.category === 'mouse');
    return (
      <section className="card empty-hero">
        <div className="empty-icon">🖱️</div>
        <h2>{pick('尚未检测到兼容电竞鼠标', 'No Compatible Gaming Mouse Detected')}</h2>
        <p className="muted" style={{ maxWidth: 540, textAlign: 'center' }}>
          {pick(
            <>
              插入 2.4G 接收器或 USB-C 有线后将自动直连，已覆盖迈从原生真机驱动与{' '}
              <strong>@openmouse/protocol 100+ 主流电竞鼠标</strong>。如未被识别，可一键脱敏上报描述符。
            </>,
            <>
              Plug in a 2.4G receiver or USB-C cable to auto-connect—supporting native verified MCHOSE drivers plus{' '}
              <strong>100+ gaming mice via @openmouse/protocol</strong>. Not detected? Submit a privacy-redacted device report.
            </>,
          )}
        </p>
        <div className="badge-row" style={{ marginTop: 14, justifyContent: 'center' }}>
          <button className="btn primary" disabled={busy} onClick={onConnectMouse}>
            {pick('连接鼠标（100+ 型号）', 'Connect Mouse (100+ Models)')}
          </button>
          <button className="btn" disabled={busy} onClick={onLoadVirtualMouse}>
            {pick('加载虚拟 A7 V2 Pro 演示', 'Load Virtual A7 V2 Pro Demo')}
          </button>
          <button className="btn ghost" onClick={onOpenDeviceReport}>
            {pick('上报我的设备', 'Report My Device')}
          </button>
        </div>
        {mouseBrands && (
          <div className="brand-chip-wall">
            {mouseBrands.brands.slice(0, 18).map((b) => (
              <span key={b} className="brand-chip">
                {localizeBrandChip(b, locale)}
              </span>
            ))}
            <span className="brand-chip muted">{pick('等 50+ 品牌', '+ 50+ Brands')}</span>
          </div>
        )}
      </section>
    );
  }

  const caps: MouseCapabilities =
    profile?.capabilities.kind === 'mouse'
      ? profile.capabilities
      : {
          kind: 'mouse',
          dpiMin: 50,
          dpiMax: 26000,
          dpiStep: 50,
          maxDpiStages: 6,
          xyIndependentDpi: true,
          pollingRatesHz: [...POLLING_RATE_LIST_8K],
          lodOptionsMm: [1, 2],
          debounceMinMs: 0,
          debounceMaxMs: 20,
          supportsMotionSync: true,
          supportsRippleControl: true,
          supportsAngleSnapping: true,
          supportsSleepTimer: true,
          supportsBatteryRead: true,
          buttonCount: config.buttons.length,
        };

  const stages = draftStages ?? config.dpiStages;
  const activeStage = config.activeDpiStage;
  const stageCount = draftStageCount ?? config.dpiStageCount;
  const hasDpiDraft = draftStages !== null || draftStageCount !== null;
  const activeDpiObj = stages[activeStage] ?? stages[0];
  const pollingOptions = caps.pollingRatesHz.length > 0 ? caps.pollingRatesHz : [...POLLING_RATE_LIST_8K];
  const hasButtonsTab = protocolSource === 'native' || config.buttons.length > 0;

  const updateStageDpi = (index: number, axis: 'x' | 'y' | 'both', value: number) => {
    const safe = Number.isFinite(value) ? value : 800;
    const clamped = Math.max(
      caps.dpiMin,
      Math.min(caps.dpiMax, Math.round(safe / caps.dpiStep) * caps.dpiStep),
    );
    const next = stages.map((s) => {
      if (s.index !== index) return s;
      if (axis === 'both') return { ...s, dpiX: clamped, dpiY: clamped };
      if (axis === 'x') return { ...s, dpiX: clamped };
      return { ...s, dpiY: clamped };
    });
    setDraftStages(next);
  };

  const commitDpi = () => {
    const clampedActive = Math.min(activeStage, stageCount - 1);
    onApplyDpi(stages, clampedActive, stageCount);
    setDraftStages(null);
    setDraftStageCount(null);
  };

  const discardDpi = () => {
    setDraftStages(null);
    setDraftStageCount(null);
  };

  const handleFileImport = async (ev: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as MouseConfigBackupV1;
      if (parsed.schemaVersion !== 1 || !parsed.config || !Array.isArray(parsed.config.dpiStages)) {
        throw new Error(
          pick(
            'JSON 格式不匹配（需要 PulseHID 鼠标备份文件）',
            'Invalid JSON format (expected a PulseHID mouse backup file)',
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

  return (
    <div className="panel-stack fade-in">
      {/* Compact Device Header + Sub-tabs */}
      <div className="panel-header-bar">
        <div>
          <h2 className="panel-title">
            {localizeDeviceDisplayName(profile?.displayName ?? handle.info.productName, locale)}
            <VerificationBadge tier={verificationTier} note={profile?.verificationNote} />
            <span className="pill-tag">
              {protocolSource === 'native'
                ? pick('原生驱动', 'Native Driver')
                : pick('OpenMouse 桥接', 'OpenMouse Bridge')}
            </span>
            {config.firmwareVersion && (
              <span className="pill-tag">
                {pick('固件', 'FW')} {config.firmwareVersion}
              </span>
            )}
          </h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            {formatHex(handle.info.vendorId)}:{formatHex(handle.info.productId)} ·{' '}
            {config.battery?.linkState === 'wired'
              ? pick('USB-C 有线', 'USB-C Wired')
              : pick('2.4G 无线', '2.4G Wireless')}{' '}
            · {activeDpiObj?.dpiX ?? 800} DPI · {config.pollingRateHz} Hz ·{' '}
            {pick('电量', 'Battery')} {telemetry?.percent ?? config.battery?.percent ?? '--'}%
          </p>
        </div>

        <div className="badge-row">
          <div className="segmented-tabs">
            <button
              className={`seg-btn ${subTab === 'performance' ? 'active' : ''}`}
              onClick={() => setSubTab('performance')}
            >
              {pick('性能与 DPI', 'Performance & DPI')}
            </button>
            {hasButtonsTab && (
              <button
                className={`seg-btn ${subTab === 'buttons' ? 'active' : ''}`}
                onClick={() => setSubTab('buttons')}
              >
                {protocolSource === 'native'
                  ? pick('6 键可视化改键', '6-Button Remap')
                  : pick(`按键映射 (${config.buttons.length})`, `Buttons (${config.buttons.length})`)}
              </button>
            )}
            <button
              className={`seg-btn ${subTab === 'power' ? 'active' : ''}`}
              onClick={() => setSubTab('power')}
            >
              {pick('电源与备份', 'Power & Backup')}
            </button>
          </div>
          <button className="btn ghost" disabled={busy} onClick={onRefresh}>
            {pick('↻ 刷新', '↻ Refresh')}
          </button>
        </div>
      </div>

      {availableMice.length >= 2 && onSelectMouse && (
        <div className="device-switcher-bar">
          <span className="muted" style={{ fontSize: 12 }}>
            {pick(`已接入 ${availableMice.length} 只鼠标：`, `${availableMice.length} Mice Connected:`)}
          </span>
          <div className="pill-group">
            {availableMice.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`pill ${handle.info.id === m.id ? 'active' : ''}`}
                disabled={busy}
                onClick={() => onSelectMouse(m.id)}
              >
                {localizeDeviceDisplayName(m.label, locale)}
              </button>
            ))}
          </div>
        </div>
      )}

      {protocolSource === 'openmouse-bridge' && readOnly && (
        <div className="notice">
          {pick(
            <>
              🔒 该鼠标通过 <strong>OpenMouse 多品牌桥接层</strong> 接入，默认已开启<strong>只读安全保护</strong>。如需修改参数，请在左下角点击解锁（解锁前可自动保存一份配置快照）。
            </>,
            <>
              🔒 Connected via the <strong>OpenMouse Multi-Brand Bridge</strong> with{' '}
              <strong>Safe Read-Only Mode</strong> enabled by default. Unlock writes in the bottom-left sidebar when ready (optional auto-backup snapshot before unlocking).
            </>,
          )}
        </div>
      )}

      {caps.maxProfiles && caps.maxProfiles > 1 && onSetProfile && (
        <div className="row" style={{ marginBottom: 0 }}>
          <div className="pill-group">
            {Array.from({ length: config.profileCount ?? caps.maxProfiles }, (_, idx) => (
              <button
                key={idx}
                className={`pill ${config.profileIndex === idx ? 'active' : ''}`}
                disabled={readOnly || busy}
                onClick={() => onSetProfile(idx)}
              >
                Profile {idx + 1}
              </button>
            ))}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            {pick(
              '板载多配置槽位（切换即时同步 DPI、传感与按键映射）',
              'Onboard profile slots (switches DPI, sensor & button bindings)',
            )}
          </span>
        </div>
      )}

      {subTab === 'performance' && (
        <div className="panel-stack fade-in">
          {/* DPI Multi-Stage Editor */}
          <section className="card">
            <div className="row">
              <div>
                <h3 style={{ margin: 0 }}>{pick('多档位 DPI 与精确调节', 'Multi-Stage DPI')}</h3>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  {pick(
                    '点击卡片标题栏可即刻切换当前激活档位；调整数值后在底部浮条点击「写入板载内存」生效。',
                    'Click a stage pill to switch active DPI immediately; click "Write to Onboard Memory" below after editing values.',
                  )}
                </p>
              </div>
              <div className="badge-row">
                {caps.xyIndependentDpi && (
                  <label className="badge" style={{ cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={independentXY}
                      onChange={(e) => setIndependentXY(e.target.checked)}
                      style={{ marginRight: 6 }}
                    />
                    {pick('X / Y 独立轴', 'Independent X / Y')}
                  </label>
                )}
                {caps.maxDpiStages > 1 && (
                  <select
                    className="btn"
                    value={stageCount}
                    disabled={readOnly || busy}
                    onChange={(e) => setDraftStageCount(Number(e.target.value))}
                  >
                    {Array.from({ length: Math.min(caps.maxDpiStages, stages.length) }, (_, idx) => idx + 1).map((n) => (
                      <option key={n} value={n}>
                        {pick(`启用 ${n} 档`, `${n} Stage${n > 1 ? 's' : ''}`)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="dpi-grid">
              {stages.slice(0, stageCount).map((stage) => {
                const isAct = activeStage === stage.index;
                const color = stage.colorHex ?? '#3b82f6';
                return (
                  <div
                    key={stage.index}
                    className={`dpi-card ${isAct ? 'active' : ''}`}
                    style={{ '--stage-color': color } as React.CSSProperties}
                  >
                    <div className="row" style={{ marginBottom: 8 }}>
                      <button
                        className={`pill ${isAct ? 'active' : ''}`}
                        disabled={readOnly || busy}
                        onClick={() => onSwitchActiveDpiStage(stage.index)}
                      >
                        <span className="color-dot" style={{ background: color }} />
                        {pick(`档位 ${stage.index + 1}`, `Stage ${stage.index + 1}`)}{' '}
                        {isAct ? pick('· 激活', '· Active') : ''}
                      </button>

                      <div className="num-input-group">
                        <input
                          type="number"
                          className="num-input"
                          min={caps.dpiMin}
                          max={caps.dpiMax}
                          step={caps.dpiStep}
                          disabled={readOnly || busy}
                          value={stage.dpiX}
                          onChange={(e) =>
                            updateStageDpi(
                              stage.index,
                              independentXY ? 'x' : 'both',
                              Number(e.target.value),
                            )
                          }
                        />
                        {independentXY && (
                          <>
                            <span className="muted">×</span>
                            <input
                              type="number"
                              className="num-input"
                              min={caps.dpiMin}
                              max={caps.dpiMax}
                              step={caps.dpiStep}
                              disabled={readOnly || busy}
                              value={stage.dpiY}
                              onChange={(e) =>
                                updateStageDpi(stage.index, 'y', Number(e.target.value))
                              }
                            />
                          </>
                        )}
                      </div>
                    </div>

                    <input
                      type="range"
                      min={caps.dpiMin}
                      max={caps.dpiMax}
                      step={caps.dpiStep}
                      disabled={readOnly || busy}
                      value={stage.dpiX}
                      onChange={(e) =>
                        updateStageDpi(
                          stage.index,
                          independentXY ? 'x' : 'both',
                          Number(e.target.value),
                        )
                      }
                      style={{ width: '100%' }}
                    />

                    {independentXY && (
                      <input
                        type="range"
                        min={caps.dpiMin}
                        max={caps.dpiMax}
                        step={caps.dpiStep}
                        disabled={readOnly || busy}
                        value={stage.dpiY}
                        onChange={(e) => updateStageDpi(stage.index, 'y', Number(e.target.value))}
                        style={{ width: '100%', marginTop: 4 }}
                      />
                    )}

                    <div className="quick-chips">
                      {DPI_QUICK_CHIPS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`mini-chip ${stage.dpiX === preset ? 'active' : ''}`}
                          disabled={readOnly || busy}
                          onClick={() => updateStageDpi(stage.index, 'both', preset)}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Polling Rate & Sensor Controls */}
          <div className="grid-2">
            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('回报率与传感器精度（即点即生效）', 'Polling Rate & Sensor Precision')}
              </h3>
              {caps.pollingRatesHz.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div className="muted" style={{ marginBottom: 8 }}>
                    {pick(
                      `回报率（当前${config.battery?.linkState === 'wired' ? '有线' : '无线'}：${config.pollingRateHz} Hz · 有线 ${config.wiredPollingRateHz} / 无线 ${config.wirelessPollingRateHz} Hz）`,
                      `Polling Rate (${config.battery?.linkState === 'wired' ? 'Wired' : 'Wireless'}: ${config.pollingRateHz} Hz · Wired ${config.wiredPollingRateHz} / 2.4G ${config.wirelessPollingRateHz} Hz)`,
                    )}
                  </div>
                  <div className="pill-group">
                    {pollingOptions.map((hz) => (
                      <button
                        key={hz}
                        className={`pill ${config.pollingRateHz === hz ? 'active' : ''}`}
                        disabled={readOnly || busy}
                        onClick={() => onSetPollingRate(hz, hz)}
                      >
                        {hz} Hz
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {caps.lodOptionsMm.length > 0 && (
                <div className="row">
                  <span className="muted">{pick('静默高度（LOD）', 'Lift-Off Distance (LOD)')}</span>
                  <div className="pill-group">
                    {caps.lodOptionsMm.map((mm) => (
                      <button
                        key={mm}
                        className={`pill ${config.lodMm === mm ? 'active' : ''}`}
                        disabled={readOnly || busy}
                        onClick={() =>
                          onSetSensorFlags({
                            lodMm: mm,
                            motionSync: config.motionSync,
                            angleSnapping: config.angleSnapping,
                            rippleControl: config.rippleControl,
                            glassMode: config.glassMode,
                            powerMode: config.powerMode,
                            angleTuning: config.angleTuning,
                          })
                        }
                      >
                        {mm} mm
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {caps.powerModes && caps.powerModes.length > 0 && (
                <div className="row">
                  <span className="muted">{pick('传感器性能档位', 'Sensor Power Mode')}</span>
                  <div className="pill-group">
                    {caps.powerModes.map((mode) => (
                      <button
                        key={mode}
                        className={`pill ${config.powerMode === mode ? 'active' : ''}`}
                        disabled={readOnly || busy}
                        onClick={() =>
                          onSetSensorFlags({
                            lodMm: config.lodMm,
                            motionSync: config.motionSync,
                            angleSnapping: config.angleSnapping,
                            rippleControl: config.rippleControl,
                            glassMode: config.glassMode,
                            powerMode: mode,
                            angleTuning: config.angleTuning,
                          })
                        }
                      >
                        {localizePowerMode(mode, locale)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {caps.supportsAngleTuning && (
                <div style={{ marginTop: 12 }}>
                  <div className="row" style={{ marginBottom: 4 }}>
                    <span className="muted">{pick('传感器角度微调（Angle Tuning）', 'Sensor Angle Tuning')}</span>
                    <div className="badge-row">
                      <strong>{(draftAngle ?? config.angleTuning ?? 0) > 0 ? `+${draftAngle ?? config.angleTuning ?? 0}°` : `${draftAngle ?? config.angleTuning ?? 0}°`}</strong>
                      {(config.angleTuning ?? 0) !== 0 && (
                        <button
                          type="button"
                          className="mini-chip"
                          disabled={readOnly || busy}
                          onClick={() =>
                            onSetSensorFlags({
                              lodMm: config.lodMm,
                              motionSync: config.motionSync,
                              angleSnapping: config.angleSnapping,
                              rippleControl: config.rippleControl,
                              glassMode: config.glassMode,
                              powerMode: config.powerMode,
                              angleTuning: 0,
                            })
                          }
                        >
                          {pick('归零', 'Reset 0°')}
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={1}
                    disabled={readOnly || busy}
                    value={draftAngle ?? config.angleTuning ?? 0}
                    onChange={(e) => setDraftAngle(Number(e.target.value))}
                    onPointerUp={() => {
                      if (draftAngle !== null && draftAngle !== (config.angleTuning ?? 0)) {
                        onSetSensorFlags({
                          lodMm: config.lodMm,
                          motionSync: config.motionSync,
                          angleSnapping: config.angleSnapping,
                          rippleControl: config.rippleControl,
                          glassMode: config.glassMode,
                          powerMode: config.powerMode,
                          angleTuning: draftAngle,
                        });
                      }
                      setDraftAngle(null);
                    }}
                    onKeyUp={() => {
                      if (draftAngle !== null && draftAngle !== (config.angleTuning ?? 0)) {
                        onSetSensorFlags({
                          lodMm: config.lodMm,
                          motionSync: config.motionSync,
                          angleSnapping: config.angleSnapping,
                          rippleControl: config.rippleControl,
                          glassMode: config.glassMode,
                          powerMode: config.powerMode,
                          angleTuning: draftAngle,
                        });
                      }
                      setDraftAngle(null);
                    }}
                    style={{ width: '100%' }}
                  />
                </div>
              )}

              {caps.debounceMaxMs > 0 && (
                <>
                  <div className="row">
                    <span className="muted">
                      {pick('按键防抖（Debounce · 松手生效）', 'Click Debounce (applies on release)')}
                    </span>
                    <strong>{draftDebounce ?? config.debounceMs} ms</strong>
                  </div>
                  <input
                    type="range"
                    min={caps.debounceMinMs}
                    max={caps.debounceMaxMs}
                    step={1}
                    disabled={readOnly || busy}
                    value={draftDebounce ?? config.debounceMs}
                    onChange={(e) => setDraftDebounce(Number(e.target.value))}
                    onPointerUp={() => {
                      if (draftDebounce !== null && draftDebounce !== config.debounceMs) {
                        onSetDebounce(draftDebounce);
                      }
                      setDraftDebounce(null);
                    }}
                    onKeyUp={() => {
                      if (draftDebounce !== null && draftDebounce !== config.debounceMs) {
                        onSetDebounce(draftDebounce);
                      }
                      setDraftDebounce(null);
                    }}
                    style={{ width: '100%' }}
                  />
                </>
              )}
            </section>

            <section className="card">
              <h3 style={{ marginTop: 0 }}>{pick('传感器算法与休眠策略', 'Sensor Features & Sleep')}</h3>
              <div className="toggle-list">
                {caps.supportsMotionSync && (
                  <label className="toggle-row">
                    <div>
                      <strong>{pick('Motion Sync（移动同步）', 'Motion Sync')}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {pick(
                          '对齐传感器采样与 USB 轮询周期，轨迹更顺滑',
                          'Aligns sensor frames with USB polling intervals for smoother tracking',
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={readOnly || busy}
                      checked={config.motionSync}
                      onChange={(e) =>
                        onSetSensorFlags({
                          lodMm: config.lodMm,
                          motionSync: e.target.checked,
                          angleSnapping: config.angleSnapping,
                          rippleControl: config.rippleControl,
                          glassMode: config.glassMode,
                          powerMode: config.powerMode,
                          angleTuning: config.angleTuning,
                        })
                      }
                    />
                  </label>
                )}

                {caps.supportsAngleSnapping && (
                  <label className="toggle-row">
                    <div>
                      <strong>{pick('直线修正（Angle Snapping）', 'Angle Snapping')}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {pick(
                          '抑制水平/垂直微小抖动，适合制图与拉枪',
                          'Suppresses minor vertical jitter on horizontal flicks',
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={readOnly || busy}
                      checked={config.angleSnapping}
                      onChange={(e) =>
                        onSetSensorFlags({
                          lodMm: config.lodMm,
                          motionSync: config.motionSync,
                          angleSnapping: e.target.checked,
                          rippleControl: config.rippleControl,
                          glassMode: config.glassMode,
                          powerMode: config.powerMode,
                          angleTuning: config.angleTuning,
                        })
                      }
                    />
                  </label>
                )}

                {caps.supportsRippleControl && (
                  <label className="toggle-row">
                    <div>
                      <strong>{pick('波纹控制（Ripple Control）', 'Ripple Control')}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {pick(
                          '高 DPI 档位下平滑传感器高频微抖',
                          'Smooths high-frequency micro-jitter at elevated DPI levels',
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={readOnly || busy}
                      checked={config.rippleControl}
                      onChange={(e) =>
                        onSetSensorFlags({
                          lodMm: config.lodMm,
                          motionSync: config.motionSync,
                          angleSnapping: config.angleSnapping,
                          rippleControl: e.target.checked,
                          glassMode: config.glassMode,
                          powerMode: config.powerMode,
                          angleTuning: config.angleTuning,
                        })
                      }
                    />
                  </label>
                )}

                {caps.supportsGlassMode && (
                  <label className="toggle-row">
                    <div>
                      <strong>{pick('玻璃鼠标垫模式（Glass Mode）', 'Glass Mousepad Mode')}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {pick(
                          '针对玻璃/硬质高反光鼠标垫优化光学追踪稳定性',
                          'Optimizes optical tracking on glass and hard reflective surfaces',
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={readOnly || busy}
                      checked={Boolean(config.glassMode)}
                      onChange={(e) =>
                        onSetSensorFlags({
                          lodMm: config.lodMm,
                          motionSync: config.motionSync,
                          angleSnapping: config.angleSnapping,
                          rippleControl: config.rippleControl,
                          glassMode: e.target.checked,
                          powerMode: config.powerMode,
                          angleTuning: config.angleTuning,
                        })
                      }
                    />
                  </label>
                )}

                {!caps.supportsMotionSync && !caps.supportsAngleSnapping && !caps.supportsRippleControl && (
                  <p className="muted" style={{ fontSize: 13 }}>
                    {pick('当前设备未暴露独立的传感器算法开关。', 'This device does not expose independent sensor toggles.')}
                  </p>
                )}
              </div>

              {caps.supportsSleepTimer && (
                <div style={{ marginTop: 14 }}>
                  <div className="muted" style={{ marginBottom: 8 }}>
                    {pick('无线休眠时间', 'Wireless Sleep Timer')}
                  </div>
                  <div className="pill-group">
                    {SLEEP_PRESETS_MIN.map((m) => (
                      <button
                        key={m}
                        className={`pill ${config.sleepMinutes === m ? 'active' : ''}`}
                        disabled={readOnly || busy}
                        onClick={() => onSetSleepMinutes(m)}
                      >
                        {m === 0 ? pick('永不', 'Never') : pick(`${m} 分`, `${m}m`)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {subTab === 'buttons' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <div className="row">
              <h3 style={{ margin: 0 }}>{pick('交互式 6 键视图', 'Interactive 6-Button Map')}</h3>
              <button className="btn ghost" disabled={readOnly || busy} onClick={onResetButtons}>
                {pick('恢复出厂 6 键', 'Reset All 6 Buttons')}
              </button>
            </div>
            <MouseVisualizerSvg
              buttons={config.buttons}
              selectedIndex={selectedButton}
              activeDpiColorHex={activeDpiObj?.colorHex ?? '#3b82f6'}
              activeDpiValue={activeDpiObj?.dpiX ?? 800}
              onSelectButton={setSelectedButton}
            />
          </section>

          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              {pick('编辑按键：', 'Edit Button: ')}
              {localizeMouseButtonName(
                selectedButton,
                config.buttons[selectedButton]?.name ?? `Button ${selectedButton + 1}`,
                locale,
              )}
            </h3>
            <p className="muted" style={{ marginBottom: 14 }}>
              {pick('当前绑定：', 'Current binding: ')}
              <strong>{localizeMouseButtonMappingLabel(config.buttons[selectedButton], locale)}</strong>
              {selectedButton === 0 &&
                pick(
                  '（防锁死保护：至少需保留一颗鼠标左键）',
                  ' (Anti-lockout guard: at least one Left Click must remain)',
                )}
            </p>

            <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
              {pick('基础鼠标功能', 'Mouse Actions')}
            </div>
            <div className="preset-grid" style={{ marginBottom: 14 }}>
              {MOUSE_BUTTON_PRESET_GROUPS.filter((p) => p.category === 'mouse').map((preset) => {
                const cur = config.buttons[selectedButton];
                const isActive =
                  cur && cur.rawType === preset.rawType && cur.rawValue === preset.rawValue;
                return (
                  <button
                    key={`${preset.actionKind}-${preset.label}`}
                    className={`preset-btn ${isActive ? 'active' : ''}`}
                    disabled={readOnly || busy}
                    onClick={() => onSetButtonMapping(selectedButton, preset)}
                  >
                    {localizeMousePresetLabel(preset.label, locale)}
                  </button>
                );
              })}
            </div>

            <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
              {pick('macOS 高频快捷键', 'macOS Productivity Shortcuts')}
            </div>
            <div className="preset-grid" style={{ marginBottom: 14 }}>
              {MOUSE_BUTTON_PRESET_GROUPS.filter((p) => p.category === 'macos').map((preset) => {
                const cur = config.buttons[selectedButton];
                const isActive =
                  cur && cur.rawType === preset.rawType && cur.rawValue === preset.rawValue;
                return (
                  <button
                    key={`${preset.actionKind}-${preset.label}`}
                    className={`preset-btn ${isActive ? 'active' : ''}`}
                    disabled={readOnly || busy}
                    onClick={() => onSetButtonMapping(selectedButton, preset)}
                  >
                    {localizeMousePresetLabel(preset.label, locale)}
                  </button>
                );
              })}
            </div>

            {protocolSource === 'native' && (
              <div className="shortcut-recorder-box">
                <div className="row" style={{ marginBottom: 8 }}>
                  <strong style={{ fontSize: 12 }}>
                    {pick('🎙 自定义组合键录制（V2 / V3 原生通用）', '🎙 Custom Shortcut Recorder (Native V2 & V3)')}
                  </strong>
                  <button
                    type="button"
                    className={`mini-chip ${recordingShortcut ? 'active' : ''}`}
                    disabled={readOnly || busy}
                    onClick={() => {
                      setCapturedCombo(null);
                      setRecordingShortcut((v) => !v);
                    }}
                  >
                    {recordingShortcut ? pick('取消录制', 'Cancel') : pick('点击开始录制', 'Record Shortcut')}
                  </button>
                </div>
                <div className="muted" style={{ fontSize: 11, marginBottom: 8 }}>
                  {recordingShortcut
                    ? pick(
                        '🔴 正在监听按键… 请直接按下任意单键或组合键（如 ⌘W / ⌘⇧4 / ⌃↑ / Space）',
                        '🔴 Listening… Press any key or combo (e.g. ⌘W, ⌘⇧4, ⌃↑, Space)',
                      )
                    : capturedCombo
                      ? pick(
                          `已捕获：${capturedCombo.label}（预览无误后点击下方写入板载内存）`,
                          `Captured: ${localizeMousePresetLabel(capturedCombo.label, locale)} (click below to write to onboard memory)`,
                        )
                      : pick(
                          '支持任意修饰键（⌘ ⌃ ⌥ ⇧）+ 主键，录制期间会自动拦截浏览器默认动作。',
                          'Supports any modifiers (⌘ ⌃ ⌥ ⇧) + key. Browser shortcuts are safely intercepted while recording.',
                        )}
                </div>
                {capturedCombo && (
                  <div className="badge-row">
                    <button
                      type="button"
                      className="btn primary"
                      disabled={readOnly || busy}
                      onClick={() => {
                        onSetButtonMapping(
                          selectedButton,
                          encodeMouseKeyCombo(
                            capturedCombo.modMask,
                            capturedCombo.hidUsage,
                            capturedCombo.label,
                          ),
                        );
                        setCapturedCombo(null);
                      }}
                    >
                      {pick(
                        `写入「${capturedCombo.label}」到此按键`,
                        `Write "${localizeMousePresetLabel(capturedCombo.label, locale)}"`,
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => setCapturedCombo(null)}
                    >
                      {pick('清除', 'Clear')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'power' && (
        <div className="panel-stack fade-in">
          <div className="grid-2">
            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('macOS 原生电量与启动设置', 'macOS Power & Startup')}
              </h3>
              {runtimeKind === 'tauri' ? (
                <>
                  <label className="toggle-row" style={{ marginBottom: 12 }}>
                    <div>
                      <strong>
                        {pick('登录 macOS 时静默启动到菜单栏', 'Launch Silently in Menu Bar at Login')}
                      </strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {pick(
                          'Rust 后台每 60s 低频查询电量，休眠不唤醒，20% / 10% 各提醒一次',
                          'Polls battery every 60s without waking sleeping mice; alerts once at 20% and 10%',
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autostart}
                      onChange={(e) => onToggleAutostart(e.target.checked)}
                    />
                  </label>
                </>
              ) : (
                <p className="muted">
                  {pick(
                    '当前为网页版 WebHID 模式；安装 macOS 原生客户端可开启菜单栏电量常驻与开机自启。',
                    'Running in WebHID mode. Install the Apple-notarized macOS desktop app for menu-bar battery tracking and login autostart.',
                  )}
                </p>
              )}

              {btBatteries.length > 0 && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                  <div className="muted" style={{ marginBottom: 6 }}>
                    {pick('macOS 蓝牙标准电量（只读）：', 'macOS Bluetooth Batteries (Read-Only):')}
                  </div>
                  {btBatteries.map((b) => (
                    <div className="row" key={`${b.name}-${b.address ?? ''}`}>
                      <span>{b.name}</span>
                      <strong>{b.percent}%</strong>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('鼠标板载配置 JSON 备份与恢复', 'JSON Config Backup & Restore')}
              </h3>
              <p className="muted">
                {pick(
                  '导出当前 DPI、回报率、传感器开关与休眠配置快照，导入时自动校验参数合法性。',
                  'Export a snapshot of DPI stages, polling rate, sensor settings, and sleep timer; imports validate bounds automatically.',
                )}
              </p>
              {importError && <p style={{ color: 'var(--red)', fontSize: 12 }}>{importError}</p>}
              <div className="badge-row" style={{ marginTop: 12 }}>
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
                <button className="btn ghost" onClick={onOpenDeviceReport}>
                  {pick('上报设备诊断', 'Report Device')}
                </button>
              </div>
            </section>
          </div>

          {config.extraTelemetry && Object.keys(config.extraTelemetry).length > 0 && (
            <section className="card">
              <h3 style={{ marginTop: 0 }}>
                {pick('通用协议扩展参数（只读诊断）', 'Extended Protocol Telemetry (Read-Only)')}
              </h3>
              <div className="telemetry-grid">
                {Object.entries(config.extraTelemetry).map(([k, v]) => (
                  <div className="telemetry-item" key={k}>
                    <span className="muted">{localizeTelemetryKey(k, locale)}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <FloatingSaveBar
        visible={hasDpiDraft}
        summary={pick(
          '多档位 DPI 数值已修改，尚未写入鼠标板载内存',
          'DPI stages modified — not yet written to onboard memory',
        )}
        busy={busy}
        readOnly={readOnly}
        onApply={commitDpi}
        onDiscard={discardDpi}
      />
    </div>
  );
}
