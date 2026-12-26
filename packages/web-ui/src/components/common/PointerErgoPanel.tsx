import { useState } from 'react';
import type { PointerErgoConfigDto, PointerErgoStatusDto } from '../../transports/tauri.js';

export interface PointerErgoPanelProps {
  runtimeKind: 'tauri' | 'webhid';
  status: PointerErgoStatusDto | null;
  busy: boolean;
  onUpdateConfig: (next: PointerErgoConfigDto) => void;
  onRefreshStatus: () => void;
  onRequestAccessibility: () => void;
  onRestoreDefault: () => void;
}

const DEFAULT_CFG: PointerErgoConfigDto = {
  disable_pointer_accel: false,
  pointer_speed: null,
  reverse_mouse_wheel: false,
  reverse_horizontal_wheel: false,
  wheel_lines_multiplier: 1,
};

export function PointerErgoPanel({
  runtimeKind,
  status,
  busy,
  onUpdateConfig,
  onRefreshStatus,
  onRequestAccessibility,
  onRestoreDefault,
}: PointerErgoPanelProps) {
  const cfg = status?.config ?? DEFAULT_CFG;
  const [draftSpeed, setDraftSpeed] = useState<number | null>(null);

  const displayedSpeed =
    draftSpeed ?? cfg.pointer_speed ?? status?.original_accel_value ?? 0.6875;

  return (
    <div className="panel-stack fade-in">
      <div className="panel-header-bar">
        <div>
          <h2 className="panel-title">
            macOS 原生鼠标手感接管
            <span className="pill-tag">任意外接鼠标通用</span>
          </h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            无需连接特定驱动芯片，对所有 USB / 2.4G / 蓝牙外接鼠标生效，且绝不干扰 MacBook 触控板原生体验。
          </p>
        </div>
        {runtimeKind === 'tauri' && (
          <div className="badge-row">
            <button className="btn" disabled={busy} onClick={onRefreshStatus}>
              ↻ 刷新系统状态
            </button>
            <button className="btn" disabled={busy} onClick={onRestoreDefault}>
              恢复系统默认
            </button>
          </div>
        )}
      </div>

      {runtimeKind !== 'tauri' && (
        <div className="notice">
          💡 macOS 指针加速度禁用与独立物理滚轮反转属于 <strong>macOS 原生桌面客户端专属能力</strong>（调用 IOKit 与 Quartz CGEventTap）。请下载已通过 Apple Developer ID 签名公证的桌面端即可使用。
        </div>
      )}

      {status?.app_override_active !== null && status?.app_override_active !== undefined && (
        <div className="notice">
          🎯 当前前台 App 自动场景正在接管指针加速度策略：
          <strong>
            {status.app_override_active ? '已强制禁用加速度（1:1 线性）' : '已临时恢复系统加速曲线'}
          </strong>
          （切换回其他应用后自动还原全局设置）。
        </div>
      )}

      <div className="grid-2">
        {/* Card 1: Zero-permission Pointer Acceleration */}
        <section className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>禁用 macOS 指针加速度</h3>
            <span className="badge ok">零权限 · 即时生效</span>
          </div>
          <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
            直接调用 macOS <code>IOKit</code> 修改外接鼠标线性曲线（并同步 <code>com.apple.mouse.linear</code>），彻底消除 macOS 默认的鼠标“漂浮加速感”，<strong>触控板完全不受影响</strong>。
          </p>

          <label className="toggle-row" style={{ marginBottom: 14 }}>
            <div>
              <strong>全局禁用外接鼠标指针加速度（1:1 线性手感）</strong>
              <div className="muted" style={{ fontSize: 11 }}>
                当前系统读数：
                <code>
                  {status?.current_accel_value !== null && status?.current_accel_value !== undefined
                    ? status.current_accel_value < 0
                      ? '-1.0 (线性无加速)'
                      : status.current_accel_value.toFixed(4)
                    : '—'}
                </code>
                {status?.original_accel_value !== null && status?.original_accel_value !== undefined
                  ? ` · 原始快照 ${status.original_accel_value.toFixed(4)}`
                  : ''}
              </div>
            </div>
            <input
              type="checkbox"
              disabled={runtimeKind !== 'tauri' || busy}
              checked={cfg.disable_pointer_accel}
              onChange={(e) =>
                onUpdateConfig({ ...cfg, disable_pointer_accel: e.target.checked })
              }
            />
          </label>

          <div className="row">
            <span className="muted">
              {cfg.disable_pointer_accel
                ? '恢复加速时的默认跟踪速度'
                : '系统外接鼠标跟踪速度（松手生效）'}
            </span>
            <strong>{displayedSpeed.toFixed(2)}</strong>
          </div>
          <input
            type="range"
            min={0.125}
            max={3.0}
            step={0.05}
            disabled={runtimeKind !== 'tauri' || busy || cfg.disable_pointer_accel}
            value={displayedSpeed}
            onChange={(e) => setDraftSpeed(Number(e.target.value))}
            onPointerUp={() => {
              if (draftSpeed !== null) {
                onUpdateConfig({ ...cfg, pointer_speed: draftSpeed });
                setDraftSpeed(null);
              }
            }}
            style={{ width: '100%' }}
          />
          <p className="muted" style={{ fontSize: 11, marginBottom: 0 }}>
            提示：也可以在「自动场景」中单独为游戏 / CrossOver / Steam 开启“进入应用自动禁用指针加速度”，日常办公仍保留原曲线。
          </p>
        </section>

        {/* Card 2: Independent Mouse Wheel Reversal (On-Demand Accessibility) */}
        <section className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>独立鼠标滚轮反转（保触控板自然滚动）</h3>
            <span className={`badge ${status?.accessibility_granted ? 'ok' : 'warn'}`}>
              {status?.accessibility_granted ? '辅助功能已授权' : '需按需授权辅助功能'}
            </span>
          </div>
          <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
            在独立监听线程通过 <code>kCGScrollWheelEventIsContinuous == 0</code> 精准识别物理鼠标滚轮并反转方向，同时让 <strong>MacBook 触控板保持自然滚动</strong>。
          </p>

          {runtimeKind === 'tauri' && !status?.accessibility_granted && (
            <div className="danger-box" style={{ marginBottom: 12 }}>
              <strong>尚未授权 macOS「辅助功能」：</strong>
              PulseHID 启动时绝不弹窗打扰；仅当你打算启用「独立滚轮反转」时，才需前往系统设置勾选 PulseHID。
              <div className="badge-row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn primary"
                  onClick={onRequestAccessibility}
                >
                  打开系统设置 → 辅助功能
                </button>
                <button type="button" className="btn" onClick={onRefreshStatus}>
                  ↻ 我已勾选，重新检测
                </button>
              </div>
            </div>
          )}

          <div className="toggle-list" style={{ marginBottom: 12 }}>
            <label className="toggle-row">
              <div>
                <strong>独立反转物理鼠标垂直滚轮</strong>
                <div className="muted" style={{ fontSize: 11 }}>
                  外接鼠标采用 Windows 方向，触控板维持系统「自然滚动」
                  {status?.scroll_tap_running ? ' · 监听线程运行中' : ''}
                </div>
              </div>
              <input
                type="checkbox"
                disabled={runtimeKind !== 'tauri' || busy}
                checked={cfg.reverse_mouse_wheel}
                onChange={(e) =>
                  onUpdateConfig({ ...cfg, reverse_mouse_wheel: e.target.checked })
                }
              />
            </label>

            <label className="toggle-row">
              <div>
                <strong>同时反转鼠标水平滚轮 / 侧滚轮</strong>
                <div className="muted" style={{ fontSize: 11 }}>仅对离散水平滚轮生效，不影响触控板双指横滑</div>
              </div>
              <input
                type="checkbox"
                disabled={runtimeKind !== 'tauri' || busy}
                checked={cfg.reverse_horizontal_wheel}
                onChange={(e) =>
                  onUpdateConfig({ ...cfg, reverse_horizontal_wheel: e.target.checked })
                }
              />
            </label>
          </div>

          <div className="row" style={{ marginBottom: 6 }}>
            <span className="muted">滚轮单格滚动倍率</span>
            <strong>{cfg.wheel_lines_multiplier}×</strong>
          </div>
          <div className="pill-group">
            {[1, 2, 3, 4, 5].map((mult) => (
              <button
                key={mult}
                type="button"
                className={`pill ${cfg.wheel_lines_multiplier === mult ? 'active' : ''}`}
                disabled={runtimeKind !== 'tauri' || busy}
                onClick={() => onUpdateConfig({ ...cfg, wheel_lines_multiplier: mult })}
              >
                {mult}×
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
