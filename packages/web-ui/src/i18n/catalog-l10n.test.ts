import { describe, expect, it } from 'vitest';
import {
  KB_LIGHTING_EFFECTS,
  KB_SIDE_LIGHTING_EFFECTS,
  KEYMAP_QUICK_PRESETS,
  MOUSE_BUTTON_PRESET_GROUPS,
} from '@pulsehid/protocols';
import {
  localizeKeymapPresetLabel,
  localizeLightingEffect,
  localizeMouseButtonName,
  localizeMousePresetLabel,
  localizeSideLightingEffect,
} from './catalog-l10n.js';

const CJK_REGEX = /[\u4e00-\u9fff]/;

describe('i18n protocol catalog localization (zero CJK leak in English)', () => {
  it('translates all 24 RGB lighting effects and 5 side light effects to English without CJK', () => {
    for (const eff of KB_LIGHTING_EFFECTS) {
      const en = localizeLightingEffect(eff.id, eff.name, 'en');
      expect(en.length).toBeGreaterThan(0);
      expect(CJK_REGEX.test(en)).toBe(false);
    }
    for (const eff of KB_SIDE_LIGHTING_EFFECTS) {
      const en = localizeSideLightingEffect(eff.id, eff.name, 'en');
      expect(en.length).toBeGreaterThan(0);
      expect(CJK_REGEX.test(en)).toBe(false);
    }
  });

  it('translates all 6 mouse button names, grouped mouse presets, and custom shortcuts to English', () => {
    for (let i = 0; i < 6; i++) {
      const en = localizeMouseButtonName(i, '', 'en');
      expect(CJK_REGEX.test(en)).toBe(false);
    }
    for (const preset of MOUSE_BUTTON_PRESET_GROUPS) {
      const en = localizeMousePresetLabel(preset.label, 'en');
      expect(CJK_REGEX.test(en)).toBe(false);
    }
    expect(localizeMousePresetLabel('快捷键 (⌘W)', 'en')).toBe('Shortcut (⌘W)');
    expect(localizeMousePresetLabel('侧键 · 后退（默认）', 'en')).toBe('Side · Back (Default)');
  });

  it('translates all 29 keyboard quick remap presets to English without CJK', () => {
    for (const preset of KEYMAP_QUICK_PRESETS) {
      const en = localizeKeymapPresetLabel(preset.label, 'en');
      expect(CJK_REGEX.test(en)).toBe(false);
    }
  });
});
