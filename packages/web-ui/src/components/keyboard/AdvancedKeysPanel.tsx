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

const ACTION_USAGE_CHOICES: ReadonlyArray<{ label: string; bytes: MchoseActionBytes }> = (() => {
  const out: Array<{ label: string; bytes: MchoseActionBytes }> = [
    { label: '无动作', bytes: [0x00, 0x00, 0x00] },
    { label: 'ESC', bytes: usageToActionBytes(0x29) },
    { label: '左 Ctrl', bytes: usageToActionBytes(0xe0) },
    { label: '左 Shift', bytes: usageToActionBytes(0xe1) },
    { label: '左 Opt (⌥)', bytes: usageToActionBytes(0xe2) },
    { label: '左 Cmd (⌘)', bytes: usageToActionBytes(0xe3) },
    { label: 'Space', bytes: usageToActionBytes(0x2c) },
    { label: 'Tab', bytes: usageToActionBytes(0x2b) },
    { label: 'Enter', bytes: usageToActionBytes(0x28) },
    { label: 'Backspace', bytes: usageToActionBytes(0x2a) },
  ];
  for (let u = 0x04; u <= 0x27; u++) {
    const lbl = HID_USAGE_LABELS.get(u);
    if (lbl) out.push({ label: lbl, bytes: usageToActionBytes(u) });
  }
  for (let u = 0x3a; u <= 0x45; u++) {
    const lbl = HID_USAGE_LABELS.get(u);
    if (lbl) out.push({ label: lbl, bytes: usageToActionBytes(u) });
  }
  for (const u of [0x4f, 0x50, 0x51, 0x52]) {
    const lbl = HID_USAGE_LABELS.get(u);
    if (lbl) out.push({ label: lbl, bytes: usageToActionBytes(u) });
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

const SOCD_PRIORITY_LABELS: Record<SocdPriority, string> = {
  0: '后输入优先（Last Input · 推荐）',
  1: '按键 1 绝对优先',
  2: '按键 2 绝对优先',
  3: '同时按下抵消回中（Neutral）',
};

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
  const [editorKind, setEditorKind] = useState<AdvEditorKind>('socd');

  // Pair state (SOCD / RS / LT)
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

  // Mod-Tap state
  const [mtTap, setMtTap] = useState<MchoseActionBytes>([0x10, 0x00, 0x29]); // ESC
  const [mtHold, setMtHold] = useState<MchoseActionBytes>([0x10, 0x01, 0x00]); // LCtrl
  const [mtHoldMs, setMtHoldMs] = useState<number>(200);

  // Toggle state
  const [toggleTarget, setToggleTarget] = useState<MchoseActionBytes>([0x10, 0x00, 0x1a]); // W

  // DKS state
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

  return (
    <div className="panel-stack fade-in">
      <div className="notice" style={{ fontSize: 12 }}>
        ⚡ <strong>真硬件板载高级磁轴玩法（glw <code>0xA2–0xA7</code>）</strong>：所有配置直接写入键盘板载 Flash，拔插或跨设备均生效。当前 Profile 槽位余量：
        DKS <strong>{state.advanced.usedDksSlots.length}/32</strong> ·
        MT/SOCD/RS/LT 共享 <strong>{state.advanced.usedMtSlots.length}/32</strong> ·
        Toggle <strong>{state.advanced.usedToggleSlots.length}/32</strong>。
      </div>

      <div className="grid-2">
        {/* Left: Active hardware bindings list */}
        <section className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>已生效的高级按键（{totalBindings}）</h3>
            <span className="badge">Profile {state.activeProfile + 1}</span>
          </div>

          {totalBindings === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              当前 Profile 尚未绑定任何高级磁轴玩法。点击上方键帽选中目标按键，在右侧选择 SOCD / RS / LT / Mod-Tap / Toggle / DKS 一键写入板载。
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
                        ? SOCD_PRIORITY_LABELS[p.socdPriority ?? 0]
                        : p.kind === 'rs'
                          ? '深按优先（两键同按时按压更深者生效）'
                          : '单键反拉急停（松开瞬间自动点按对向键 ~45ms）'}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(p.keyAMatrix, p.keyBMatrix)}
                  >
                    解除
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
                      轻点 {formatKeyEntryLabel(mt.tapAction)} · 长按 {formatKeyEntryLabel(mt.holdAction)}（{mt.holdMs}ms）
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(mt.matrixIndex)}
                  >
                    解除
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
                      切换锁定：{formatKeyEntryLabel(tg.targetAction)}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(tg.matrixIndex)}
                  >
                    解除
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
                      行程点 {d.pointsMm.map((v) => `${v.toFixed(1)}`).join(' / ')}mm · 动作：
                      {d.actions
                        .map((a) => formatKeyEntryLabel(a.action))
                        .filter((l) => l !== '空/透传')
                        .join(' + ') || '未设'}
                    </div>
                  </div>
                  <button
                    className="text-btn danger-text"
                    disabled={readOnly || busy}
                    onClick={() => onRemoveBinding(d.matrixIndex)}
                  >
                    解除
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
                  ? 'SOCD (Snap Tap)：双方向对立按键硬件互斥急停（同步写入 Keymap 0x94 + MT 共享表 + 触发优先级字节）。'
                  : editorKind === 'rs'
                    ? 'Rapid Strike (RS)：同时按下两键时，实时按压更深的按键获胜，FPS 急停无冲突。'
                    : 'LT 单键反拉急停：松开配对中的任意一键瞬间，硬件自动反向点按另一键 ~45ms 实现自动急停。'}
              </p>

              <div className="quick-chips" style={{ marginBottom: 10 }}>
                <button type="button" className="mini-chip" onClick={() => applyQuickPair('KeyA', 'KeyD')}>
                  快速选 A ↔ D
                </button>
                <button type="button" className="mini-chip" onClick={() => applyQuickPair('KeyW', 'KeyS')}>
                  快速选 W ↔ S
                </button>
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => applyQuickPair('ArrowLeft', 'ArrowRight')}
                >
                  快速选 ← ↔ →
                </button>
              </div>

              <div className="auto-rule-inputs" style={{ marginBottom: 10 }}>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>按键 1</div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={pairA}
                    onChange={(e) => setPairA(Number(e.target.value))}
                  >
                    {state.keys.map((k) => (
                      <option key={k.keyCode} value={k.matrixIndex}>
                        {k.label} (槽 #{k.matrixIndex})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>按键 2</div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={pairB}
                    onChange={(e) => setPairB(Number(e.target.value))}
                  >
                    {state.keys.map((k) => (
                      <option key={k.keyCode} value={k.matrixIndex}>
                        {k.label} (槽 #{k.matrixIndex})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editorKind === 'socd' && (
                <div style={{ marginBottom: 12 }}>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>硬件优先级规则</div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={socdPrio}
                    onChange={(e) => setSocdPrio(Number(e.target.value) as SocdPriority)}
                  >
                    {([0, 1, 2, 3] as const).map((p) => (
                      <option key={p} value={p}>
                        {SOCD_PRIORITY_LABELS[p]}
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
                写入板载 {editorKind.toUpperCase()} 配对
              </button>
            </div>
          )}

          {editorKind === 'mt' && primarySelected && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                为当前选中键 <strong>{primarySelected.label}</strong> 绑定双功能：轻点输出一个键，长按超过阈值输出另一个键。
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
                  macOS 程序员预设：轻点 ESC / 长按 Ctrl
                </button>
              </div>
              <div className="auto-rule-inputs" style={{ marginBottom: 10 }}>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>轻点动作 (Tap)</div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={actionKey(mtTap)}
                    onChange={(e) => setMtTap(parseActionKey(e.target.value))}
                  >
                    {ACTION_USAGE_CHOICES.map((c) => (
                      <option key={`t-${c.label}`} value={actionKey(c.bytes)}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>长按动作 (Hold)</div>
                  <select
                    className="btn"
                    style={{ width: '100%' }}
                    value={actionKey(mtHold)}
                    onChange={(e) => setMtHold(parseActionKey(e.target.value))}
                  >
                    {ACTION_USAGE_CHOICES.map((c) => (
                      <option key={`h-${c.label}`} value={actionKey(c.bytes)}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="row">
                <span className="muted">长按判定阈值</span>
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
                写入 [{primarySelected.label}] Mod-Tap
              </button>
            </div>
          )}

          {editorKind === 'toggle' && primarySelected && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                Toggle 切换锁定：按一下 <strong>{primarySelected.label}</strong> 持续按住目标键，再按一下松开（适合自动奔跑/蹲伏）。
              </p>
              <div style={{ marginBottom: 12 }}>
                <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>锁定输出的目标键</div>
                <select
                  className="btn"
                  style={{ width: '100%' }}
                  value={actionKey(toggleTarget)}
                  onChange={(e) => setToggleTarget(parseActionKey(e.target.value))}
                >
                  {ACTION_USAGE_CHOICES.filter((c) => c.bytes[0] !== 0).map((c) => (
                    <option key={`tg-${c.label}`} value={actionKey(c.bytes)}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                className="btn primary"
                disabled={readOnly || busy}
                onClick={() => onSaveToggle(primarySelected.matrixIndex, toggleTarget)}
              >
                写入 [{primarySelected.label}] Toggle 锁定
              </button>
            </div>
          )}

          {editorKind === 'dks' && primarySelected && (
            <div>
              <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
                DKS 动态键程（目标键 <strong>{primarySelected.label}</strong>）：单键按 4 个深度行程点触发最多 4 个独立动作（点击阶段格循环切换点按/持续跨度 0–4）。
              </p>

              <div className="quick-chips" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    setDksPoints([1.0, 3.0, 3.0, 1.0]);
                    setDksActions([
                      { action: usageToActionBytes(0x1a), zones: [3, 0, 0, 0] }, // W held across press
                      { action: usageToActionBytes(0xe1), zones: [0, 2, 0, 0] }, // LShift at bottom
                      { action: [0, 0, 0], zones: [0, 0, 0, 0] },
                      { action: [0, 0, 0], zones: [0, 0, 0, 0] },
                    ]);
                  }}
                >
                  经典预设：轻按走 W · 按到底自动加 Shift 奔跑
                </button>
              </div>

              <div className="dks-points-grid">
                {(['浅按', '触底', '离底', '浅抬'] as const).map((lbl, idx) => (
                  <label key={lbl} className="dks-point-box">
                    <span className="muted" style={{ fontSize: 11 }}>{lbl}</span>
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
                  <span>输出动作</span>
                  <span>↓浅按</span>
                  <span>↓触底</span>
                  <span>↑离底</span>
                  <span>↑浅抬</span>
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
                        <option key={`d-${rowIdx}-${c.label}`} value={actionKey(c.bytes)}>
                          {c.label}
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
                          title="点击切换该阶段持续跨度（0=关闭, 1=点按, 2+=持续按住跨段）"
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
                写入 [{primarySelected.label}] DKS 动态键程
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
