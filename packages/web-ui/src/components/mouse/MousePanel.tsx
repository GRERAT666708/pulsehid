import { useState, type ChangeEvent } from 'react';
import {
  formatHex,
  type DpiStage,
  type HidDeviceHandle,
  type MouseButtonMapping,
  type MouseConfigBackupV1,
  type MouseConfigState,
} from '@pulsehid/hid-core';
import { MOUSE_BUTTON_PRESETS, POLLING_RATE_LIST_8K } from '@pulsehid/protocols';
import type { BluetoothBatteryInfo, TelemetrySnapshotDto } from '../../transports/tauri.js';
import { FloatingSaveBar } from '../common/FloatingSaveBar.js';
import { MouseVisualizerSvg } from './MouseVisualizerSvg.js';

export interface MousePanelProps {
  runtimeKind: 'tauri' | 'webhid';
  readOnly: boolean;
  busy: boolean;
  handle: HidDeviceHandle | null;
  config: MouseConfigState | null;
  telemetry: TelemetrySnapshotDto | null;
  btBatteries: BluetoothBatteryInfo[];
  autostart: boolean;
  onConnectMouse: () => void;
  onLoadVirtualMouse: () => void;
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
  }) => void;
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
  config,
  telemetry,
  btBatteries,
  autostart,
  onConnectMouse,
  onLoadVirtualMouse,
  onToggleAutostart,
  onRefresh,
  onSwitchActiveDpiStage,
  onApplyDpi,
  onSetPollingRate,
  onSetSensorFlags,
  onSetDebounce,
  onSetSleepMinutes,
  onSetButtonMapping,
  onResetButtons,
  onExportBackup,
  onImportBackup,
}: MousePanelProps) {
  const [subTab, setSubTab] = useState<MouseSubTab>('performance');
  const [independentXY, setIndependentXY] = useState(false);
  const [draftStages, setDraftStages] = useState<DpiStage[] | null>(null);
  const [draftStageCount, setDraftStageCount] = useState<number | null>(null);
  const [draftDebounce, setDraftDebounce] = useState<number | null>(null);
  const [selectedButton, setSelectedButton] = useState<number>(3); // Default to Side Back button
  const [importError, setImportError] = useState<string | null>(null);

  if (!config || !handle) {
    return (
      <section className="card empty-hero">
        <div className="empty-icon">🖱️</div>
        <h2>尚未检测到 MCHOSE 鼠标</h2>
        <p className="muted" style={{ maxWidth: 460, textAlign: 'center' }}>
          插入 2.4G 接收器或 USB-C 有线后将自动直连；如在浏览器中使用 WebHID，请点击下方按钮授权设备。
        </p>
        <div className="badge-row" style={{ marginTop: 14 }}>
          <button className="btn primary" disabled={busy} onClick={onConnectMouse}>
            连接鼠标（0x3837）
          </button>
          <button className="btn" disabled={busy} onClick={onLoadVirtualMouse}>
            加载虚拟 A7 V2 Pro 演示
          </button>
        </div>
      </section>
    );
  }

  const stages = draftStages ?? config.dpiStages;
  const activeStage = config.activeDpiStage;
  const stageCount = draftStageCount ?? config.dpiStageCount;
  const hasDpiDraft = draftStages !== null || draftStageCount !== null;
  const activeDpiObj = stages[activeStage] ?? stages[0];

  const updateStageDpi = (index: number, axis: 'x' | 'y' | 'both', value: number) => {
    const safe = Number.isFinite(value) ? value : 800;
    const clamped = Math.max(50, Math.min(26000, Math.round(safe / 50) * 50));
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
        throw new Error('JSON 格式不匹配（需要 PulseHID 鼠标备份文件）');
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
            {handle.info.productName}
            <span className="pill-tag">固件 {config.firmwareVersion ?? '-'}</span>
          </h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            {formatHex(handle.info.vendorId)}:{formatHex(handle.info.productId)} · 当前{' '}
            {activeDpiObj?.dpiX ?? 800} DPI · {config.wirelessPollingRateHz} Hz · 电量{' '}
            {telemetry?.percent ?? config.battery?.percent ?? '--'}%
          </p>
        </div>

        <div className="badge-row">
          <div className="segmented-tabs">
            <button
              className={`seg-btn ${subTab === 'performance' ? 'active' : ''}`}
              onClick={() => setSubTab('performance')}
            >
              性能与 DPI
            </button>
            <button
              className={`seg-btn ${subTab === 'buttons' ? 'active' : ''}`}
              onClick={() => setSubTab('buttons')}
            >
              6 键可视化改键
            </button>
            <button
              className={`seg-btn ${subTab === 'power' ? 'active' : ''}`}
              onClick={() => setSubTab('power')}
            >
              电源与备份
            </button>
          </div>
          <button className="btn ghost" disabled={busy} onClick={onRefresh}>
            ↻ 刷新
          </button>
        </div>
      </div>

      {subTab === 'performance' && (
        <div className="panel-stack fade-in">
          {/* DPI Multi-Stage Editor */}
          <section className="card">
            <div className="row">
              <div>
                <h3 style={{ margin: 0 }}>多档位 DPI 与精确调节</h3>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  点击卡片标题栏可即刻切换当前激活档位；调整数值后在底部浮条点击「写入板载内存」生效。
                </p>
              </div>
              <div className="badge-row">
                <label className="badge" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={independentXY}
                    onChange={(e) => setIndependentXY(e.target.checked)}
                    style={{ marginRight: 6 }}
                  />
                  X / Y 独立轴
                </label>
                <select
                  className="btn"
                  value={stageCount}
                  disabled={readOnly || busy}
                  onChange={(e) => setDraftStageCount(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      启用 {n} 档
                    </option>
                  ))}
                </select>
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
                        档位 {stage.index + 1} {isAct ? '· 激活' : ''}
                      </button>

                      <div className="num-input-group">
                        <input
                          type="number"
                          className="num-input"
                          min={50}
                          max={26000}
                          step={50}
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
                              min={50}
                              max={26000}
                              step={50}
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
                      min={50}
                      max={26000}
                      step={50}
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
                        min={50}
                        max={26000}
                        step={50}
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
              <h3 style={{ marginTop: 0 }}>回报率与传感器精度（即点即生效）</h3>
              <div style={{ marginBottom: 16 }}>
                <div className="muted" style={{ marginBottom: 8 }}>
                  2.4G 无线回报率（有线当前：{config.wiredPollingRateHz} Hz）
                </div>
                <div className="pill-group">
                  {POLLING_RATE_LIST_8K.map((hz) => (
                    <button
                      key={hz}
                      className={`pill ${config.wirelessPollingRateHz === hz ? 'active' : ''}`}
                      disabled={readOnly || busy}
                      onClick={() => onSetPollingRate(config.wiredPollingRateHz, hz)}
                    >
                      {hz} Hz
                    </button>
                  ))}
                </div>
              </div>

              <div className="row">
                <span className="muted">静默高度（LOD）</span>
                <div className="pill-group">
                  {[1, 2].map((mm) => (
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
                        })
                      }
                    >
                      {mm} mm
                    </button>
                  ))}
                </div>
              </div>

              <div className="row">
                <span className="muted">按键防抖（Debounce · 松手生效）</span>
                <strong>{draftDebounce ?? config.debounceMs} ms</strong>
              </div>
              <input
                type="range"
                min={0}
                max={20}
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
            </section>

            <section className="card">
              <h3 style={{ marginTop: 0 }}>传感器算法与休眠策略</h3>
              <div className="toggle-list">
                <label className="toggle-row">
                  <div>
                    <strong>Motion Sync（移动同步）</strong>
                    <div className="muted" style={{ fontSize: 12 }}>对齐传感器采样与 USB 轮询周期，轨迹更顺滑</div>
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
                      })
                    }
                  />
                </label>

                <label className="toggle-row">
                  <div>
                    <strong>直线修正（Angle Snapping）</strong>
                    <div className="muted" style={{ fontSize: 12 }}>抑制水平/垂直微小抖动，适合制图与拉枪</div>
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
                      })
                    }
                  />
                </label>

                <label className="toggle-row">
                  <div>
                    <strong>波纹控制（Ripple Control）</strong>
                    <div className="muted" style={{ fontSize: 12 }}>高 DPI 档位下平滑传感器高频微抖</div>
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
                      })
                    }
                  />
                </label>
              </div>

              <div style={{ marginTop: 14 }}>
                <div className="muted" style={{ marginBottom: 8 }}>无线休眠时间</div>
                <div className="pill-group">
                  {SLEEP_PRESETS_MIN.map((m) => (
                    <button
                      key={m}
                      className={`pill ${config.sleepMinutes === m ? 'active' : ''}`}
                      disabled={readOnly || busy}
                      onClick={() => onSetSleepMinutes(m)}
                    >
                      {m === 0 ? '永不' : `${m} 分`}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {subTab === 'buttons' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <div className="row">
              <h3 style={{ margin: 0 }}>交互式 6 键视图</h3>
              <button className="btn ghost" disabled={readOnly || busy} onClick={onResetButtons}>
                恢复出厂 6 键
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
              编辑按键：{config.buttons[selectedButton]?.name ?? `按键 ${selectedButton + 1}`}
            </h3>
            <p className="muted" style={{ marginBottom: 14 }}>
              当前绑定：<strong>{config.buttons[selectedButton]?.label}</strong>
              {selectedButton === 0 && '（防锁死保护：至少需保留一颗鼠标左键）'}
            </p>

            <div className="preset-grid">
              {MOUSE_BUTTON_PRESETS.map((preset) => {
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
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {subTab === 'power' && (
        <div className="grid-2 fade-in">
          <section className="card">
            <h3 style={{ marginTop: 0 }}>macOS 原生电量与启动设置</h3>
            {runtimeKind === 'tauri' ? (
              <>
                <label className="toggle-row" style={{ marginBottom: 12 }}>
                  <div>
                    <strong>登录 macOS 时静默启动到菜单栏</strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Rust 后台每 60s 低频查询电量，休眠不唤醒，20% / 10% 各提醒一次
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
              <p className="muted">当前为网页版 WebHID 模式；安装 macOS 原生客户端可开启菜单栏电量常驻与开机自启。</p>
            )}

            {btBatteries.length > 0 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <div className="muted" style={{ marginBottom: 6 }}>macOS 蓝牙标准电量（只读）：</div>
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
            <h3 style={{ marginTop: 0 }}>鼠标板载配置 JSON 备份与恢复</h3>
            <p className="muted">
              导出当前 6 档 DPI、回报率、传感器开关与休眠配置快照，导入时自动校验参数合法性。
            </p>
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
        visible={hasDpiDraft}
        summary="多档位 DPI 数值已修改，尚未写入鼠标板载内存"
        busy={busy}
        readOnly={readOnly}
        onApply={commitDpi}
        onDiscard={discardDpi}
      />
    </div>
  );
}
