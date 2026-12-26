import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useI18n } from '../../i18n/index.js';

export interface MagneticSwitchSvgProps {
  keyLabel: string;
  actuationMm: number;
  rapidTriggerEnabled: boolean;
  rtPressMm: number;
  rtReleaseMm: number;
  topDeadZoneMm: number;
  bottomDeadZoneMm: number;
  isPressed: boolean;
  /** Live hardware analog travel depth in mm (0.00 - 4.00) when 0xA0 telemetry is active; null otherwise. */
  liveTravelMm: number | null;
  liveTrackingActive: boolean;
  liveTrackingSupported: boolean;
  followPressedKey: boolean;
  readOnly?: boolean;
  onToggleLiveTracking?: (enabled: boolean) => void;
  onToggleFollowPressedKey?: () => void;
  onChangeActuationMm?: (nextMm: number) => void;
}

const TRAVEL_TOP_Y = 58;
const TRAVEL_BOTTOM_Y = 178; // 120px = 4.00mm (30px per mm)
const TRAVEL_SPAN = TRAVEL_BOTTOM_Y - TRAVEL_TOP_Y;

function mmToY(mm: number): number {
  return TRAVEL_TOP_Y + (Math.max(0, Math.min(4.0, mm)) / 4.0) * TRAVEL_SPAN;
}

function yToMm(y: number): number {
  const ratio = (y - TRAVEL_TOP_Y) / TRAVEL_SPAN;
  const raw = Math.max(0.1, Math.min(4.0, ratio * 4.0));
  return Math.round(raw * 20) / 20; // snap to 0.05mm
}

/**
 * Generates a realistic metallic helical compression spring SVG path whose coil spacing
 * physically compresses as the stem moves down toward the bottom housing.
 */
function buildHelicalSpringPath(
  cx: number,
  topY: number,
  bottomY: number,
  coils = 7,
  halfWidth = 11.5,
): string {
  const h = Math.max(14, bottomY - topY);
  const step = h / (coils * 2);
  let d = `M ${cx - halfWidth * 0.7} ${topY.toFixed(1)} L ${cx + halfWidth * 0.7} ${topY.toFixed(1)}`;
  for (let i = 0; i < coils; i++) {
    const yMid = topY + (i * 2 + 1) * step;
    const yEnd = topY + (i * 2 + 2) * step;
    d += ` L ${cx - halfWidth} ${yMid.toFixed(1)} L ${cx + halfWidth} ${yEnd.toFixed(1)}`;
  }
  d += ` L ${cx - halfWidth * 0.7} ${bottomY.toFixed(1)}`;
  return d;
}

interface RtTrackerState {
  active: boolean;
  everActuated: boolean;
  peakMm: number;
  valleyMm: number;
  dynamicLineMm: number | null;
}

/**
 * Precision industrial Hall-Effect magnetic switch cutaway:
 * - True 1:1 finger tracking driven by hardware 0xA0 live analog travel telemetry (0.00-4.00mm)
 * - Live dynamic Rapid Trigger trigger/reset line tracking
 * - Real compressing 7-coil helical steel spring + theme-aware Light/Dark materials
 * - Directly draggable 0.00-4.00mm vertical actuation ruler
 */
export function MagneticSwitchSvg({
  keyLabel,
  actuationMm,
  rapidTriggerEnabled,
  rtPressMm,
  rtReleaseMm,
  topDeadZoneMm,
  bottomDeadZoneMm,
  isPressed,
  liveTravelMm,
  liveTrackingActive,
  liveTrackingSupported,
  followPressedKey,
  readOnly,
  onToggleLiveTracking,
  onToggleFollowPressedKey,
  onChangeActuationMm,
}: MagneticSwitchSvgProps) {
  const { pick } = useI18n();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [manualPress, setManualPress] = useState(false);
  const [draggingHandle, setDraggingHandle] = useState(false);
  const [smoothedTravelMm, setSmoothedTravelMm] = useState(0);
  const [peakHold, setPeakHold] = useState<{ mm: number; opacity: number }>({ mm: 0, opacity: 0 });

  const targetMmRef = useRef(0);
  const currentMmRef = useRef(0);
  const peakMmRef = useRef(0);
  const peakTimestampRef = useRef(0);

  // Track dynamic Rapid Trigger activation / reset thresholds in real time
  const rtStateRef = useRef<RtTrackerState>({
    active: false,
    everActuated: false,
    peakMm: 0,
    valleyMm: 0,
    dynamicLineMm: null,
  });

  // Reset RT tracker & peak hold when switching focused key or turning RT off
  useEffect(() => {
    rtStateRef.current = {
      active: false,
      everActuated: false,
      peakMm: 0,
      valleyMm: 0,
      dynamicLineMm: null,
    };
    peakMmRef.current = 0;
    peakTimestampRef.current = 0;
    setPeakHold({ mm: 0, opacity: 0 });
  }, [keyLabel, rapidTriggerEnabled, actuationMm]);

  const useHardwareAnalog = liveTrackingActive && liveTravelMm !== null && !manualPress;
  const rawTargetMm = useHardwareAnalog
    ? Math.max(0, Math.min(4.0, liveTravelMm ?? 0))
    : manualPress || isPressed
      ? 3.5
      : 0;
  targetMmRef.current = rawTargetMm;

  // Frame-rate-independent taut heavy-linear spring damping + 650ms Peak-Hold ghost marker:
  // - Firm, deliberate press tracking (k=18) filters micro-tremor without feeling sluggish
  // - Crisp, taut rebound (k=22) snaps cleanly back to 0.00mm with zero floaty drag
  // - Peak-hold ghost line triggers only on genuine presses (>= 0.45mm), holds 650ms then fades
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const target = targetMmRef.current;
      let cur = currentMmRef.current;
      const diff = target - cur;
      const rate = diff >= 0 ? 18 : 22;
      if (Math.abs(diff) < 0.015 || (target === 0 && cur < 0.04)) {
        cur = target;
      } else {
        cur = cur + diff * (1 - Math.exp(-dt * rate));
      }
      currentMmRef.current = cur;
      setSmoothedTravelMm(cur);

      // Update peak-hold ghost line (only on deliberate presses >= 0.45mm; holds 650ms, fades 300ms)
      if (cur >= 0.45 && cur >= peakMmRef.current) {
        peakMmRef.current = cur;
        peakTimestampRef.current = now;
        setPeakHold({ mm: cur, opacity: 1 });
      } else if (peakMmRef.current > 0) {
        const elapsed = now - peakTimestampRef.current;
        if (elapsed <= 650) {
          setPeakHold({ mm: peakMmRef.current, opacity: 1 });
        } else if (elapsed <= 950) {
          const fade = 1 - (elapsed - 650) / 300;
          setPeakHold({ mm: peakMmRef.current, opacity: Math.max(0, fade) });
        } else {
          peakMmRef.current = 0;
          setPeakHold({ mm: 0, opacity: 0 });
        }
      }

      const stillMoving = Math.abs(target - cur) >= 0.015;
      const peakActive = peakMmRef.current > 0;
      if (stillMoving || peakActive) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [rawTargetMm]);

  const displayTravelMm = smoothedTravelMm;

  // Evaluate real-time trigger state (including dynamic Rapid Trigger reset/re-trigger)
  let triggered = displayTravelMm >= actuationMm;
  let rtDynamicLineMm: number | null = null;
  if (rapidTriggerEnabled) {
    const rt = rtStateRef.current;
    const topDz = Math.max(0.05, topDeadZoneMm);
    const botLimit = Math.max(actuationMm, 4.0 - bottomDeadZoneMm);

    if (displayTravelMm <= topDz) {
      rt.active = false;
      rt.everActuated = false;
      rt.peakMm = 0;
      rt.valleyMm = displayTravelMm;
      rt.dynamicLineMm = null;
    } else if (!rt.everActuated) {
      if (displayTravelMm >= actuationMm) {
        rt.everActuated = true;
        rt.active = true;
        rt.peakMm = displayTravelMm;
        rt.dynamicLineMm = Math.max(topDz, rt.peakMm - rtReleaseMm);
      }
    } else if (rt.active) {
      if (displayTravelMm > rt.peakMm) rt.peakMm = Math.min(botLimit, displayTravelMm);
      const resetPoint = Math.max(topDz, rt.peakMm - rtReleaseMm);
      rt.dynamicLineMm = resetPoint;
      if (displayTravelMm <= resetPoint) {
        rt.active = false;
        rt.valleyMm = displayTravelMm;
        rt.dynamicLineMm = Math.min(botLimit, rt.valleyMm + rtPressMm);
      }
    } else {
      if (displayTravelMm < rt.valleyMm) rt.valleyMm = displayTravelMm;
      const retriggerPoint = Math.min(botLimit, rt.valleyMm + rtPressMm);
      rt.dynamicLineMm = retriggerPoint;
      if (displayTravelMm >= retriggerPoint) {
        rt.active = true;
        rt.peakMm = displayTravelMm;
        rt.dynamicLineMm = Math.max(topDz, rt.peakMm - rtReleaseMm);
      }
    }
    triggered = rt.active;
    rtDynamicLineMm = rt.dynamicLineMm;
  }

  const travelPx = (displayTravelMm / 4.0) * (TRAVEL_SPAN - 14);
  const actuationY = mmToY(actuationMm);
  const livePointerY = mmToY(displayTravelMm);
  const topDzH = (Math.max(0, Math.min(1.0, topDeadZoneMm)) / 4.0) * TRAVEL_SPAN;
  const bottomDzH = (Math.max(0, Math.min(1.0, bottomDeadZoneMm)) / 4.0) * TRAVEL_SPAN;
  const rtBandH = Math.max(8, ((rtPressMm + rtReleaseMm) / 4.0) * TRAVEL_SPAN);

  // Spring sits between moving stem collar and fixed bottom housing floor
  const springTopY = 92 + travelPx * 0.88;
  const springBottomY = 194;
  const springPath = buildHelicalSpringPath(132, springTopY, springBottomY, 7, 11.5);

  const handleRulerPointerDown = (ev: PointerEvent<SVGGElement>) => {
    if (readOnly || !onChangeActuationMm || !svgRef.current) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    setDraggingHandle(true);
    updateActuationFromClientY(ev.clientY);
  };

  const handleRulerPointerMove = (ev: PointerEvent<SVGGElement>) => {
    if (!draggingHandle) return;
    updateActuationFromClientY(ev.clientY);
  };

  const handleRulerPointerUp = (ev: PointerEvent<SVGGElement>) => {
    if (!draggingHandle) return;
    ev.currentTarget.releasePointerCapture(ev.pointerId);
    setDraggingHandle(false);
  };

  const updateActuationFromClientY = (clientY: number) => {
    if (!svgRef.current || !onChangeActuationMm) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgY = ((clientY - rect.top) / rect.height) * 260;
    onChangeActuationMm(yToMm(svgY));
  };

  return (
    <div className="switch-viz-card">
      <div className="switch-viz-header">
        <div style={{ minWidth: 0 }}>
          <div className="switch-viz-title-row">
            <strong style={{ fontSize: 13.5 }}>
              {pick(`精密磁轴剖面 · [${keyLabel}]`, `Hall-Effect Switch Cutaway · [${keyLabel}]`)}
            </strong>
            <span
              className={`live-status-chip ${liveTrackingActive ? 'on' : ''}`}
              title={
                liveTrackingActive
                  ? pick(
                      '硬件 0xA0 实时模拟行程遥测运行中（1:1 跟随手指深度）',
                      'Hardware 0xA0 live analog travel telemetry active (1:1 finger tracking)',
                    )
                  : pick('当前为按键事件模拟模式', 'Keyboard event simulation preview')
              }
            >
              <span className="live-chip-dot" />
              {liveTrackingActive
                ? pick('硬件 1:1 跟手', 'Live 1:1 Sensor')
                : pick('模拟预览', 'Simulated')}
            </span>
          </div>
          <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
            {pick(
              '拖动右侧琥珀标尺调触发点，或轻按实体键实时观察弹簧与霍尔深度',
              'Drag the amber ruler handle to adjust actuation, or press the key to inspect live travel',
            )}
          </div>
        </div>

        <div className="switch-viz-actions">
          {liveTrackingSupported && onToggleLiveTracking && (
            <button
              type="button"
              className={`pill compact ${liveTrackingActive ? 'active' : ''}`}
              disabled={readOnly}
              title={
                readOnly
                  ? pick('只读保护已开启，无法临时开启硬件遥测位', 'Read-Only mode prevents enabling live hardware telemetry')
                  : pick('开启/关闭硬件实时模拟行程遥测', 'Toggle hardware 0xA0 analog travel stream')
              }
              onClick={() => onToggleLiveTracking(!liveTrackingActive)}
            >
              {liveTrackingActive ? pick('停止追踪', 'Stop Live') : pick('开启跟手', 'Start Live')}
            </button>
          )}
          {onToggleFollowPressedKey && (
            <button
              type="button"
              className={`pill compact ${!followPressedKey ? 'active' : ''}`}
              title={
                followPressedKey
                  ? pick('当前自动跟随任意按下的实体键，点击可锁定单键', 'Auto-follows any pressed key; click to lock current key')
                  : pick('已锁定当前选中键，点击恢复自动跟随', 'Locked to selected key; click to resume auto-follow')
              }
              onClick={onToggleFollowPressedKey}
            >
              {followPressedKey ? pick('跟随按键', 'Follow Key') : pick('📌 已锁定', '📌 Locked')}
            </button>
          )}
          <button
            type="button"
            className={`pill compact ${manualPress || triggered ? 'active' : ''}`}
            onPointerDown={() => setManualPress(true)}
            onPointerUp={() => setManualPress(false)}
            onPointerLeave={() => setManualPress(false)}
          >
            {triggered ? pick('⚡ 已触发', '⚡ Triggered') : pick('按住试按', 'Hold to Test')}
          </button>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 400 260"
        className="switch-svg"
        role="img"
        aria-label="Precision industrial Hall-Effect magnetic switch cutaway"
      >
        <defs>
          {/* Polycarbonate upper housing frosted glass gradient */}
          <linearGradient id="pcUpper" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--svg-pc-top-1)" stopOpacity="0.92" />
            <stop offset="48%" stopColor="var(--svg-pc-top-2)" stopOpacity="0.78" />
            <stop offset="100%" stopColor="var(--svg-pc-top-3)" stopOpacity="0.95" />
          </linearGradient>

          {/* Lower switch base housing */}
          <linearGradient id="pcLower" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--svg-pc-bot-1)" />
            <stop offset="100%" stopColor="var(--svg-pc-bot-2)" />
          </linearGradient>

          {/* Jade / Ice-Teal box stem */}
          <linearGradient id="jadeStem" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#14b8a6" />
            <stop offset="50%" stopColor="#5eead4" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>

          {/* Brushed neodymium magnet */}
          <linearGradient id="magSilver" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="45%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
          <linearGradient id="magSouth" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#dc2626" />
            <stop offset="50%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#b91c1c" />
          </linearGradient>

          {/* Sculpted PBT Keycap crown */}
          <linearGradient id="pbtCrown" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--svg-cap-1)" />
            <stop offset="100%" stopColor="var(--svg-cap-2)" />
          </linearGradient>

          {/* Metallic spring wire */}
          <linearGradient id="steelWire" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--svg-spring-1)" />
            <stop offset="50%" stopColor="var(--svg-spring-2)" />
            <stop offset="100%" stopColor="var(--svg-spring-1)" />
          </linearGradient>

          {/* Hall sensor activation radial glow */}
          <radialGradient id="hallPulse" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#30d158" stopOpacity="0.82" />
            <stop offset="60%" stopColor="#0a84ff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#0a84ff" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Technical chamber backdrop */}
        <rect
          x="14"
          y="10"
          width="232"
          height="238"
          rx="14"
          fill="var(--svg-stage-bg)"
          stroke="var(--svg-stage-border)"
        />

        {/* Lower Switch Housing (Mounted onto PCB) */}
        <path
          d="M 52 132 L 212 132 L 204 202 L 60 202 Z"
          fill="url(#pcLower)"
          stroke="var(--svg-housing-stroke)"
          strokeWidth="1.35"
        />
        {/* Internal bottom guide cylinder */}
        <rect
          x="108"
          y="136"
          width="48"
          height="62"
          rx="4"
          fill="var(--svg-cavity-bg)"
          stroke="var(--svg-cavity-stroke)"
          strokeWidth="1"
        />

        {/* Upper Polycarbonate Housing */}
        <path
          d="M 66 72 L 198 72 L 214 132 L 50 132 Z"
          fill="url(#pcUpper)"
          stroke="var(--svg-housing-stroke-strong)"
          strokeWidth="1.35"
        />
        {/* Side snap-fit mounting tabs */}
        <rect
          x="44"
          y="126"
          width="12"
          height="10"
          rx="2"
          fill="var(--svg-pc-bot-1)"
          stroke="var(--svg-housing-stroke-strong)"
          strokeWidth="0.9"
        />
        <rect
          x="208"
          y="126"
          width="12"
          height="10"
          rx="2"
          fill="var(--svg-pc-bot-1)"
          stroke="var(--svg-housing-stroke-strong)"
          strokeWidth="0.9"
        />

        {/* Real Compressing Helical Steel Spring */}
        <path
          d={springPath}
          fill="none"
          stroke="url(#steelWire)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Moving Assembly: PBT Keycap + Dustproof Box Cross Stem + Neodymium Magnet */}
        <g style={{ transform: `translateY(${travelPx.toFixed(1)}px)` }}>
          {/* Sculpted PBT Keycap Top */}
          <path
            d="M 78 16 L 186 16 L 194 38 L 70 38 Z"
            fill="url(#pbtCrown)"
            stroke="var(--svg-cap-stroke)"
            strokeWidth="1.2"
          />
          <ellipse cx="132" cy="19" rx="40" ry="3.5" fill="var(--svg-specular)" />
          <text x="132" y="31" textAnchor="middle" fill="var(--svg-cap-text)" fontSize="10.5" fontWeight="700">
            {keyLabel}
          </text>

          {/* Dustproof Box Stem + Cross Plunger */}
          <rect x="112" y="38" width="40" height="18" rx="3" fill="url(#jadeStem)" stroke="#0f766e" strokeWidth="1" />
          <rect x="122" y="56" width="20" height="44" rx="3" fill="url(#jadeStem)" />
          <line x1="132" y1="41" x2="132" y2="53" stroke="#ecfeff" strokeWidth="2.2" />
          <line x1="126" y1="47" x2="138" y2="47" stroke="#ecfeff" strokeWidth="2.2" />

          {/* Brushed Neodymium Permanent Magnet (N/S) */}
          <rect x="119" y="98" width="26" height="9" rx="1.5" fill="url(#magSilver)" />
          <rect x="119" y="107" width="26" height="8" rx="1.5" fill="url(#magSouth)" />

          {/* Concentric Magnetic Flux Arcs */}
          <path
            d="M 116 118 Q 132 128 148 118"
            fill="none"
            stroke={triggered ? 'var(--green)' : 'var(--accent)'}
            strokeWidth="1.3"
            opacity={triggered ? 0.92 : 0.45}
          />
          <path
            d="M 111 124 Q 132 138 153 124"
            fill="none"
            stroke={triggered ? 'var(--green)' : 'var(--accent)'}
            strokeWidth="1"
            strokeDasharray="3 2"
            opacity={triggered ? 0.78 : 0.25}
          />
        </g>

        {/* Glass Specular Reflection Streak on Front of Upper Housing */}
        <path
          d="M 76 76 L 94 76 L 78 128 L 62 128 Z"
          fill="var(--svg-specular)"
          pointerEvents="none"
        />

        {/* Hall Sensor Trigger Radial Glow */}
        <ellipse
          cx="132"
          cy="210"
          rx="54"
          ry="22"
          fill="url(#hallPulse)"
          opacity={triggered ? 0.95 : 0.14}
        />

        {/* Matte PCB Substrate with Gold Contact Pads & Hall Sensor IC */}
        <rect
          x="34"
          y="204"
          width="196"
          height="16"
          rx="3"
          fill="var(--svg-pcb-bg)"
          stroke="var(--svg-pcb-stroke)"
          strokeWidth="1.2"
        />
        <rect x="108" y="206" width="8" height="4" rx="1" fill="#eab308" />
        <rect x="148" y="206" width="8" height="4" rx="1" fill="#eab308" />
        <rect
          x="118"
          y="200"
          width="28"
          height="10"
          rx="2"
          fill={triggered ? 'var(--green)' : 'var(--svg-ic-idle)'}
          stroke={triggered ? '#6ee7b7' : 'var(--svg-housing-stroke-strong)'}
          strokeWidth="1.1"
        />
        <text
          x="132"
          y="235"
          textAnchor="middle"
          fill={triggered ? 'var(--green)' : 'var(--muted)'}
          fontSize="9.5"
          fontWeight="600"
        >
          {triggered ? '● HALL SENSOR ACTIVE' : 'HALL-EFFECT IC · 0.01MM'}
        </text>

        {/* ==================== RIGHT SIDE: INTERACTIVE ENGINEERING RULER ==================== */}
        <g>
          {/* Ruler track backdrop */}
          <rect
            x="266"
            y={TRAVEL_TOP_Y}
            width="26"
            height={TRAVEL_SPAN}
            rx="6"
            fill="var(--svg-ruler-bg)"
            stroke="var(--svg-stage-border)"
          />

          {/* Top & Bottom Dead Zones */}
          {topDzH > 0 && (
            <rect x="267" y={TRAVEL_TOP_Y + 1} width="24" height={topDzH} rx="4" fill="rgba(245,158,11,0.22)" />
          )}
          {bottomDzH > 0 && (
            <rect
              x="267"
              y={TRAVEL_BOTTOM_Y - bottomDzH - 1}
              width="24"
              height={bottomDzH}
              rx="4"
              fill="rgba(245,158,11,0.22)"
            />
          )}

          {/* Rapid Trigger dynamic band */}
          {rapidTriggerEnabled && (
            <rect
              x="268"
              y={Math.min(
                TRAVEL_BOTTOM_Y - rtBandH - 2,
                Math.max(
                  TRAVEL_TOP_Y + 2,
                  (rtDynamicLineMm !== null ? mmToY(rtDynamicLineMm) : actuationY) - rtBandH / 2,
                ),
              )}
              width="22"
              height={rtBandH}
              rx="3"
              fill="rgba(48, 209, 88, 0.24)"
              stroke="rgba(48, 209, 88, 0.72)"
              strokeWidth="0.9"
            />
          )}

          {/* Live analog travel progress bar inside ruler */}
          <rect
            x="275"
            y={TRAVEL_TOP_Y + 2}
            width="8"
            height={Math.max(2, (displayTravelMm / 4.0) * (TRAVEL_SPAN - 4))}
            rx="4"
            fill={triggered ? 'var(--green)' : 'var(--accent)'}
          />

          {/* Live finger depth needle on ruler */}
          {displayTravelMm > 0.03 && (
            <circle
              cx="279"
              cy={Math.min(TRAVEL_BOTTOM_Y - 2, Math.max(TRAVEL_TOP_Y + 2, livePointerY))}
              r="4.5"
              fill={triggered ? 'var(--green)' : 'var(--accent)'}
              stroke="var(--panel)"
              strokeWidth="1.5"
            />
          )}

          {/* 650ms Peak-Hold Ghost Indicator on ruler */}
          {peakHold.opacity > 0.02 && peakHold.mm > 0.2 && (
            <g opacity={peakHold.opacity * 0.9} pointerEvents="none">
              <line
                x1="264"
                y1={mmToY(peakHold.mm)}
                x2="294"
                y2={mmToY(peakHold.mm)}
                stroke="var(--accent)"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle cx="294" cy={mmToY(peakHold.mm)} r="2.2" fill="var(--accent)" />
            </g>
          )}

          {/* Dynamic RT reset / re-trigger threshold line */}
          {rapidTriggerEnabled && rtDynamicLineMm !== null && (
            <line
              x1="264"
              y1={mmToY(rtDynamicLineMm)}
              x2="294"
              y2={mmToY(rtDynamicLineMm)}
              stroke={triggered ? '#30d158' : '#0a84ff'}
              strokeWidth="1.8"
            />
          )}

          {/* Precision mm ticks */}
          {[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((mm) => {
            const y = mmToY(mm);
            const major = mm % 1 === 0;
            return (
              <g key={mm}>
                <line
                  x1={major ? 255 : 260}
                  y1={y}
                  x2="265"
                  y2={y}
                  stroke={major ? 'var(--muted)' : 'var(--svg-tick-minor)'}
                  strokeWidth={major ? 1.2 : 0.8}
                />
                {major && (
                  <text x="252" y={y + 3} textAnchor="end" fill="var(--muted)" fontSize="8.5">
                    {mm}.0
                  </text>
                )}
              </g>
            );
          })}

          {/* Horizontal dashed actuation reference line extending into switch cutaway */}
          <line
            x1="56"
            y1={actuationY}
            x2="294"
            y2={actuationY}
            stroke={triggered ? 'var(--green)' : 'var(--amber)'}
            strokeWidth="1.5"
            strokeDasharray="4 3"
            opacity="0.88"
          />

          {/* Directly Draggable Actuation Handle Pill */}
          <g
            style={{ cursor: readOnly ? 'default' : 'ns-resize' }}
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            onPointerUp={handleRulerPointerUp}
          >
            <rect
              x="296"
              y={actuationY - 12}
              width="94"
              height="24"
              rx="8"
              fill={
                draggingHandle
                  ? 'var(--amber)'
                  : triggered
                    ? 'var(--svg-pill-trig-bg)'
                    : 'var(--svg-pill-bg)'
              }
              stroke={draggingHandle ? '#fde68a' : triggered ? 'var(--green)' : 'var(--amber)'}
              strokeWidth="1.4"
            />
            <text
              x="343"
              y={actuationY + 3.5}
              textAnchor="middle"
              fill={draggingHandle ? '#111827' : 'var(--text)'}
              fontSize="10.5"
              fontWeight="700"
            >
              ↕ {actuationMm.toFixed(2)} mm
            </text>
          </g>

          {/* Compact Telemetry Readouts */}
          <text x="266" y="32" fill="var(--muted)" fontSize="9.5" fontWeight="600">
            {pick('实时行程', 'LIVE TRAVEL')}
          </text>
          <text
            x="266"
            y="48"
            fill={triggered ? 'var(--green)' : 'var(--text)'}
            fontSize="14"
            fontWeight="700"
          >
            {displayTravelMm.toFixed(2)} mm
          </text>

          {peakHold.opacity > 0.02 && peakHold.mm > 0.2 && (
            <g opacity={peakHold.opacity} pointerEvents="none">
              <text x="336" y="32" fill="var(--muted)" fontSize="9" fontWeight="600">
                {pick('峰值深度', 'PEAK')}
              </text>
              <text x="336" y="48" fill="var(--accent-text)" fontSize="12.5" fontWeight="700">
                {peakHold.mm.toFixed(2)} mm
              </text>
            </g>
          )}

          <text x="266" y="205" fill="var(--text-secondary)" fontSize="9">
            {rapidTriggerEnabled
              ? pick(`RT 灵敏度 ±${rtPressMm.toFixed(2)}mm`, `RT ±${rtPressMm.toFixed(2)}mm`)
              : pick('Rapid Trigger 关闭', 'Rapid Trigger Off')}
          </text>
          <text x="266" y="220" fill="var(--muted)" fontSize="9">
            {pick('死区', 'DZ')} {topDeadZoneMm.toFixed(2)} / {bottomDeadZoneMm.toFixed(2)}mm
          </text>
        </g>
      </svg>
    </div>
  );
}
