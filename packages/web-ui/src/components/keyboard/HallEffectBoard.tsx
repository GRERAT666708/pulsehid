import { useMemo, useRef, useState, type MouseEvent } from 'react';
import type {
  HallEffectAdvancedState,
  HallEffectKeyConfig,
  KeyboardLightingState,
  KeymapEntry,
} from '@pulsehid/hid-core';
import { ACTION_TYPE_MACRO } from '@pulsehid/protocols';
import { useI18n } from '../../i18n/index.js';
import { localizeKeyEntryDisplayLabel } from '../../i18n/catalog-l10n.js';

export type KeyboardBoardMode = 'trigger' | 'keymap' | 'advanced' | 'lighting' | 'perkey-rgb';
export type KeyboardVisualTheme = 'oblivion' | 'silver' | 'obsidian';

export interface HallEffectBoardProps {
  mode: KeyboardBoardMode;
  theme: KeyboardVisualTheme;
  keys: HallEffectKeyConfig[];
  keymapEntries?: KeymapEntry[];
  lighting?: KeyboardLightingState;
  perKeyRgb?: Record<number, string>;
  advanced?: HallEffectAdvancedState;
  selectedCodes: string[];
  pressedCodes: Set<string>;
  /** Real-time analog travel depth map (keyCode -> mm 0..4.0) from 0xA0 telemetry */
  liveTravelMap?: Record<string, number>;
  onChangeSelection: (codes: string[]) => void;
  onPaintKey?: (matrixIndex: number) => void;
}

interface MarqueeRect {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

const ACCENT_KEYS = new Set(['Escape', 'Enter', 'NumpadEnter']);
const MODIFIER_KEYS = new Set([
  'Tab',
  'CapsLock',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'MetaLeft',
  'AltLeft',
  'AltRight',
  'Fn',
  'ContextMenu',
  'ControlRight',
  'Backspace',
  'Delete',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  'Insert',
  'PrintScreen',
  'ScrollLock',
  'Pause',
  'NumLock',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function getKeyRole(keyCode: string): 'accent' | 'mod' | 'alpha' {
  if (ACCENT_KEYS.has(keyCode)) return 'accent';
  if (MODIFIER_KEYS.has(keyCode)) return 'mod';
  return 'alpha';
}

function actuationBarColor(actuationMm: number): string {
  if (actuationMm <= 0.4) return '#38bdf8';
  if (actuationMm <= 1.0) return '#60a5fa';
  if (actuationMm <= 1.8) return '#94a3b8';
  return '#64748b';
}

/**
 * Multi-layout mechanical-keyboard grade Hall-Effect board:
 * - Supports 60% / 60% ISO / 68% / 75% / 87% TKL / 99% with zero horizontal scrollbar
 * - 3 curated industrial keycap colorways (Oblivion / Silver / Obsidian)
 * - Marquee multi-select, live 0xA0 analog depression, advanced-key badges, and Per-Key RGB brush painting
 */
export function HallEffectBoard({
  mode,
  theme,
  keys,
  keymapEntries,
  lighting,
  perKeyRgb,
  advanced,
  selectedCodes,
  pressedCodes,
  liveTravelMap,
  onChangeSelection,
  onPaintKey,
}: HallEffectBoardProps) {
  const { locale, pick } = useI18n();
  const boardRef = useRef<HTMLDivElement | null>(null);
  const keyElemMap = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const draggedRef = useRef(false);
  const paintingRef = useRef(false);

  const { rows, isDense } = useMemo(() => {
    const maxRow = keys.reduce((m, k) => Math.max(m, k.row), 4);
    const grouped: HallEffectKeyConfig[][] = Array.from({ length: maxRow + 1 }, () => []);
    for (const k of keys) {
      grouped[k.row]?.push(k);
    }
    const maxUnits = grouped.reduce(
      (maxU, r) =>
        Math.max(
          maxU,
          r.reduce((acc, k) => acc + k.widthU + (k.gapBeforeU ?? 0), 0),
        ),
      15,
    );
    return { rows: grouped, isDense: maxUnits > 16.5 };
  }, [keys]);

  const keymapByCode = useMemo(() => {
    const map = new Map<string, KeymapEntry>();
    for (const e of keymapEntries ?? []) {
      map.set(e.keyCode, e);
    }
    return map;
  }, [keymapEntries]);

  const advancedBadgeByMatrix = useMemo(() => {
    const map = new Map<number, { tag: string; color: string }>();
    if (advanced) {
      for (const p of advanced.pairs) {
        const tag = p.kind === 'socd' ? 'SOCD' : p.kind === 'rs' ? 'RS' : 'LT';
        const color =
          p.kind === 'socd' ? '#38bdf8' : p.kind === 'rs' ? '#a855f7' : '#f59e0b';
        map.set(p.keyAMatrix, { tag, color });
        map.set(p.keyBMatrix, { tag, color });
      }
      for (const mt of advanced.modTap) {
        map.set(mt.matrixIndex, { tag: 'MT', color: '#10b981' });
      }
      for (const tg of advanced.toggle) {
        map.set(tg.matrixIndex, { tag: 'TGL', color: '#ec4899' });
      }
      for (const d of advanced.dks) {
        map.set(d.matrixIndex, { tag: 'DKS', color: '#6366f1' });
      }
    }
    for (const e of keymapEntries ?? []) {
      if (e.rawBytes[0] === ACTION_TYPE_MACRO && !map.has(e.matrixIndex)) {
        map.set(e.matrixIndex, { tag: `M${e.rawBytes[1] + 1}`, color: '#f97316' });
      }
    }
    return map;
  }, [advanced, keymapEntries]);

  const handleBoardMouseDown = (ev: MouseEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    if (mode === 'perkey-rgb') {
      paintingRef.current = true;
      return;
    }
    if (mode === 'lighting' || mode === 'advanced') return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    draggedRef.current = false;
    setMarquee({
      startX: ev.clientX - rect.left,
      startY: ev.clientY - rect.top,
      curX: ev.clientX - rect.left,
      curY: ev.clientY - rect.top,
    });
  };

  const handleBoardMouseMove = (ev: MouseEvent<HTMLDivElement>) => {
    if (!marquee || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const curX = ev.clientX - rect.left;
    const curY = ev.clientY - rect.top;
    if (Math.abs(curX - marquee.startX) > 6 || Math.abs(curY - marquee.startY) > 6) {
      draggedRef.current = true;
    }
    setMarquee({ ...marquee, curX, curY });

    if (draggedRef.current) {
      const boxLeft = Math.min(marquee.startX, curX) + rect.left;
      const boxRight = Math.max(marquee.startX, curX) + rect.left;
      const boxTop = Math.min(marquee.startY, curY) + rect.top;
      const boxBottom = Math.max(marquee.startY, curY) + rect.top;

      const hit: string[] = [];
      keyElemMap.current.forEach((el, code) => {
        const kr = el.getBoundingClientRect();
        const intersects =
          kr.right >= boxLeft && kr.left <= boxRight && kr.bottom >= boxTop && kr.top <= boxBottom;
        if (intersects) hit.push(code);
      });
      if (hit.length > 0) {
        onChangeSelection(hit);
      }
    }
  };

  const handleBoardMouseUp = () => {
    paintingRef.current = false;
    setMarquee(null);
  };

  const handleKeyClick = (k: HallEffectKeyConfig, ev: MouseEvent) => {
    if (mode === 'perkey-rgb') {
      onPaintKey?.(k.matrixIndex);
      return;
    }
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    if (mode === 'keymap' || mode === 'advanced') {
      onChangeSelection([k.keyCode]);
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey) {
      onChangeSelection(
        selectedCodes.includes(k.keyCode)
          ? selectedCodes.length > 1
            ? selectedCodes.filter((c) => c !== k.keyCode)
            : selectedCodes
          : [...selectedCodes, k.keyCode],
      );
    } else {
      onChangeSelection([k.keyCode]);
    }
  };

  const rgbActive =
    mode === 'lighting' && lighting && lighting.effectId !== 255 && lighting.brightness > 0;
  const isRainbow =
    rgbActive && lighting && [1, 2, 5, 6, 7, 8, 10, 18, 21].includes(lighting.effectId);

  return (
    <div
      ref={boardRef}
      className={`kb-chassis kb-theme-${theme} ${isDense ? 'kb-dense' : ''} ${mode === 'perkey-rgb' ? 'kb-paint-cursor' : ''}`}
      onMouseDown={handleBoardMouseDown}
      onMouseMove={handleBoardMouseMove}
      onMouseUp={handleBoardMouseUp}
      onMouseLeave={handleBoardMouseUp}
    >
      <div className="kb-plate">
        {rows.map((rowKeys, rIdx) => (
          <div className="kb-row" key={rIdx}>
            {rowKeys.map((k, kIdx) => {
              const role = getKeyRole(k.keyCode);
              const isSelected = selectedCodes.includes(k.keyCode);
              const liveMm = liveTravelMap?.[k.keyCode] ?? 0;
              const hasLiveDepth = liveMm > 0.05;
              const liveTriggered = hasLiveDepth && liveMm >= k.actuationMm;
              const isPressed = pressedCodes.has(k.keyCode) || liveTriggered;
              const km = keymapByCode.get(k.keyCode);
              const advBadge = advancedBadgeByMatrix.get(k.matrixIndex);
              const hue = (kIdx * 24 + rIdx * 36) % 360;
              const baseStripWidthPct = Math.max(
                18,
                Math.min(100, Math.round(((4.0 - k.actuationMm) / 3.9) * 100)),
              );
              const stripWidthPct = hasLiveDepth
                ? Math.max(6, Math.min(100, Math.round((liveMm / 4.0) * 100)))
                : baseStripWidthPct;
              const analogPressPx = hasLiveDepth ? Math.min(3.4, (liveMm / 4.0) * 3.4) : 0;

              const paintedHex = perKeyRgb?.[k.matrixIndex];
              const isPaintedLit = Boolean(
                paintedHex && paintedHex.toLowerCase() !== '#000000',
              );
              const showPerKey =
                mode === 'perkey-rgb' || (mode === 'lighting' && lighting?.effectId === 0);

              return (
                <div
                  key={k.keyCode}
                  style={{
                    display: 'contents',
                  }}
                >
                  {k.gapBeforeU ? (
                    <span
                      className="kb-gap"
                      style={{ flex: `${k.gapBeforeU} 1 0%` }}
                      aria-hidden="true"
                    />
                  ) : null}
                  <button
                    ref={(el) => {
                      if (el) keyElemMap.current.set(k.keyCode, el);
                      else keyElemMap.current.delete(k.keyCode);
                    }}
                    type="button"
                    className={`kb-key role-${role} ${isSelected && mode !== 'perkey-rgb' ? 'selected' : ''} ${km?.isModified && mode === 'keymap' ? 'km-modified' : ''} ${!hasLiveDepth && isPressed ? 'pressed' : ''} ${hasLiveDepth ? 'live-analog' : ''} ${liveTriggered ? 'live-triggered' : ''}`}
                    style={{
                      flex: `${k.widthU} 1 0%`,
                      ...(hasLiveDepth
                        ? { transform: `translateY(${analogPressPx.toFixed(2)}px)` }
                        : {}),
                      ...(showPerKey && isPaintedLit
                        ? {
                            boxShadow: `0 2px 0 rgba(0,0,0,0.38), 0 0 12px color-mix(in srgb, ${paintedHex} 55%, transparent), inset 0 -3px 0 ${paintedHex}`,
                            borderColor: paintedHex,
                          }
                        : rgbActive && !showPerKey
                          ? {
                              boxShadow: isRainbow
                                ? `0 2px 0 rgba(0,0,0,0.38), 0 0 12px hsla(${hue}, 90%, 58%, ${(lighting!.brightness / 100) * 0.42}), inset 0 -2px 0 hsla(${hue}, 90%, 62%, 0.85)`
                                : `0 2px 0 rgba(0,0,0,0.38), 0 0 12px color-mix(in srgb, ${lighting!.colorHex} ${Math.round(lighting!.brightness * 0.55)}%, transparent), inset 0 -2px 0 ${lighting!.colorHex}`,
                            }
                          : {}),
                    }}
                    onMouseEnter={() => {
                      if (mode === 'perkey-rgb' && paintingRef.current) {
                        onPaintKey?.(k.matrixIndex);
                      }
                    }}
                    onClick={(ev) => handleKeyClick(k, ev)}
                  >
                    <span className="kb-cap-top">
                      <span className="kb-label">{k.label}</span>
                      {mode === 'trigger' && k.rapidTriggerEnabled && (
                        <span
                          className="kb-rt-dot"
                          title={
                            k.continuousRt
                              ? pick('连续 Rapid Trigger 已开启', 'Continuous Rapid Trigger Enabled')
                              : pick('Rapid Trigger 已开启', 'Rapid Trigger Enabled')
                          }
                        />
                      )}
                      {mode === 'keymap' && km?.isModified && <span className="kb-mod-dot" />}
                      {mode === 'advanced' && advBadge && (
                        <span
                          className="kb-adv-dot"
                          style={{ background: advBadge.color }}
                          title={advBadge.tag}
                        />
                      )}
                    </span>

                    <span className="kb-cap-bottom">
                      {mode === 'trigger' && (
                        <span className={`kb-val ${hasLiveDepth ? 'live-num' : ''}`}>
                          {hasLiveDepth ? liveMm.toFixed(1) : k.actuationMm.toFixed(1)}
                        </span>
                      )}
                      {mode === 'keymap' && (
                        <span className="kb-val km-tag">
                          {km ? localizeKeyEntryDisplayLabel(km.displayLabel, locale) : k.label}
                        </span>
                      )}
                      {mode === 'advanced' && (
                        <span
                          className="kb-val"
                          style={advBadge ? { color: advBadge.color, opacity: 1, fontWeight: 700 } : undefined}
                        >
                          {advBadge ? advBadge.tag : '—'}
                        </span>
                      )}
                      {(mode === 'lighting' || mode === 'perkey-rgb') && (
                        <span
                          className="kb-val"
                          style={
                            showPerKey && isPaintedLit ? { color: paintedHex } : undefined
                          }
                        >
                          {showPerKey
                            ? isPaintedLit
                              ? '●'
                              : '○'
                            : lighting?.effectId === 255
                              ? 'OFF'
                              : '●'}
                        </span>
                      )}
                    </span>

                    {mode === 'trigger' && (
                      <span
                        className={`kb-strip ${hasLiveDepth ? 'live' : ''}`}
                        style={{
                          width: `${stripWidthPct}%`,
                          background: hasLiveDepth
                            ? liveTriggered
                              ? 'var(--green)'
                              : 'var(--accent)'
                            : k.rapidTriggerEnabled
                              ? 'var(--green)'
                              : actuationBarColor(k.actuationMm),
                        }}
                      />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {marquee && draggedRef.current && (
        <div
          className="kb-marquee"
          style={{
            left: Math.min(marquee.startX, marquee.curX),
            top: Math.min(marquee.startY, marquee.curY),
            width: Math.abs(marquee.curX - marquee.startX),
            height: Math.abs(marquee.curY - marquee.startY),
          }}
        />
      )}
    </div>
  );
}
