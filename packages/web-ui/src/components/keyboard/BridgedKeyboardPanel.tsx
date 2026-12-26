import { useState } from 'react';
import {
  formatHex,
  type HidDeviceHandle,
  type VerificationTier,
} from '@pulsehid/hid-core';
import type { BridgedKeyboardState } from '@pulsehid/protocols';
import { VerificationBadge } from '../common/VerificationBadge.js';

export interface BridgedKeyboardPanelProps {
  readOnly: boolean;
  busy: boolean;
  tier: VerificationTier;
  handle: HidDeviceHandle;
  state: BridgedKeyboardState;
  onRefresh: () => void;
  onSetActiveProfile: (slot: number) => void;
  onSetPollingRate: (hz: number) => void;
  onSetBrightness: (value: number) => void;
  onSetLightingEffect: (effectId: string) => void;
  onOpenDeviceReport: () => void;
}

export function BridgedKeyboardPanel({
  readOnly,
  busy,
  tier,
  handle,
  state,
  onRefresh,
  onSetActiveProfile,
  onSetPollingRate,
  onSetBrightness,
  onSetLightingEffect,
  onOpenDeviceReport,
}: BridgedKeyboardPanelProps) {
  const [draftBrightness, setDraftBrightness] = useState<number | null>(null);
  const hallEntries = Object.entries(state.hallEffectSummary);

  return (
    <div className="panel-stack fade-in">
      <div className="panel-header-bar">
        <div>
          <h2 className="panel-title">
            {state.name}
            <VerificationBadge tier={tier} />
            <span className="pill-tag">{state.brand}</span>
          </h2>
          <p className="muted" style={{ margin: '3px 0 0', fontSize: 12 }}>
            {formatHex(handle.info.vendorId)}:{formatHex(handle.info.productId)} ·{' '}
            {state.connectionDetail || state.connectionType}
            {state.firmwareVersion ? ` · 固件 ${state.firmwareVersion}` : ''}
            {state.battery ? ` · 电量 ${state.battery.percent}%` : ''}
          </p>
        </div>

        <div className="badge-row">
          <button className="btn ghost" onClick={onOpenDeviceReport}>
            上报实测反馈
          </button>
          <button className="btn ghost" disabled={busy} onClick={onRefresh}>
            ↻ 刷新
          </button>
        </div>
      </div>

      {readOnly && (
        <div className="notice">
          🔒 当前多品牌桥接键盘处于<strong>安全只读保护模式</strong>。你可以自由查看设备参数；如需写入更改，请在左下角点击解锁（解锁前会弹窗确认）。
        </div>
      )}

      {state.statusNote && <div className="notice">{state.statusNote}</div>}

      <div className="grid-2">
        <section className="card">
          <h3 style={{ marginTop: 0 }}>板载配置与回报率</h3>

          {state.profileCount && state.profileCount > 0 ? (
            <div style={{ marginBottom: 16 }}>
              <div className="muted" style={{ marginBottom: 8 }}>
                板载 Profile（共 {state.profileCount} 槽）
              </div>
              <div className="pill-group">
                {Array.from({ length: state.profileCount }, (_, slot) => (
                  <button
                    key={slot}
                    className={`pill ${state.activeProfile === slot ? 'active' : ''}`}
                    disabled={readOnly || busy || !state.capabilities.canSetActiveProfile}
                    onClick={() => onSetActiveProfile(slot)}
                  >
                    {state.profileNames[slot] || `Profile ${slot + 1}`}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="muted" style={{ fontSize: 13 }}>
              该键盘未暴露可读写的板载 Profile 列表。
            </p>
          )}

          {state.supportedPollingRates.length > 0 && (
            <div>
              <div className="muted" style={{ marginBottom: 8 }}>
                USB / 无线回报率
              </div>
              <div className="pill-group">
                {state.supportedPollingRates.map((hz) => (
                  <button
                    key={hz}
                    className={`pill ${state.pollingRateHz === hz ? 'active' : ''}`}
                    disabled={readOnly || busy || !state.capabilities.canSetPollingRate}
                    onClick={() => onSetPollingRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <h3 style={{ marginTop: 0 }}>背光亮度与灯效</h3>

          {state.brightness ? (
            <div style={{ marginBottom: 16 }}>
              <div className="row">
                <span className="muted">背光亮度</span>
                <strong>{draftBrightness ?? state.brightness.value}</strong>
              </div>
              <input
                type="range"
                min={state.brightness.min}
                max={state.brightness.max}
                step={1}
                disabled={readOnly || busy || !state.capabilities.canSetBrightness}
                value={draftBrightness ?? state.brightness.value}
                onChange={(e) => setDraftBrightness(Number(e.target.value))}
                onPointerUp={() => {
                  if (draftBrightness !== null && draftBrightness !== state.brightness?.value) {
                    onSetBrightness(draftBrightness);
                  }
                  setDraftBrightness(null);
                }}
                style={{ width: '100%' }}
              />
            </div>
          ) : (
            <p className="muted" style={{ fontSize: 13 }}>
              该协议暂未暴露亮度调节通道。
            </p>
          )}

          {state.lightingEffects.length > 0 && (
            <div>
              <div className="muted" style={{ marginBottom: 8 }}>
                内置灯光模式
              </div>
              <select
                className="btn"
                style={{ width: '100%' }}
                disabled={readOnly || busy || !state.capabilities.canSetLightingEffect}
                value={state.lightingEffect ?? ''}
                onChange={(e) => onSetLightingEffect(e.target.value)}
              >
                {state.lightingEffects.map((ef) => (
                  <option key={ef.id} value={ef.id}>
                    {ef.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>硬件身份与磁轴 / 协议诊断摘要</h3>
        <div className="telemetry-grid">
          <div className="telemetry-item">
            <span className="muted">协议引擎</span>
            <strong>@openmouse/keyboard-protocol</strong>
          </div>
          {state.layout && (
            <div className="telemetry-item">
              <span className="muted">配列</span>
              <strong>{state.layout}</strong>
            </div>
          )}
          {state.firmware.length > 0 && (
            <div className="telemetry-item">
              <span className="muted">固件与版本</span>
              <strong>{state.firmware.join(' · ')}</strong>
            </div>
          )}
          {hallEntries.map(([k, v]) => (
            <div className="telemetry-item" key={k}>
              <span className="muted">{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
