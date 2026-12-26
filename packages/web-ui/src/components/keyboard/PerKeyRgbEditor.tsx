import type {
  HallEffectKeyConfig,
  KeyboardSideLightingState,
} from '@pulsehid/hid-core';
import { KB_SIDE_LIGHTING_EFFECTS } from '@pulsehid/protocols';
import { useI18n } from '../../i18n/index.js';
import { localizeSideLightingEffect } from '../../i18n/catalog-l10n.js';

export interface PerKeyRgbEditorProps {
  keys: HallEffectKeyConfig[];
  paintMode: boolean;
  brushColor: string;
  liveRamPreview: boolean;
  perKeyDirty: boolean;
  supportsSideLight: boolean;
  sideLight?: KeyboardSideLightingState;
  readOnly: boolean;
  busy: boolean;
  onTogglePaintMode: (next: boolean) => void;
  onChangeBrushColor: (hex: string) => void;
  onToggleLiveRamPreview: (next: boolean) => void;
  onApplyZonePreset: (preset: 'fps' | 'moba' | 'macos' | 'rainbow' | 'fill' | 'clear') => void;
  onSavePerKeyRgb: () => void;
  onDiscardPerKeyRgb: () => void;
  onSetSideLighting: (next: KeyboardSideLightingState) => void;
}

const BRUSH_SWATCHES = [
  '#38bdf8',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#ffffff',
  '#000000',
];

export function PerKeyRgbEditor({
  paintMode,
  brushColor,
  liveRamPreview,
  perKeyDirty,
  supportsSideLight,
  sideLight,
  readOnly,
  busy,
  onTogglePaintMode,
  onChangeBrushColor,
  onToggleLiveRamPreview,
  onApplyZonePreset,
  onSavePerKeyRgb,
  onDiscardPerKeyRgb,
  onSetSideLighting,
}: PerKeyRgbEditorProps) {
  const { locale, pick } = useI18n();

  return (
    <div className="grid-2 fade-in" style={{ marginTop: 14 }}>
      {/* Card 1: Per-Key RGB Painter */}
      <section className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>
            {pick('单键自定义 RGB 画板（0x0A/0x0B）', 'Per-Key RGB Painter (0x0A/0x0B)')}
          </h3>
          <button
            type="button"
            className={`btn ${paintMode ? 'primary' : ''}`}
            onClick={() => onTogglePaintMode(!paintMode)}
          >
            {paintMode
              ? pick('🖌 涂色画板进行中（点击退出）', '🖌 Painting Active (Exit)')
              : pick('🖌 进入单键涂色画板', '🖌 Enter Per-Key Painter')}
          </button>
        </div>

        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          {pick(
            <>
              开启涂色画板后，直接在上方键盘图上<strong>单击或按住拖拽连续涂色</strong>；选黑色 <code>#000000</code> 即为橡皮擦关闭单键灯光。
            </>,
            <>
              When enabled, <strong>click or drag across keys</strong> above to paint colors; pick black{' '}
              <code>#000000</code> as an eraser to turn individual LEDs off.
            </>,
          )}
        </p>

        <div className="row" style={{ marginBottom: 10 }}>
          <span className="muted">{pick('画笔颜色', 'Brush Color')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <code>{brushColor.toUpperCase()}</code>
            <input
              type="color"
              value={brushColor}
              onChange={(e) => onChangeBrushColor(e.target.value)}
              style={{ width: 34, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </div>
        </div>

        <div className="swatch-row" style={{ marginBottom: 12 }}>
          {BRUSH_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`color-swatch ${brushColor.toLowerCase() === hex ? 'active' : ''}`}
              style={{
                background: hex,
                border: hex === '#000000' ? '1px dashed var(--text-muted)' : undefined,
              }}
              title={
                hex === '#000000'
                  ? pick('橡皮擦（关闭单键灯光）', 'Eraser (LED Off)')
                  : hex
              }
              onClick={() => onChangeBrushColor(hex)}
            />
          ))}
        </div>

        <div className="quick-chips" style={{ marginBottom: 12 }}>
          <button type="button" className="mini-chip" onClick={() => onApplyZonePreset('fps')}>
            {pick('🎯 FPS 分区高亮', '🎯 FPS Zones')}
          </button>
          <button type="button" className="mini-chip" onClick={() => onApplyZonePreset('moba')}>
            {pick('⚔️ MOBA 技能区', '⚔️ MOBA Skills')}
          </button>
          <button type="button" className="mini-chip" onClick={() => onApplyZonePreset('macos')}>
            {pick('⌘ macOS 开发者区', '⌘ macOS Dev')}
          </button>
          <button type="button" className="mini-chip" onClick={() => onApplyZonePreset('rainbow')}>
            {pick('🌈 彩虹渐变静态图', '🌈 Static Rainbow')}
          </button>
          <button type="button" className="mini-chip" onClick={() => onApplyZonePreset('fill')}>
            {pick('全键填充当前色', 'Fill All Keys')}
          </button>
          <button type="button" className="mini-chip" onClick={() => onApplyZonePreset('clear')}>
            {pick('全键熄灭', 'Clear All')}
          </button>
        </div>

        <label className="toggle-row" style={{ marginBottom: 12 }}>
          <div>
            <strong>{pick('0xDD 零损耗 RAM 实时预览', '0xDD Zero-Wear Live RAM Preview')}</strong>
            <div className="muted" style={{ fontSize: 11 }}>
              {pick(
                '涂色时即时点亮实体键盘 RAM 缓存，不磨损 Flash；确认后点击保存落盘',
                'Streams live colors to volatile keyboard RAM without wearing Flash; click Save when finished',
              )}
            </div>
          </div>
          <input
            type="checkbox"
            checked={liveRamPreview}
            disabled={readOnly}
            onChange={(e) => onToggleLiveRamPreview(e.target.checked)}
          />
        </label>

        <div className="badge-row">
          <button
            type="button"
            className="btn primary"
            disabled={readOnly || busy || !perKeyDirty}
            onClick={onSavePerKeyRgb}
          >
            {pick('保存单键配色并切入自定义光效', 'Save Per-Key RGB & Activate Custom Mode')}
          </button>
          {perKeyDirty && (
            <button type="button" className="btn" disabled={busy} onClick={onDiscardPerKeyRgb}>
              {pick('撤销修改', 'Discard')}
            </button>
          )}
        </div>
      </section>

      {/* Card 2: Side Light-Box Independent Control */}
      <section className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>
            {pick('侧边灯箱独立控制（Light-Box）', 'Side Light-Box Control')}
          </h3>
          <span className="badge">
            {supportsSideLight ? 'bytes 24–31' : pick('当前机型无侧灯', 'No Side Light')}
          </span>
        </div>

        {!supportsSideLight || !sideLight ? (
          <p className="muted" style={{ fontSize: 13 }}>
            {pick(
              '当前连接的键盘型号未配置独立侧边灯箱（例如 Ace 68 V2 等）；支持侧灯的机型（如 Ace 68 Air / GT / Turbo / Ace 75）连接后将自动启用此模块。',
              'This keyboard model does not include an independent side light-box. Models with side lighting (e.g., Ace 68 Air / GT / Turbo / Ace 75) automatically unlock this panel.',
            )}
          </p>
        ) : (
          <div>
            <div className="pill-group" style={{ marginBottom: 12 }}>
              {KB_SIDE_LIGHTING_EFFECTS.map((eff) => (
                <button
                  key={eff.id}
                  type="button"
                  className={`pill ${sideLight.effectId === eff.id ? 'active' : ''}`}
                  disabled={readOnly || busy}
                  onClick={() => onSetSideLighting({ ...sideLight, effectId: eff.id })}
                >
                  {localizeSideLightingEffect(eff.id, eff.name, locale)}
                </button>
              ))}
            </div>

            <div className="row">
              <span className="muted">{pick('侧灯亮度', 'Side Brightness')}</span>
              <strong>{sideLight.brightness}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={readOnly || busy}
              value={sideLight.brightness}
              onChange={(e) =>
                onSetSideLighting({ ...sideLight, brightness: Number(e.target.value) })
              }
              style={{ width: '100%', marginBottom: 12 }}
            />

            <div className="row">
              <span className="muted">{pick('侧灯速度', 'Side Speed')}</span>
              <strong>
                {pick(`档位 ${sideLight.speed + 1} / 5`, `Level ${sideLight.speed + 1} / 5`)}
              </strong>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              disabled={readOnly || busy}
              value={sideLight.speed}
              onChange={(e) =>
                onSetSideLighting({ ...sideLight, speed: Number(e.target.value) })
              }
              style={{ width: '100%', marginBottom: 12 }}
            />

            <div className="row">
              <label style={{ fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  disabled={readOnly || busy}
                  checked={!sideLight.usePresetColor}
                  onChange={(e) =>
                    onSetSideLighting({ ...sideLight, usePresetColor: !e.target.checked })
                  }
                  style={{ marginRight: 6 }}
                />
                {pick('使用自定义侧灯颜色', 'Use Custom Side Color')}
              </label>
              <input
                type="color"
                disabled={readOnly || busy}
                value={sideLight.colorHex}
                onChange={(e) =>
                  onSetSideLighting({
                    ...sideLight,
                    usePresetColor: false,
                    colorHex: e.target.value,
                  })
                }
                style={{ width: 34, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
