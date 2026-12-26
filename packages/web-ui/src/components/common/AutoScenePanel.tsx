import { useEffect, useState } from 'react';
import type { JointSceneConfig } from '@pulsehid/hid-core';
import {
  listMacRunningApps,
  type AppSceneRuleDto,
  type RunningAppInfoDto,
} from '../../transports/tauri.js';

export interface AutoSceneUiState {
  enabled: boolean;
  defaultSceneId: string | null;
  defaultDisablePointerAccel?: boolean | null;
  rules: Array<{
    id: string;
    bundleId: string;
    appName: string;
    sceneId: string;
    disablePointerAccel?: boolean | null;
    enabled: boolean;
  }>;
}

export interface AutoScenePanelProps {
  runtimeKind: 'tauri' | 'webhid';
  scenes: JointSceneConfig[];
  state: AutoSceneUiState;
  frontmostApp: RunningAppInfoDto | null;
  readOnly: boolean;
  onChange: (next: AutoSceneUiState) => void;
}

const QUICK_APP_PRESETS: ReadonlyArray<{ appName: string; bundleId: string }> = [
  { appName: 'CrossOver', bundleId: 'com.codeweavers.CrossOver' },
  { appName: 'Whisky', bundleId: 'com.isaacmarovitz.Whisky' },
  { appName: 'Steam', bundleId: 'com.valvesoftware.steam' },
  { appName: 'GeForce NOW', bundleId: 'com.nvidia.gfnpc.mall' },
  { appName: 'Xcode', bundleId: 'com.apple.dt.Xcode' },
  { appName: 'VS Code', bundleId: 'com.microsoft.VSCode' },
  { appName: 'Figma', bundleId: 'com.figma.Desktop' },
];

export function AutoScenePanel({
  runtimeKind,
  scenes,
  state,
  frontmostApp,
  readOnly,
  onChange,
}: AutoScenePanelProps) {
  const [runningApps, setRunningApps] = useState<RunningAppInfoDto[]>([]);
  const [selectedRunning, setSelectedRunning] = useState<string>('');
  const [customName, setCustomName] = useState('');
  const [customBundleId, setCustomBundleId] = useState('');
  const [targetSceneId, setTargetSceneId] = useState<string>(scenes[1]?.id ?? scenes[0]?.id ?? 'fps');

  const refreshRunningApps = async () => {
    if (runtimeKind !== 'tauri') return;
    try {
      const list = await listMacRunningApps();
      setRunningApps(list.filter((a) => !a.bundle_id.includes('pulsehid')));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshRunningApps();
  }, [runtimeKind]);

  const addRule = (appName: string, bundleId: string, sceneId: string) => {
    const cleanId = bundleId.trim();
    if (!cleanId) return;
    if (state.rules.some((r) => r.bundleId.toLowerCase() === cleanId.toLowerCase())) {
      return;
    }
    const isGamePreset = /crossover|whisky|steam|gfnpc/i.test(cleanId);
    onChange({
      ...state,
      rules: [
        ...state.rules,
        {
          id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          bundleId: cleanId,
          appName: appName.trim() || cleanId,
          sceneId,
          disablePointerAccel: isGamePreset ? true : null,
          enabled: true,
        },
      ],
    });
  };

  const handleAddFromPicker = () => {
    if (selectedRunning) {
      const found = runningApps.find((a) => a.bundle_id === selectedRunning);
      if (found) {
        addRule(found.name, found.bundle_id, targetSceneId);
        setSelectedRunning('');
        return;
      }
    }
    if (customBundleId.trim()) {
      addRule(customName || customBundleId, customBundleId, targetSceneId);
      setCustomName('');
      setCustomBundleId('');
    }
  };

  return (
    <div className="panel-stack fade-in">
      <div className="panel-header-bar">
        <div>
          <h2 className="panel-title">
            macOS 前台 App 自动场景联动
            <span className="pill-tag">NSWorkspace · 零权限</span>
          </h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            无需辅助功能权限，切到指定 Mac 应用时带 300ms 防抖静默切换键鼠场景；切回其他应用自动恢复默认场景。
          </p>
        </div>
        {frontmostApp && (
          <div className="badge" title={frontmostApp.bundle_id}>
            当前前台：<strong>{frontmostApp.name}</strong>
          </div>
        )}
      </div>

      {runtimeKind !== 'tauri' && (
        <div className="notice">
          💡 前台应用监听为 <strong>macOS 原生桌面客户端专属能力</strong>（基于 AppKit <code>NSWorkspace</code>，无需任何辅助功能授权）。你可以先在此预览规则，下载已签名公证的 macOS 客户端后即可后台常驻生效。
        </div>
      )}

      {readOnly && (
        <div className="notice">
          🔒 当前处于<strong>安全只读保护模式</strong>：自动场景引擎将严格跳过只读锁定的外设，绝不静默写入未解锁设备。
        </div>
      )}

      <div className="grid-2">
        <section className="card">
          <h3 style={{ marginTop: 0 }}>联动总开关与默认回退场景</h3>

          <label className="toggle-row" style={{ marginBottom: 14 }}>
            <div>
              <strong>启用前台 App 自动场景切换</strong>
              <div className="muted" style={{ fontSize: 12 }}>
                主窗口隐藏至菜单栏时同样在 Rust 后台持续生效（300ms 防抖防 ⌘Tab 误触）
              </div>
            </div>
            <input
              type="checkbox"
              checked={state.enabled}
              onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
            />
          </label>

          <div>
            <div className="muted" style={{ marginBottom: 8 }}>
              离开已绑定 App 时自动恢复的默认场景
            </div>
            <select
              className="btn"
              style={{ width: '100%' }}
              value={state.defaultSceneId ?? ''}
              onChange={(e) =>
                onChange({ ...state, defaultSceneId: e.target.value || null })
              }
            >
              <option value="">不自动回退（保持上一个场景）</option>
              {scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.icon} {sc.name}（鼠档 {sc.mouseDpiStage + 1} · 键 P{sc.keyboardProfileIndex + 1}）
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>绑定应用规则</h3>
            {runtimeKind === 'tauri' && (
              <button className="text-btn" onClick={refreshRunningApps}>
                ↻ 刷新运行中 App
              </button>
            )}
          </div>

          {runtimeKind === 'tauri' && (
            <div style={{ marginBottom: 10 }}>
              <select
                className="btn"
                style={{ width: '100%' }}
                value={selectedRunning}
                onChange={(e) => setSelectedRunning(e.target.value)}
              >
                <option value="">从当前正在运行的 Mac 应用中选择...</option>
                {runningApps.map((app) => (
                  <option key={app.bundle_id} value={app.bundle_id}>
                    {app.name} ({app.bundle_id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="auto-rule-inputs">
            <input
              className="mini-input"
              placeholder="应用名（如 CrossOver）"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
            <input
              className="mini-input"
              placeholder="Bundle ID（如 com.codeweavers.CrossOver）"
              value={customBundleId}
              onChange={(e) => setCustomBundleId(e.target.value)}
            />
          </div>

          <div className="row" style={{ marginTop: 10, gap: 8 }}>
            <select
              className="btn"
              style={{ flex: 1 }}
              value={targetSceneId}
              onChange={(e) => setTargetSceneId(e.target.value)}
            >
              {scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  触发：{sc.icon} {sc.name}
                </option>
              ))}
            </select>
            <button
              className="btn primary"
              disabled={!selectedRunning && !customBundleId.trim()}
              onClick={handleAddFromPicker}
            >
              + 添加规则
            </button>
          </div>

          <div className="quick-chips" style={{ marginTop: 10 }}>
            {QUICK_APP_PRESETS.map((p) => (
              <button
                key={p.bundleId}
                type="button"
                className="mini-chip"
                onClick={() => addRule(p.appName, p.bundleId, targetSceneId)}
              >
                + {p.appName}
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>已配置联动规则（{state.rules.length} 条）</h3>
        {state.rules.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>
            暂无规则。点击上方快捷预设（如 CrossOver / Steam / Xcode）或从当前运行中的 Mac 应用添加第一条规则。
          </p>
        ) : (
          <div className="toggle-list">
            {state.rules.map((rule) => (
              <div className="toggle-row" key={rule.id}>
                <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                  <strong>{rule.appName}</strong>
                  <div
                    className="muted"
                    style={{
                      fontSize: 12,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={rule.bundleId}
                  >
                    <code>{rule.bundleId}</code>
                  </div>
                </div>
                <div className="auto-rule-actions">
                  <select
                    className="mini-input"
                    value={rule.sceneId}
                    onChange={(e) =>
                      onChange({
                        ...state,
                        rules: state.rules.map((r) =>
                          r.id === rule.id ? { ...r, sceneId: e.target.value } : r,
                        ),
                      })
                    }
                  >
                    {scenes.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.icon} {sc.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="mini-input"
                    title="进入此应用时的 macOS 指针加速度策略"
                    value={
                      rule.disablePointerAccel === true
                        ? 'off'
                        : rule.disablePointerAccel === false
                          ? 'on'
                          : 'inherit'
                    }
                    onChange={(e) => {
                      const val =
                        e.target.value === 'off'
                          ? true
                          : e.target.value === 'on'
                            ? false
                            : null;
                      onChange({
                        ...state,
                        rules: state.rules.map((r) =>
                          r.id === rule.id ? { ...r, disablePointerAccel: val } : r,
                        ),
                      });
                    }}
                  >
                    <option value="inherit">加速度：跟随全局</option>
                    <option value="off">禁用加速 (线性)</option>
                    <option value="on">恢复系统加速</option>
                  </select>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) =>
                      onChange({
                        ...state,
                        rules: state.rules.map((r) =>
                          r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                        ),
                      })
                    }
                  />
                  <button
                    className="text-btn danger-text"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={() =>
                      onChange({
                        ...state,
                        rules: state.rules.filter((r) => r.id !== rule.id),
                      })
                    }
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function buildAutoSceneDto(
  state: AutoSceneUiState,
  scenes: JointSceneConfig[],
): {
  enabled: boolean;
  default_scene_id: string | null;
  default_mouse_dpi_stage: number | null;
  default_keyboard_profile_index: number | null;
  default_disable_pointer_accel: boolean | null;
  rules: AppSceneRuleDto[];
} {
  const sceneMap = new Map(scenes.map((s) => [s.id, s]));
  const defScene = state.defaultSceneId ? sceneMap.get(state.defaultSceneId) : undefined;
  const rules: AppSceneRuleDto[] = [];
  for (const r of state.rules) {
    const sc = sceneMap.get(r.sceneId);
    if (!sc) continue;
    rules.push({
      id: r.id,
      bundle_id: r.bundleId,
      app_name: r.appName,
      scene_id: sc.id,
      mouse_dpi_stage: sc.mouseDpiStage,
      keyboard_profile_index: sc.keyboardProfileIndex,
      disable_pointer_accel: r.disablePointerAccel ?? null,
      enabled: r.enabled,
    });
  }
  return {
    enabled: state.enabled,
    default_scene_id: defScene?.id ?? null,
    default_mouse_dpi_stage: defScene?.mouseDpiStage ?? null,
    default_keyboard_profile_index: defScene?.keyboardProfileIndex ?? null,
    default_disable_pointer_accel: state.defaultDisablePointerAccel ?? null,
    rules,
  };
}
