import { useMemo, useState } from 'react';
import type {
  DksActionSlot,
  HallEffectConfigState,
  HallEffectKeyConfig,
  KeyPairBindingKind,
  MchoseActionBytes,
  SocdPriority,
} from '@pulsehid/hid-core';
import {
  formatKeyEntryLabel,
  HID_USAGE_LABELS,
  usageToActionBytes,
} from '@pulsehid/protocols';
import { useI18n } from '../../i18n/index.js';

export interface AdvancedKeysPanelProps {
  state: HallEffectConfigState;
  primarySelected: HallEffectKeyConfig | null;
  readOnly: boolean;
  busy: boolean;
  onSavePair: (
    kind: KeyPairBindingKind,
    keyAMatrix: number,
    keyBMatrix: number,
    socdPriority: SocdPriority,
  ) => void;
  onSaveModTap: (
    matrixIndex: number,
    tapAction: MchoseActionBytes,
    holdAction: MchoseActionBytes,
    holdMs: number,
  ) => void;
  onSaveToggle: (matrixIndex: number, targetAction: MchoseActionBytes) => void;
  onSaveDks: (
    matrixIndex: number,
    pointsMm: [number, number, number, number],
    actions: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot],
  ) => void;
  onRemoveBinding: (matrixIndex: number, partnerMatrixIndex?: number) => void;
}

type AdvEditorKind = 'socd' | 'rs' | 'lt' | 'mt' | 'toggle' | 'dks';

const ACTION_USAGE_CHOICES: ReadonlyArray<{ zh: string; en: string; bytes: MchoseActionBytes }> = (() => {
  const out: Array<{ zh: string; en: string; bytes: MchoseActionBytes }> = [
    { zh: '无动作', en: 'None', bytes: [0x00, 0x00, 0x00] },
    { zh: 'ESC', en: 'ESC', bytes: usageToActionBytes(0x29) },
    { zh: '左 Ctrl', en: 'Left Ctrl', bytes: usageToActionBytes(0xe0) },
    { zh: '左 Shift', en: 'Left Shift', bytes: usageToActionBytes(0xe1) },
    { zh: '左 Opt (⌥)', en: 'Left Opt (⌥)', bytes: usageToActionBytes(0xe2) },
    { zh: '左 Cmd (⌘)', en: 'Left Cmd (⌘)', bytes: usageToActionBytes(0xe3) },
    { zh: 'Space', en: 'Space', bytes: usageToActionBytes(0x2c) },
    { zh: 'Tab', en: 'Tab', bytes: usageToActionBytes(0x2b) },
    { zh: 'Enter', en: 'Enter', bytes: usageToActionBytes(0x28) },
    { zh: 'Backspace', en: 'Backspace', bytes: usageToActionBytes(0x2a) },
  ];
  for (let u = 0x04; u <= 0x27; u++) {
    const lbl = HID_USAGE_LABELS.get(u);
    if (lbl) out.push({ zh: lbl, en: lbl, bytes: usageToActionBytes(u) });
  }
  for (let u = 0x3a; u <= 0x45; u++) {
    const lbl = HID_USAGE_LABELS.get(u);
    if (lbl) out.push({ zh: lbl, en: lbl, bytes: usageToActionBytes(u) });
  }
  for (const u of [0x4f, 0x50, 0x51, 0x52]) {
    const lbl = HID_USAGE_LABELS.get(u);
    if (lbl) out.push({ zh: lbl, en: lbl, bytes: usageToActionBytes(u) });
  }
  return out;
})();

function actionKey(bytes: MchoseActionBytes): string {
  return `${bytes[0]}:${bytes[1]}:${bytes[2]}`;
}

function parseActionKey(s: string): MchoseActionBytes {
  const parts = s.split(':').map((n) => Number(n) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

const EMPTY_DKS_ACTIONS: [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot] = [
  { action: [0x10, 0x00, 0x1a], zones: [2, 0, 0, 0] },
  { action: [0x10, 0x02, 0x00], zones: [0, 2, 0, 0] },
  { action: [0x00, 0x00, 0x00], zones: [0, 0, 0, 0] },
  { action: [0x00, 0x00, 0x00], zones: [0, 0, 0, 0] },
];

export function AdvancedKeysPanel({
  state,
  primarySelected,
  readOnly,
  busy,
  onSavePair,
  onSaveModTap,
  onSaveToggle,
  onSaveDks,
  onRemoveBinding,
}: AdvancedKeysPanelProps) {
  const { isEn, pick } = useI18n();
  const [editorKind, setEditorKind] = useState<AdvEditorKind>('socd');

  const socdPriorityLabels: Record<SocdPriority, string> = {
    0: pick('后输入优先（Last Input · 推荐）', 'Last Input Priority (Recommended)'),
    1: pick('按键 1 绝对优先', 'Key 1 Priority'),
    2: pick('按键 2 绝对优先', 'Key 2 Priority'),
    3: pick('同时按下抵消回中（Neutral）', 'Neutral (Cancel Both)'),
  };

  const defaultA = useMemo(
    () => state.keys.find((k) => k.keyCode === 'KeyA')?.matrixIndex ?? state.keys[0]?.matrixIndex ?? 0,
    [state.keys],
  );
  const defaultD = useMemo(
    () => state.keys.find((k) => k.keyCode === 'KeyD')?.matrixIndex ?? state.keys[1]?.matrixIndex ?? 1,
    [state.keys],
  );
  const [pairA, setPairA] = useState<number>(defaultA);
  const [pairB, setPairB] = useState<number>(defaultD);
  const [socdPrio, setSocdPrio] = useState<SocdPriority>(0);

  const [mtTap, setMtTap] = useState<MchoseActionBytes>([0x10, 0x00, 0x29]); // ESC
  const [mtHold, setMtHold] = useState<MchoseActionBytes>([0x10, 0x01, 0x00]); // LCtrl
  const [mtHoldMs, setMtHoldMs] = useState<number>(200);

  const [toggleTarget, setToggleTarget] = useState<MchoseActionBytes>([0x10, 0x00, 0x1a]); // W

  const [dksPoints, setDksPoints] = useState<[number, number, number, number]>([1.0, 3.0, 3.0, 1.0]);
  const [dksActions, setDksActions] = useState<
    [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot]
  >(EMPTY_DKS_ACTIONS);

  const totalBindings =
    state.advanced.pairs.length +
    state.advanced.modTap.length +
    state.advanced.toggle.length +
    state.advanced.dks.length;

  const toggleDksCell = (rowIdx: number, phaseIdx: 0 | 1 | 2 | 3) => {
    setDksActions((prev) => {
      const next = prev.map((a, idx) => {
        if (idx !== rowIdx) return a;
        const z: [number, number, number, number] = [...a.zones] as [number, number, number, number];
        const maxVal = phaseIdx === 0 ? 4 : phaseIdx === 1 ? 3 : phaseIdx === 2 ? 2 : 1;
        z[phaseIdx] = z[phaseIdx] >= maxVal ? 0 : z[phaseIdx] + 1;
        return { ...a, zones: z };
      }) as [DksActionSlot, DksActionSlot, DksActionSlot, DksActionSlot];
      return next;
    });
  };

  const applyQuickPair = (codeA: string, codeB: string) => {
    const ka = state.keys.find((k) => k.keyCode === codeA);
    const kb = state.keys.find((k) => k.keyCode === codeB);
    if (ka && kb) {
      setPairA(ka.matrixIndex);
      setPairB(kb.matrixIndex);
    }
  };

  const formatActionLbl = (bytes: MchoseActionBytes) => {
    const raw = formatKeyEntryLabel(bytes);
    if (!isEn) return raw;
    if (raw === '空/透传') return 'None';
    if (raw === '禁用') return 'Disabled';
    return raw;
  };

  return (
    <div className="panel-stack fade-in">
      <div className="notice" style={{ fontSize: 12 }}>
        {pick(
          <>
            ⚡ <strong>真硬件板载高级磁轴玩法（glw <code>0xA2–0xA7</code>）</strong>：所有配置直接写入键盘板载 Flash，拔插或跨设备均生效。当前 Profile 槽位余量：
            DKS <strong>{state.advanced.usedDksSlots.length}/32</strong> ·
            MT/SOCD/RS/LT 共享 <strong>{state.advanced.usedMtSlots.length}/32</strong> ·
            Toggle <strong>{state.advanced.usedToggleSlots.length}/32</strong>。
          </>,
          <>
            ⚡ <strong>True Onboard Hardware Advanced Keys (glw <code>0xA2–0xA7</code>)</strong>: Stored directly in keyboard Flash and active across machines. Active Profile slots used:
            DKS <strong>{state.advanced.usedDksSlots.length}/32</strong> ·
            MT/SOCD/RS/LT <strong>{state.advanced.usedMtSlots.length}/32</strong> ·
            Toggle <strong>{state.advanced.usedToggleSlots.length}/32</strong>.
          </>,
        )}
      </div>

      <div className="grid-2">
        {/* Left: Active hardware bindings list */}
        <section className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>
              {pick(`已生效的高级按键（${totalBindings}）`, `Active Advanced Keys (${totalBindings})`)}
            </h3>
            <span className="badge">Profile {state.activeProfile + 1}</span>
          </div>

          {totalBindings === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              {pick(
                '当前 Profile 尚未绑定任何高级磁轴玩法。点击上方键帽选中目标按键，在右侧选择 SOCD / RS / LT / Mod-Tap / Toggle / DKS 一键写入板载。',
                'No advanced bindings on this profile yet. Click a key above and configure SOCD, RS, LT, Mod-Tap, Toggle, or DKS on the right.',
              )}
            </p>
          ) : (
            <div className="toggle-list">
              {state.advanced.pairs.map((p) => (
                <div className="toggle-row" key={`${p.kind}-${p.keyAMatrix}-${p.keyBMatrix}`}>
                  <div>
                    <span className="pill-tag" style={{ marginLeft: 0, marginRight: 6 }}>
                      {p.kind.toUpperCase()}
                    </span>
                    <strong>
                      {p.keyALabel} ↔ {p.keyBLabel}
                    </strong>
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {p.kind === 'socd'
                        ? socdPriorityLabels[p.socdPriority ?? 0]
                        : p.kind === 'rs'
                          ? pick(
                              '深按优先（两键同按时按压更深者生效）',
                              'Deeper Press Wins (resolves simultaneous press by travel depth)',
                            )
                          : pick(
                              '单键反拉急停（松开瞬间自动点按对向键 ~45ms）',
                              'Auto Counter-Strafe (pulses opposite key ~45ms on release)',
                            )}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(p.keyAMatrix, p.keyBMatrix)}
                  >
                    {pick('解除', 'Remove')}
                  </button>
                </div>
              ))}

              {state.advanced.modTap.map((mt) => (
                <div className="toggle-row" key={`mt-${mt.matrixIndex}`}>
                  <div>
                    <span className="pill-tag" style={{ marginLeft: 0, marginRight: 6 }}>
                      MT
                    </span>
                    <strong>{mt.label}</strong>
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {pick(
                        `轻点 ${formatActionLbl(mt.tapAction)} · 长按 ${formatActionLbl(mt.holdAction)}（${mt.holdMs}ms）`,
                        `Tap ${formatActionLbl(mt.tapAction)} · Hold ${formatActionLbl(mt.holdAction)} (${mt.holdMs}ms)`,
                      )}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(mt.matrixIndex)}
                  >
                    {pick('解除', 'Remove')}
                  </button>
                </div>
              ))}

              {state.advanced.toggle.map((tg) => (
                <div className="toggle-row" key={`tgl-${tg.matrixIndex}`}>
                  <div>
                    <span className="pill-tag" style={{ marginLeft: 0, marginRight: 6 }}>
                      TGL
                    </span>
                    <strong>{tg.label}</strong>
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {pick('切换锁定：', 'Toggle Hold: ')}
                      {formatActionLbl(tg.targetAction)}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(tg.matrixIndex)}
                  >
                    {pick('解除', 'Remove')}
                  </button>
                </div>
              ))}

              {state.advanced.dks.map((d) => (
                <div className="toggle-row" key={`dks-${d.matrixIndex}`}>
                  <div>
                    <span className="pill-tag" style={{ marginLeft: 0, marginRight: 6 }}>
                      DKS
                    </span>
                    <strong>{d.label}</strong>
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {pick('行程点', 'Points')} {d.pointsMm.map((v) => `${v.toFixed(1)}`).join(' / ')}mm ·{' '}
                      {pick('动作：', 'Actions: ')}
                      {d.actions
                        .map((a) => formatActionLbl(a.action))
                        .filter((l) => l !== '空/透传' && l !== 'None')
                        .join(' + ') || pick('未设', 'None')}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(d.matrixIndex)}
                  >
                    {pick('解除', 'Remove')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Advanced Key Editor */}
        <section className="card">
          <div className="segmented-tabs" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
            {(
              [
                ['socd', 'SOCD'],
                ['rs', 'RS'],
                ['lt', 'LT'],
                ['mt', 'Mod-Tap'],
                ['toggle', 'Toggle'],
                ['dks', 'DKS'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`seg-btn ${editorKind === k ? 'active' : ''}`}
                onClick={() => setEditorKind(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {(editorKind === 'socd' || editorKind === 'rs' || editorKind === 'lt') && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                {editorKind === 'socd'
                  ? pick(
                      'SOCD (Snap Tap)：双方向对立按键硬件互斥急停（同步写入 Keymap 0x94 + MT 共享表 + 触发优先级字节）。',
                      'SOCD (Snap Tap): Hardware opposing-key resolution for instant FPS counter-strafing (writes Keymap 0x94 + MT table + trigger priority byte).',
                    )
                  : editorKind === 'rs'
                    ? pick(
                        'Rapid Strike (RS)：同时按下两键时，实时按压更深的按键获胜，FPS 急停无冲突。',
                        'Rapid Strike (RS): When both keys are pressed together, the key pressed deeper wins dynamically.',
                      )
                    : pick(
                        'LT 单键反拉急停：松开配对中的任意一键瞬间，硬件自动反向点按另一键 ~45ms 实现自动急停。',
                        'LT Auto Counter-Strafe: Releasing either key in the pair automatically pulses the opposite key for ~45ms.',
                      )}
              </p>

              <div className="quick-chips" style={{ marginBottom: 10 }}>
                <button type="button" className="mini-chip" onClick={() => applyQuickPair('KeyA', 'KeyD')}>
                  {pick('快速选 A ↔ D', 'Quick A ↔ D')}
                </button>
                <button type="button" className="mini-chip" onClick={() => applyQuickPair('KeyW', 'KeyS')}>
                  {pick('快速选 W ↔ S', 'Quick W ↔ S')}
                </button>
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => applyQuickPair('ArrowLeft', 'ArrowRight')}
                >
                  {pick('快速选 ← ↔ →', 'Quick ← ↔ →')}
                </button>
              </div>

              <div className="auto-rule-inputs" style={{ marginBottom: 10 }}>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    {pick('按键 1', 'Key 1')}
                  </div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={pairA}
                    onChange={(e) => setPairA(Number(e.target.value))}
                  >
                    {state.keys.map((k) => (
                      <option key={k.keyCode} value={k.matrixIndex}>
                        {k.label} (#{k.matrixIndex})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    {pick('按键 2', 'Key 2')}
                  </div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={pairB}
                    onChange={(e) => setPairB(Number(e.target.value))}
                  >
                    {state.keys.map((k) => (
                      <option key={k.keyCode} value={k.matrixIndex}>
                        {k.label} (#{k.matrixIndex})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editorKind === 'socd' && (
                <div style={{ marginBottom: 12 }}>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    {pick('硬件优先级规则', 'Hardware Priority Rule')}
                  </div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={socdPrio}
                    onChange={(e) => setSocdPrio(Number(e.target.value) as SocdPriority)}
                  >
                    {([0, 1, 2, 3] as const).map((p) => (
                      <option key={p} value={p}>
                        {socdPriorityLabels[p]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                className="btn primary"
                disabled={readOnly || busy || pairA === pairB}
                onClick={() => onSavePair(editorKind, pairA, pairB, socdPrio)}
              >
                {pick(`写入板载 ${editorKind.toUpperCase()} 配对`, `Write Onboard ${editorKind.toUpperCase()} Pair`)}
              </button>
            </div>
          )}

          {editorKind === 'mt' && primarySelected && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                {pick(
                  <>
                    为当前选中键 <strong>{primarySelected.label}</strong> 绑定双功能：轻点输出一个键，长按超过阈值输出另一个键。
                  </>,
                  <>
                    Bind dual behavior to <strong>{primarySelected.label}</strong>: quick tap outputs one key, holding past the threshold outputs another.
                  </>,
                )}
              </p>
              <div className="quick-chips" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    setMtTap([0x10, 0x00, 0x29]);
                    setMtHold([0x10, 0x01, 0x00]);
                    setMtHoldMs(200);
                  }}
                >
                  {pick('macOS 程序员预设：轻点 ESC / 长按 Ctrl', 'macOS Dev Preset: Tap ESC / Hold Ctrl')}
                </button>
              </div>
              <div className="auto-rule-inputs" style={{ marginBottom: 10 }}>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    {pick('轻点动作 (Tap)', 'Tap Action')}
                  </div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={actionKey(mtTap)}
                    onChange={(e) => setMtTap(parseActionKey(e.target.value))}
                  >
                    {ACTION_USAGE_CHOICES.map((c) => (
                      <option key={`t-${c.en}`} value={actionKey(c.bytes)}>
                        {pick(c.zh, c.en)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    {pick('长按动作 (Hold)', 'Hold Action')}
                  </div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={actionKey(mtHold)}
                    onChange={(e) => setMtHold(parseActionKey(e.target.value))}
                  >
                    {ACTION_USAGE_CHOICES.map((c) => (
                      <option key={`h-${c.en}`} value={actionKey(c.bytes)}>
                        {pick(c.zh, c.en)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="row">
                <span className="muted">{pick('长按判定阈值', 'Hold Threshold')}</span>
                <strong>{mtHoldMs} ms</strong>
              </div>
              <input
                type="range"
                min={50}
                max={1000}
                step={10}
                value={mtHoldMs}
                onChange={(e) => setMtHoldMs(Number(e.target.value))}
                style={{ width: '100%', marginBottom: 12 }}
              />
              <button
                className="btn primary"
                disabled={readOnly || busy}
                onClick={() => onSaveModTap(primarySelected.matrixIndex, mtTap, mtHold, mtHoldMs)}
              >
                {pick(`写入 [${primarySelected.label}] Mod-Tap`, `Write [${primarySelected.label}] Mod-Tap`)}
              </button>
            </div>
          )}

          {editorKind === 'toggle' && primarySelected && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                {pick(
                  <>
                    Toggle 切换锁定：按一下 <strong>{primarySelected.label}</strong> 持续按住目标键，再按一下松开（适合自动奔跑/蹲伏）。
                  </>,
                  <>
                    Toggle Hold: Press <strong>{primarySelected.label}</strong> once to hold the target key down, press again to release (great for auto-sprint/crouch).
                  </>,
                )}
              </p>
              <div style={{ marginBottom: 12 }}>
                <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                  {pick('锁定输出的目标键', 'Target Key to Hold')}
                </div>
                <select
                  className="btn"
                  style={{ width: '100%' }}
                  value={actionKey(toggleTarget)}
                  onChange={(e) => setToggleTarget(parseActionKey(e.target.value))}
                >
                  {ACTION_USAGE_CHOICES.filter((c) => c.bytes[0] !== 0).map((c) => (
                    <option key={`tg-${c.en}`} value={actionKey(c.bytes)}>
                      {pick(c.zh, c.en)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                className="btn primary"
                disabled={readOnly || busy}
                onClick={() => onSaveToggle(primarySelected.matrixIndex, toggleTarget)}
              >
                {pick(`写入 [${primarySelected.label}] Toggle 锁定`, `Write [${primarySelected.label}] Toggle`)}
              </button>
            </div>
          )}

          {editorKind === 'dks' && primarySelected && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                {pick(
                  <>
                    DKS 动态键程（目标键 <strong>{primarySelected.label}</strong>）：单键按 4 个深度行程点触发最多 4 个独立动作（点击阶段格循环切换点按/持续跨度 0–4）。
                  </>,
                  <>
                    Dynamic Keystroke (target <strong>{primarySelected.label}</strong>): Trigger up to 4 independent actions across 4 press/release depths (click cells to cycle tap/hold spans 0–4).
                  </>,
                )}
              </p>

              <div className="quick-chips" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    setDksPoints([1.0, 3.0, 3.0, 1.0]);
                    setDksActions([
                      { action: usageToActionBytes(0x1a), zones: [3, 0, 0, 0] },
                      { action: usageToActionBytes(0xe1), zones: [0, 2, 0, 0] },
                      { action: [0, 0, 0], zones: [0, 0, 0, 0] },
                      { action: [0, 0, 0], zones: [0, 0, 0, 0] },
                    ]);
                  }}
                >
                  {pick('经典预设：轻按走 W · 按到底自动加 Shift 奔跑', 'Classic Preset: Half-Press Walk (W) · Full-Press Sprint (W+Shift)')}
                </button>
              </div>

              <div className="dks-points-grid">
                {(
                  [
                    ['浅按', 'Shallow ↓'],
                    ['触底', 'Bottom ↓'],
                    ['离底', 'Lift ↑'],
                    ['浅抬', 'Top ↑'],
                  ] as const
                ).map(([zhLbl, enLbl], idx) => (
                  <label key={enLbl} className="dks-point-box">
                    <span className="muted" style={{ fontSize: 11 }}>{pick(zhLbl, enLbl)}</span>
                    <input
                      type="number"
                      className="mini-input"
                      min={0.1}
                      max={4.0}
                      step={0.1}
                      value={dksPoints[idx]}
                      onChange={(e) => {
                        const val = Math.max(0.1, Math.min(4.0, Number(e.target.value) || 0.1));
                        setDksPoints((prev) => {
                          const next = [...prev] as [number, number, number, number];
                          next[idx] = Math.round(val * 10) / 10;
                          return next;
                        });
                      }}
                    />
                  </label>
                ))}
              </div>

              <div className="dks-matrix">
                <div className="dks-matrix-head">
                  <span>{pick('输出动作', 'Action')}</span>
                  <span>{pick('↓浅按', '↓Half')}</span>
                  <span>{pick('↓触底', '↓Full')}</span>
                  <span>{pick('↑离底', '↑Lift')}</span>
                  <span>{pick('↑浅抬', '↑Top')}</span>
                </div>
                {dksActions.map((slot, rowIdx) => (
                  <div className="dks-matrix-row" key={rowIdx}>
                    <select
                      className="mini-input"
                      value={actionKey(slot.action)}
                      onChange={(e) => {
                        const parsed = parseActionKey(e.target.value);
                        setDksActions((prev) =>
                          prev.map((a, i) => (i === rowIdx ? { ...a, action: parsed } : a)) as [
                            DksActionSlot,
                            DksActionSlot,
                            DksActionSlot,
                            DksActionSlot,
                          ],
                        );
                      }}
                    >
                      {ACTION_USAGE_CHOICES.map((c) => (
                        <option key={`d-${rowIdx}-${c.en}`} value={actionKey(c.bytes)}>
                          {pick(c.zh, c.en)}
                        </option>
                      ))}
                    </select>
                    {([0, 1, 2, 3] as const).map((ph) => {
                      const val = slot.zones[ph];
                      return (
                        <button
                          key={ph}
                          type="button"
                          className={`dks-cell ${val > 0 ? 'active' : ''}`}
                          onClick={() => toggleDksCell(rowIdx, ph)}
                          title={pick(
                            '点击切换该阶段持续跨度（0=关闭, 1=点按, 2+=持续按住跨段）',
                            'Click to cycle span (0=Off, 1=Tap, 2+=Hold across phases)',
                          )}
                        >
                          {val === 0 ? '—' : val === 1 ? '●' : `═×${val}`}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              <button
                className="btn primary"
                style={{ marginTop: 12 }}
                disabled={readOnly || busy}
                onClick={() => onSaveDks(primarySelected.matrixIndex, dksPoints, dksActions)}
              >
                {pick(`写入 [${primarySelected.label}] DKS 动态键程`, `Write [${primarySelected.label}] DKS`)}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
