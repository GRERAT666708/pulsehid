import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  HallEffectConfigState,
  HallEffectKeyConfig,
  OnboardMacroMode,
  OnboardMacroSlot,
  OnboardMacroStep,
} from '@pulsehid/hid-core';
import { encodeMacroRegion, HID_USAGE_LABELS } from '@pulsehid/protocols';
import { useI18n } from '../../i18n/index.js';

export interface MacroEditorPanelProps {
  state: HallEffectConfigState;
  primarySelected: HallEffectKeyConfig | null;
  supportsMouseMacro: boolean;
  readOnly: boolean;
  busy: boolean;
  onSaveMacros: (macros: OnboardMacroSlot[]) => void;
  onBindMacroToKey: (matrixIndex: number, macroIndex: number, mode: OnboardMacroMode) => void;
}

const DOM_CODE_TO_HID_USAGE: Record<string, number> = {
  KeyA: 0x04, KeyB: 0x05, KeyC: 0x06, KeyD: 0x07, KeyE: 0x08, KeyF: 0x09,
  KeyG: 0x0a, KeyH: 0x0b, KeyI: 0x0c, KeyJ: 0x0d, KeyK: 0x0e, KeyL: 0x0f,
  KeyM: 0x10, KeyN: 0x11, KeyO: 0x12, KeyP: 0x13, KeyQ: 0x14, KeyR: 0x15,
  KeyS: 0x16, KeyT: 0x17, KeyU: 0x18, KeyV: 0x19, KeyW: 0x1a, KeyX: 0x1b,
  KeyY: 0x1c, KeyZ: 0x1d,
  Digit1: 0x1e, Digit2: 0x1f, Digit3: 0x20, Digit4: 0x21, Digit5: 0x22,
  Digit6: 0x23, Digit7: 0x24, Digit8: 0x25, Digit9: 0x26, Digit0: 0x27,
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c,
  Minus: 0x2d, Equal: 0x2e, BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31,
  Semicolon: 0x33, Quote: 0x34, Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38,
  CapsLock: 0x39,
  F1: 0x3a, F2: 0x3b, F3: 0x3c, F4: 0x3d, F5: 0x3e, F6: 0x3f,
  F7: 0x40, F8: 0x41, F9: 0x42, F10: 0x43, F11: 0x44, F12: 0x45,
  ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52,
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7,
};

export function MacroEditorPanel({
  state,
  primarySelected,
  supportsMouseMacro,
  readOnly,
  busy,
  onSaveMacros,
  onBindMacroToKey,
}: MacroEditorPanelProps) {
  const { pick } = useI18n();
  const [draftMacros, setDraftMacros] = useState<OnboardMacroSlot[]>(() => state.macros);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [recording, setRecording] = useState(false);
  const [useFixedDelay, setUseFixedDelay] = useState(false);
  const [fixedDelayMs, setFixedDelayMs] = useState(20);
  const [dirty, setDirty] = useState(false);
  const lastKeyTimeRef = useRef<number>(0);

  const mouseBtnLabels: Record<number, string> = {
    1: pick('鼠标左键', 'Mouse Left'),
    2: pick('鼠标右键', 'Mouse Right'),
    4: pick('鼠标中键', 'Mouse Middle'),
    8: pick('鼠标后退', 'Mouse Back'),
    16: pick('鼠标前进', 'Mouse Forward'),
  };

  const macroModeLabels: Record<OnboardMacroMode, string> = {
    1: pick('播放一次 (Once)', 'Play Once'),
    0: pick('按住持续循环 (While Held)', 'Repeat While Held'),
    255: pick('按一次循环、再按停止 (Toggle)', 'Toggle Repeat'),
  };

  useEffect(() => {
    setDraftMacros(state.macros);
    setDirty(false);
  }, [state.macros]);

  const currentSlot = draftMacros[selectedIndex] ?? {
    index: selectedIndex,
    mode: 1 as OnboardMacroMode,
    steps: [],
  };

  const memoryStats = useMemo(() => {
    try {
      const encoded = encodeMacroRegion(draftMacros, state.macroMemoryBytes);
      return { used: encoded.length, overflow: false };
    } catch {
      return { used: state.macroMemoryBytes + 1, overflow: true };
    }
  }, [draftMacros, state.macroMemoryBytes]);

  useEffect(() => {
    if (!recording) return;
    lastKeyTimeRef.current = performance.now();

    const pushRecorded = (ev: KeyboardEvent, down: boolean) => {
      if (ev.repeat) return;
      const usage = DOM_CODE_TO_HID_USAGE[ev.code];
      if (!usage) return;
      ev.preventDefault();
      const now = performance.now();
      const elapsed = useFixedDelay
        ? fixedDelayMs
        : Math.max(5, Math.min(5000, Math.round(now - lastKeyTimeRef.current)));
      lastKeyTimeRef.current = now;

      setDraftMacros((prev) =>
        prev.map((slot) => {
          if (slot.index !== selectedIndex) return slot;
          const nextSteps = [...slot.steps];
          if (nextSteps.length > 0) {
            nextSteps[nextSteps.length - 1] = {
              ...nextSteps[nextSteps.length - 1],
              delayMs: elapsed,
            };
          }
          nextSteps.push({ kind: 'key', code: usage, down, delayMs: useFixedDelay ? fixedDelayMs : 15 });
          return { ...slot, steps: nextSteps };
        }),
      );
      setDirty(true);
    };

    const onDown = (e: KeyboardEvent) => pushRecorded(e, true);
    const onUp = (e: KeyboardEvent) => pushRecorded(e, false);
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
    };
  }, [fixedDelayMs, recording, selectedIndex, useFixedDelay]);

  const updateCurrentSlot = (updater: (slot: OnboardMacroSlot) => OnboardMacroSlot) => {
    setDraftMacros((prev) =>
      prev.map((s) => (s.index === selectedIndex ? updater(s) : s)),
    );
    setDirty(true);
  };

  const addKeyTapPair = (usage: number) => {
    updateCurrentSlot((slot) => ({
      ...slot,
      steps: [
        ...slot.steps,
        { kind: 'key', code: usage, down: true, delayMs: 20 },
        { kind: 'key', code: usage, down: false, delayMs: 20 },
      ],
    }));
  };

  const addMouseClickPair = () => {
    updateCurrentSlot((slot) => ({
      ...slot,
      steps: [
        ...slot.steps,
        { kind: 'mouse', code: 1, down: true, delayMs: 20 },
        { kind: 'mouse', code: 1, down: false, delayMs: 20 },
      ],
    }));
  };

  const usagePct = Math.min(100, Math.round((memoryStats.used / state.macroMemoryBytes) * 100));

  return (
    <div className="panel-stack fade-in">
      <div className="notice" style={{ fontSize: 12 }}>
        {pick(
          <>
            🎬 <strong>16 槽位全 Profile 共享板载宏（<code>0x0C / 0x0D</code>）</strong>：写入后由键盘主控直接执行。共享存储已用{' '}
            <strong>
              {memoryStats.used} / {state.macroMemoryBytes} B ({usagePct}%)
            </strong>
          </>,
          <>
            🎬 <strong>16-Slot Onboard Hardware Macros (<code>0x0C / 0x0D</code>)</strong>: Shared across all profiles and executed directly by the MCU. Storage used:{' '}
            <strong>
              {memoryStats.used} / {state.macroMemoryBytes} B ({usagePct}%)
            </strong>
          </>,
        )}
        {memoryStats.overflow && (
          <span style={{ color: 'var(--red)', marginLeft: 8 }}>
            {pick('超出板载宏上限，请删除部分步骤！', 'Exceeds onboard macro capacity—remove steps first!')}
          </span>
        )}
      </div>

      <div className="macro-layout">
        {/* Left: 16 slots list */}
        <section className="card">
          <h3 style={{ marginTop: 0, marginBottom: 10 }}>
            {pick('宏槽位 (1–16)', 'Macro Slots (1–16)')}
          </h3>
          <div className="macro-slot-list">
            {draftMacros.map((slot) => (
              <button
                key={slot.index}
                type="button"
                className={`macro-slot-btn ${slot.index === selectedIndex ? 'active' : ''}`}
                onClick={() => {
                  setRecording(false);
                  setSelectedIndex(slot.index);
                }}
              >
                <span>{pick(`宏 #${slot.index + 1}`, `Macro #${slot.index + 1}`)}</span>
                <span className="muted" style={{ fontSize: 11 }}>
                  {slot.steps.length > 0
                    ? pick(`${slot.steps.length} 步`, `${slot.steps.length} steps`)
                    : pick('空', 'Empty')}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Right: Active macro step editor */}
        <section className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>
              {pick(`编辑宏 #${selectedIndex + 1}`, `Edit Macro #${selectedIndex + 1}`)}
            </h3>
            <div className="badge-row">
              <button
                type="button"
                className={`btn ${recording ? 'danger' : 'primary'}`}
                onClick={() => setRecording((r) => !r)}
              >
                {recording
                  ? pick('⏹ 停止录制', '⏹ Stop Recording')
                  : pick('● 开始实时按键录制', '● Record Keystrokes')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={currentSlot.steps.length === 0}
                onClick={() => updateCurrentSlot((s) => ({ ...s, steps: [] }))}
              >
                {pick('清空步骤', 'Clear Steps')}
              </button>
            </div>
          </div>

          <div className="row" style={{ marginBottom: 10, gap: 10 }}>
            <select
              className="btn"
              style={{ flex: 1 }}
              value={currentSlot.mode}
              onChange={(e) =>
                updateCurrentSlot((s) => ({
                  ...s,
                  mode: Number(e.target.value) as OnboardMacroMode,
                }))
              }
            >
              {([1, 0, 255] as const).map((m) => (
                <option key={m} value={m}>
                  {macroModeLabels[m]}
                </option>
              ))}
            </select>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={useFixedDelay}
                onChange={(e) => setUseFixedDelay(e.target.checked)}
              />
              {pick('固定延时', 'Fixed Delay')}
              <input
                type="number"
                className="mini-input"
                style={{ width: 62 }}
                min={5}
                max={2000}
                value={fixedDelayMs}
                disabled={!useFixedDelay}
                onChange={(e) => setFixedDelayMs(Math.max(5, Number(e.target.value) || 20))}
              />
              ms
            </label>
          </div>

          <div className="quick-chips" style={{ marginBottom: 10 }}>
            <button type="button" className="mini-chip" onClick={() => addKeyTapPair(0x04)}>
              {pick('+ 插入按键 A', '+ Insert A')}
            </button>
            <button type="button" className="mini-chip" onClick={() => addKeyTapPair(0x2c)}>
              {pick('+ 插入 Space', '+ Insert Space')}
            </button>
            <button type="button" className="mini-chip" onClick={() => addKeyTapPair(0x28)}>
              {pick('+ 插入 Enter', '+ Insert Enter')}
            </button>
            {supportsMouseMacro && (
              <button type="button" className="mini-chip" onClick={addMouseClickPair}>
                {pick('+ 插入鼠标左键', '+ Insert Left Click')}
              </button>
            )}
          </div>

          {recording && (
            <div className="notice" style={{ marginBottom: 10, fontSize: 12 }}>
              {pick(
                '🔴 正在录制按键… 请直接敲击键盘，完成后点击「停止录制」。',
                '🔴 Recording keystrokes… Type on your keyboard and click "Stop Recording" when finished.',
              )}
            </div>
          )}

          {currentSlot.steps.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              {pick(
                '此槽位暂无步骤。点击上方「开始实时按键录制」或手动插入步骤。',
                'No steps in this slot yet. Click "Record Keystrokes" above or insert steps manually.',
              )}
            </p>
          ) : (
            <div className="macro-steps-list">
              {currentSlot.steps.map((step: OnboardMacroStep, idx: number) => (
                <div className="macro-step-row" key={idx}>
                  <span className="muted" style={{ width: 24, fontSize: 11 }}>
                    #{idx + 1}
                  </span>
                  <span className={`badge ${step.down ? 'ok' : ''}`} style={{ minWidth: 52, justifyContent: 'center' }}>
                    {step.down ? pick('↓ 按下', '↓ Down') : pick('↑ 松开', '↑ Up')}
                  </span>
                  <strong style={{ flex: 1, fontSize: 12 }}>
                    {step.kind === 'mouse'
                      ? mouseBtnLabels[step.code] ?? `Mouse(${step.code})`
                      : HID_USAGE_LABELS.get(step.code) ?? `0x${step.code.toString(16).toUpperCase()}`}
                  </strong>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                    <span className="muted">{pick('延时', 'Delay')}</span>
                    <input
                      type="number"
                      className="mini-input"
                      style={{ width: 64 }}
                      min={0}
                      max={65535}
                      value={step.delayMs}
                      onChange={(e) => {
                        const ms = Math.max(0, Math.min(65535, Number(e.target.value) || 0));
                        updateCurrentSlot((s) => ({
                          ...s,
                          steps: s.steps.map((st, i) => (i === idx ? { ...st, delayMs: ms } : st)),
                        }));
                      }}
                    />
                    <span className="muted">ms</span>
                  </label>
                  <button
                    type="button"
                    className="text-btn danger-text"
                    onClick={() =>
                      updateCurrentSlot((s) => ({
                        ...s,
                        steps: s.steps.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="badge-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn primary"
              disabled={readOnly || busy || memoryStats.overflow || !dirty}
              onClick={() => onSaveMacros(draftMacros)}
            >
              {pick(`写入键盘板载宏区 (${memoryStats.used}B)`, `Write Onboard Macros (${memoryStats.used}B)`)}
            </button>
            {primarySelected && (
              <button
                type="button"
                className="btn"
                disabled={readOnly || busy || currentSlot.steps.length === 0}
                onClick={() =>
                  onBindMacroToKey(primarySelected.matrixIndex, selectedIndex, currentSlot.mode)
                }
              >
                {pick(
                  `绑定宏 #${selectedIndex + 1} 到 [${primarySelected.label}]`,
                  `Bind Macro #${selectedIndex + 1} to [${primarySelected.label}]`,
                )}
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
