import type { MouseButtonMapping } from '@pulsehid/hid-core';
import { useI18n } from '../../i18n/index.js';
import { localizeMouseButtonMappingLabel, localizeMouseButtonName } from '../../i18n/catalog-l10n.js';

export interface MouseVisualizerSvgProps {
  buttons: MouseButtonMapping[];
  selectedIndex: number;
  activeDpiColorHex: string;
  activeDpiValue: number;
  onSelectButton: (index: number) => void;
}

/**
 * 100% original minimal-tech vector top-down interactive mouse visualizer.
 * Theme-aware for both macOS Light and Dark appearances.
 */
export function MouseVisualizerSvg({
  buttons,
  selectedIndex,
  activeDpiColorHex,
  activeDpiValue,
  onSelectButton,
}: MouseVisualizerSvgProps) {
  const { locale, pick } = useI18n();
  const isSel = (idx: number) => selectedIndex === idx;
  const selBtn = buttons[selectedIndex];
  const selName = localizeMouseButtonName(selectedIndex, selBtn?.name ?? '', locale);
  const selLabel = localizeMouseButtonMappingLabel(selBtn, locale);

  return (
    <div className="mouse-viz-wrap">
      <svg
        viewBox="0 0 320 380"
        className="mouse-svg"
        role="img"
        aria-label="Interactive 6-button mouse visualizer"
      >
        <defs>
          <radialGradient id="mouseShellGrad" cx="50%" cy="32%" r="68%">
            <stop offset="0%" stopColor="var(--svg-mouse-shell-1)" />
            <stop offset="100%" stopColor="var(--svg-mouse-shell-2)" />
          </radialGradient>
          <filter id="dpiGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle ambient aura under mouse */}
        <ellipse
          cx="160"
          cy="195"
          rx="84"
          ry="138"
          fill={activeDpiColorHex}
          opacity="0.1"
          filter="url(#dpiGlow)"
        />

        {/* Mouse main body silhouette */}
        <path
          d="M 160 36 C 218 36 244 76 242 154 C 240 218 244 268 230 308 C 216 342 192 354 160 354 C 128 354 104 342 90 308 C 76 268 80 218 78 154 C 76 76 102 36 160 36 Z"
          fill="url(#mouseShellGrad)"
          stroke="var(--svg-mouse-stroke)"
          strokeWidth="1.8"
        />

        {/* Button 0: Left Click */}
        <path
          d="M 157 40 C 110 41 84 74 82 148 L 143 148 L 143 88 C 143 72 150 64 157 64 Z"
          className={`mouse-hotspot ${isSel(0) ? 'active' : ''}`}
          onClick={() => onSelectButton(0)}
        />

        {/* Button 1: Right Click */}
        <path
          d="M 163 40 C 210 41 236 74 238 148 L 177 148 L 177 88 C 177 72 170 64 163 64 Z"
          className={`mouse-hotspot ${isSel(1) ? 'active' : ''}`}
          onClick={() => onSelectButton(1)}
        />

        {/* Center spine separator */}
        <line x1="82" y1="152" x2="238" y2="152" stroke="var(--svg-mouse-stroke)" strokeWidth="1.1" opacity="0.7" />

        {/* Button 2: Scroll Wheel / Middle Click with live DPI color ring */}
        <rect
          x="147"
          y="74"
          width="26"
          height="56"
          rx="12"
          className={`mouse-hotspot wheel ${isSel(2) ? 'active' : ''}`}
          style={{ stroke: activeDpiColorHex }}
          filter="url(#dpiGlow)"
          onClick={() => onSelectButton(2)}
        />
        <line x1="160" y1="84" x2="160" y2="120" stroke={activeDpiColorHex} strokeWidth="2.5" strokeDasharray="3 4" />

        {/* Button 4: Side Forward (upper left side) */}
        <rect
          x="70"
          y="158"
          width="11"
          height="42"
          rx="5"
          className={`mouse-hotspot side ${isSel(4) ? 'active' : ''}`}
          onClick={() => onSelectButton(4)}
        />

        {/* Button 3: Side Back (lower left side) */}
        <rect
          x="70"
          y="208"
          width="11"
          height="42"
          rx="5"
          className={`mouse-hotspot side ${isSel(3) ? 'active' : ''}`}
          onClick={() => onSelectButton(3)}
        />

        {/* Button 5: DPI / Center auxiliary button */}
        <rect
          x="151"
          y="162"
          width="18"
          height="24"
          rx="6"
          className={`mouse-hotspot ${isSel(5) ? 'active' : ''}`}
          onClick={() => onSelectButton(5)}
        />

        {/* Center geometric emblem & live DPI readout */}
        <circle cx="160" cy="264" r="22" fill="none" stroke={activeDpiColorHex} strokeWidth="1.5" opacity="0.55" />
        <text x="160" y="261" textAnchor="middle" fill="var(--text)" fontSize="11" fontWeight="700">
          {activeDpiValue}
        </text>
        <text x="160" y="274" textAnchor="middle" fill="var(--muted)" fontSize="8">
          DPI
        </text>

        {/* Callout badges */}
        <g className="callout-badge" onClick={() => onSelectButton(0)}>
          <line x1="112" y1="88" x2="54" y2="62" stroke={isSel(0) ? 'var(--accent)' : 'var(--svg-callout-line)'} strokeWidth="1.2" />
          <circle cx="112" cy="88" r="3.5" fill={isSel(0) ? 'var(--accent)' : 'var(--text-secondary)'} />
          <text x="10" y="56" fill={isSel(0) ? 'var(--accent-text)' : 'var(--text-secondary)'} fontSize="10" fontWeight={isSel(0) ? '600' : '500'}>
            {pick('1·左键', '1·Left')}
          </text>
        </g>

        <g className="callout-badge" onClick={() => onSelectButton(1)}>
          <line x1="208" y1="88" x2="264" y2="62" stroke={isSel(1) ? 'var(--accent)' : 'var(--svg-callout-line)'} strokeWidth="1.2" />
          <circle cx="208" cy="88" r="3.5" fill={isSel(1) ? 'var(--accent)' : 'var(--text-secondary)'} />
          <text x="268" y="56" fill={isSel(1) ? 'var(--accent-text)' : 'var(--text-secondary)'} fontSize="10" fontWeight={isSel(1) ? '600' : '500'}>
            {pick('2·右键', '2·Right')}
          </text>
        </g>

        <g className="callout-badge" onClick={() => onSelectButton(2)}>
          <line x1="173" y1="102" x2="256" y2="112" stroke={isSel(2) ? 'var(--accent)' : 'var(--svg-callout-line)'} strokeWidth="1.2" />
          <circle cx="173" cy="102" r="3.5" fill={isSel(2) ? 'var(--accent)' : 'var(--text-secondary)'} />
          <text x="260" y="116" fill={isSel(2) ? 'var(--accent-text)' : 'var(--text-secondary)'} fontSize="10" fontWeight={isSel(2) ? '600' : '500'}>
            {pick('3·中键', '3·Mid')}
          </text>
        </g>

        <g className="callout-badge" onClick={() => onSelectButton(4)}>
          <line x1="70" y1="178" x2="28" y2="168" stroke={isSel(4) ? 'var(--accent)' : 'var(--svg-callout-line)'} strokeWidth="1.2" />
          <text x="6" y="162" fill={isSel(4) ? 'var(--accent-text)' : 'var(--text-secondary)'} fontSize="10" fontWeight={isSel(4) ? '600' : '500'}>
            {pick('5·前进', '5·Fwd')}
          </text>
        </g>

        <g className="callout-badge" onClick={() => onSelectButton(3)}>
          <line x1="70" y1="228" x2="28" y2="238" stroke={isSel(3) ? 'var(--accent)' : 'var(--svg-callout-line)'} strokeWidth="1.2" />
          <text x="6" y="252" fill={isSel(3) ? 'var(--accent-text)' : 'var(--text-secondary)'} fontSize="10" fontWeight={isSel(3) ? '600' : '500'}>
            {pick('4·后退', '4·Back')}
          </text>
        </g>

        <g className="callout-badge" onClick={() => onSelectButton(5)}>
          <line x1="169" y1="174" x2="256" y2="174" stroke={isSel(5) ? 'var(--accent)' : 'var(--svg-callout-line)'} strokeWidth="1.2" />
          <text x="260" y="178" fill={isSel(5) ? 'var(--accent-text)' : 'var(--text-secondary)'} fontSize="10" fontWeight={isSel(5) ? '600' : '500'}>
            6·DPI
          </text>
        </g>
      </svg>

      <div className="mouse-viz-caption">
        {pick('当前选中：', 'Selected: ')}
        <strong>{selName}</strong> →{' '}
        <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>{selLabel}</span>
      </div>
    </div>
  );
}
