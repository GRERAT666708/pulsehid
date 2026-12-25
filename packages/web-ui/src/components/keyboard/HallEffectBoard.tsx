import { useMemo, useRef, useState, type MouseEvent } from 'react';
import type {
  HallEffectKeyConfig,
  KeyboardLightingState,
  KeymapEntry,
} from '@pulsehid/hid-core';

export type KeyboardBoardMode = 'trigger' | 'keymap' | 'lighting';
export type KeyboardVisualTheme = 'oblivion' | 'silver' | 'obsidian';

export interface HallEffectBoardProps {
  mode: KeyboardBoardMode;
  theme: KeyboardVisualTheme;
  keys: HallEffectKeyConfig[];
  keymapEntries?: KeymapEntry[];
  lighting?: KeyboardLightingState;
  selectedCodes: string[];
  pressedCodes: Set<string>;
  /** Real-time analog travel depth map (keyCode -> mm 0..4.0) from 0xA0 telemetry */
  liveTravelMap?: Record<string, number>;
  onChangeSelection: (codes: string[]) => void;
}

interface MarqueeRect {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

const ACCENT_KEYS = new Set(['Escape', 'Enter']);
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
  'ControlRight',
  'Backspace',
  'Delete',
  'PageUp',
  'PageDown',
  'Insert',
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
  if (actuationMm <= 0.4) return '#38bdf8'; // Ultra-fast esports cyan
  if (actuationMm <= 1.0) return '#60a5fa'; // Fast blue
  if (actuationMm <= 1.8) return '#94a3b8'; // Balanced neutral
  return '#64748b'; // Deep typing
}

/**
 * Custom mechanical-keyboard grade 68-key ANSI board:
 * - Zero horizontal scrollbar (pure responsive 15U flex geometry)
 * - 3 curated industrial keycap colorways (Oblivion / Silver / Obsidian)
 * - Clean alpha/modifier/accent keycap hierarchy + 2.5px bottom depth strip
 * - Mouse click-and-drag translucent marquee box multi-select
 */
export function HallEffectBoard({
  mode,
  theme,
  keys,
  keymapEntries,
  lighting,
  selectedCodes,
  pressedCodes,
  liveTravelMap,
  onChangeSelection,
}: HallEffectBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const keyElemMap = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const draggedRef = useRef(false);

  const rows = useMemo(() => {
    const grouped: HallEffectKeyConfig[][] = [[], [], [], [], []];
    for (const k of keys) {
      grouped[k.row]?.push(k);
    }
    return grouped;
  }, [keys]);

  const keymapByCode = useMemo(() => {
    const map = new Map<string, KeymapEntry>();
    for (const e of keymapEntries ?? []) {
      map.set(e.keyCode, e);
    }
    return map;
  }, [keymapEntries]);

  const handleBoardMouseDown = (ev: MouseEvent<HTMLDivElement>) => {
    if (ev.button !== 0 || mode === 'lighting') return;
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
    setMarquee(null);
  };

  const handleKeyClick = (keyCode: string, ev: MouseEvent) => {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    if (mode === 'keymap') {
      onChangeSelection([keyCode]);
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey) {
      onChangeSelection(
        selectedCodes.includes(keyCode)
          ? selectedCodes.length > 1
            ? selectedCodes.filter((c) => c !== keyCode)
            : selectedCodes
          : [...selectedCodes, keyCode],
      );
    } else {
      onChangeSelection([keyCode]);
    }
  };

  const rgbActive = mode === 'lighting' && lighting && lighting.effectId !== 255 && lighting.brightness > 0;
  const isRainbow = rgbActive && lighting && [1, 2, 5, 6, 7, 8, 10, 18, 21].includes(lighting.effectId);

  return (
    <div
      ref={boardRef}
      className={`kb-chassis kb-theme-${theme}`}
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
              const hue = (kIdx * 24 + rIdx * 36) % 360;
              const baseStripWidthPct = Math.max(
                18,
                Math.min(100, Math.round(((4.0 - k.actuationMm) / 3.9) * 100)),
              );
              const stripWidthPct = hasLiveDepth
                ? Math.max(6, Math.min(100, Math.round((liveMm / 4.0) * 100)))
                : baseStripWidthPct;
              const analogPressPx = hasLiveDepth ? Math.min(3.4, (liveMm / 4.0) * 3.4) : 0;

              return (
                <button
                  key={k.keyCode}
                  ref={(el) => {
                    if (el) keyElemMap.current.set(k.keyCode, el);
                    else keyElemMap.current.delete(k.keyCode);
                  }}
                  type="button"
                  className={`kb-key role-${role} ${isSelected ? 'selected' : ''} ${km?.isModified && mode === 'keymap' ? 'km-modified' : ''} ${!hasLiveDepth && isPressed ? 'pressed' : ''} ${hasLiveDepth ? 'live-analog' : ''} ${liveTriggered ? 'live-triggered' : ''}`}
                  style={{
                    flex: `${k.widthU} 1 0%`,
                    ...(hasLiveDepth
                      ? {
                          transform: `translateY(${analogPressPx.toFixed(2)}px)`,
                        }
                      : {}),
                    ...(rgbActive
                      ? {
                          boxShadow: isRainbow
                            ? `0 2px 0 rgba(0,0,0,0.38), 0 0 12px hsla(${hue}, 90%, 58%, ${(lighting!.brightness / 100) * 0.42}), inset 0 -2px 0 hsla(${hue}, 90%, 62%, 0.85)`
                            : `0 2px 0 rgba(0,0,0,0.38), 0 0 12px color-mix(in srgb, ${lighting!.colorHex} ${Math.round(lighting!.brightness * 0.55)}%, transparent), inset 0 -2px 0 ${lighting!.colorHex}`,
                        }
                      : {}),
                  }}
                  onClick={(ev) => handleKeyClick(k.keyCode, ev)}
                >
                  <span className="kb-cap-top">
                    <span className="kb-label">{k.label}</span>
                    {mode === 'trigger' && k.rapidTriggerEnabled && (
                      <span className="kb-rt-dot" title="Rapid Trigger 已开启" />
                    )}
                    {mode === 'keymap' && km?.isModified && <span className="kb-mod-dot" />}
                  </span>

                  <span className="kb-cap-bottom">
                    {mode === 'trigger' && (
                      <span className={`kb-val ${hasLiveDepth ? 'live-num' : ''}`}>
                        {hasLiveDepth ? liveMm.toFixed(1) : k.actuationMm.toFixed(1)}
                      </span>
                    )}
                    {mode === 'keymap' && (
                      <span className="kb-val km-tag">{km?.displayLabel ?? k.label}</span>
                    )}
                    {mode === 'lighting' && (
                      <span className="kb-val">{lighting?.effectId === 255 ? 'OFF' : '●'}</span>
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
