import type { JointSceneConfig, MouseButtonMapping, VerificationTier } from '@pulsehid/hid-core';
import type { Locale } from './index.js';

const KB_LIGHTING_EFFECT_EN: Readonly<Record<number, string>> = {
  255: 'Lighting Off',
  0: 'Per-Key Custom',
  1: 'Rainbow Cycle',
  2: 'Linear Gradient',
  3: 'Static Color',
  4: 'Breathing',
  5: 'Disco Pulse',
  6: 'Horizontal Wave',
  7: 'Vertical Wave',
  8: 'Center Ripple',
  9: 'Starlight',
  10: 'Radar Spin',
  11: 'Bottom Up',
  12: 'Ping-Pong',
  13: 'Key Ripple',
  14: 'Mono Ripple',
  15: 'Key Trail',
  16: 'Key Fireworks',
  17: 'Key Beam',
  18: 'Diagonal Flow',
  19: 'Laser Rain',
  20: 'Matrix Glow',
  21: 'Fireworks',
  22: 'Triangle Bounce',
};

const KB_SIDE_EFFECT_EN: Readonly<Record<number, string>> = {
  0: 'Flow',
  1: 'Rainbow Cycle',
  2: 'Breathing',
  3: 'Static On',
  4: 'Side Light Off',
};

export function localizeLightingEffect(id: number, zhFallback: string, locale: Locale): string {
  if (locale === 'zh') return zhFallback;
  return KB_LIGHTING_EFFECT_EN[id] ?? zhFallback;
}

export function localizeSideLightingEffect(id: number, zhFallback: string, locale: Locale): string {
  if (locale === 'zh') return zhFallback;
  return KB_SIDE_EFFECT_EN[id] ?? zhFallback;
}

const MOUSE_BUTTON_NAMES_EN = [
  'Left Click',
  'Right Click',
  'Middle Click',
  'Side · Back',
  'Side · Forward',
  'Bottom DPI',
] as const;

export function localizeMouseButtonName(index: number, zhFallback: string, locale: Locale): string {
  if (locale === 'zh') return zhFallback;
  return MOUSE_BUTTON_NAMES_EN[index] ?? `Button ${index + 1}`;
}

const MOUSE_PRESET_LABEL_EN: Readonly<Record<string, string>> = {
  恢复出厂默认: 'Restore Default',
  鼠标左键: 'Left Click',
  鼠标右键: 'Right Click',
  鼠标中键: 'Middle Click',
  浏览器后退: 'Browser Back',
  浏览器前进: 'Browser Forward',
  'DPI 循环切换': 'DPI Cycle',
  禁用此按键: 'Disable Button',
  '调度中心 (⌃↑)': 'Mission Control (⌃↑)',
  '应用窗口 (⌃↓)': 'App Exposé (⌃↓)',
  '左切桌面 (⌃←)': 'Prev Space (⌃←)',
  '右切桌面 (⌃→)': 'Next Space (⌃→)',
  '复制 (⌘C)': 'Copy (⌘C)',
  '粘贴 (⌘V)': 'Paste (⌘V)',
  '关闭标签 (⌘W)': 'Close Tab (⌘W)',
  '区域截图 (⌘⇧4)': 'Screenshot (⌘⇧4)',
  未分配: 'Unassigned',
};

export function localizeMousePresetLabel(zhLabel: string, locale: Locale): string {
  if (locale === 'zh') return zhLabel;
  if (MOUSE_PRESET_LABEL_EN[zhLabel]) return MOUSE_PRESET_LABEL_EN[zhLabel]!;
  if (zhLabel.startsWith('快捷键 (')) {
    return `Shortcut (${zhLabel.slice('快捷键 ('.length)}`;
  }
  if (zhLabel.endsWith('（默认）')) {
    const base = zhLabel.slice(0, -'（默认）'.length);
    const idxMap: Record<string, number> = {
      左键: 0,
      右键: 1,
      滚轮中键: 2,
      '侧键 · 后退': 3,
      '侧键 · 前进': 4,
      '底部 DPI 键': 5,
    };
    const idx = idxMap[base];
    return idx !== undefined ? `${MOUSE_BUTTON_NAMES_EN[idx]} (Default)` : 'Default';
  }
  if (zhLabel.startsWith('自定义 ')) {
    return `Custom ${zhLabel.slice('自定义 '.length)}`;
  }
  return zhLabel;
}

export function localizeMouseButtonMappingLabel(
  btn: MouseButtonMapping | undefined,
  locale: Locale,
): string {
  if (!btn) return locale === 'en' ? 'Unassigned' : '未分配';
  if (btn.actionKind === 'default') {
    const name = localizeMouseButtonName(btn.index, btn.name, locale);
    return locale === 'en' ? `${name} (Default)` : `${name}（默认）`;
  }
  return localizeMousePresetLabel(btn.label, locale);
}

const KEYMAP_PRESET_EN: Readonly<Record<string, string>> = {
  '左 Ctrl': 'Left Ctrl',
  '左 Shift': 'Left Shift',
  '左 Opt (⌥)': 'Left Opt (⌥)',
  '左 Cmd (⌘)': 'Left Cmd (⌘)',
  '反引号 (`/~)': 'Backtick (`/~)',
  禁用按键: 'Disable Key',
  '复制 (⌘C)': 'Copy (⌘C)',
  '粘贴 (⌘V)': 'Paste (⌘V)',
  '截屏 (⇧⌘4)': 'Screenshot (⇧⌘4)',
  '聚焦搜索 (⌘Space)': 'Spotlight (⌘Space)',
  '切左桌面 (⌃←)': 'Prev Space (⌃←)',
  '切右桌面 (⌃→)': 'Next Space (⌃→)',
};

export function localizeKeymapPresetLabel(zhLabel: string, locale: Locale): string {
  if (locale === 'zh') return zhLabel;
  return KEYMAP_PRESET_EN[zhLabel] ?? zhLabel;
}

export function localizeKeyEntryDisplayLabel(label: string, locale: Locale): string {
  if (locale === 'zh') return label;
  if (label === '禁用') return 'Disabled';
  return label;
}

export function localizePowerMode(mode: string, locale: Locale): string {
  if (locale === 'en') {
    if (mode === 'Performance') return 'Standard';
    if (mode === 'eSports') return 'eSports';
    if (mode === 'Ultra') return 'Ultra OC';
    return mode;
  }
  if (mode === 'Performance') return '标准性能';
  if (mode === 'eSports') return '电竞模式';
  return 'Ultra 超频';
}

export function localizeBrandChip(brand: string, locale: Locale): string {
  if (locale === 'zh') return brand;
  return brand
    .replace('MCHOSE (原生真机认证)', 'MCHOSE (Native Verified)')
    .replace('MCHOSE 磁轴 (30 款 glw 原生旗舰)', 'MCHOSE HE (30 glw Native)')
    .replace('QMK / VIA 通用键盘', 'QMK / VIA Keyboards');
}

export function localizeDeviceDisplayName(name: string, locale: Locale): string {
  if (locale === 'zh') return name;
  return name.replace(' (虚拟演示)', ' (Virtual Demo)');
}

export function localizeSceneName(scene: JointSceneConfig, locale: Locale): string {
  if (locale === 'zh') return scene.name;
  if (scene.id === 'work' && scene.name === '办公打字档') return 'Office / Typing';
  if (scene.id === 'fps' && scene.name === 'FPS 竞技档') return 'FPS Competitive';
  if (scene.name === '自定义场景') return 'Custom Scene';
  return scene.name;
}

export function localizeVerificationNote(
  tier: VerificationTier,
  zhNote: string | undefined,
  locale: Locale,
): string {
  if (locale === 'zh' && zhNote) return zhNote;
  if (tier === 'verified') {
    return locale === 'en'
      ? 'Physically verified on macOS hardware across all read/write parameters.'
      : '已在 macOS 实机完成全项读写与可逆回归验证。';
  }
  if (tier === 'family') {
    return locale === 'en'
      ? 'Shares a verified hardware protocol family; defaults to Safe Read-Only until unlocked.'
      : '与实机认证型号共享同一底层协议族；默认开启只读保护，解锁前可自动快照备份。';
  }
  return locale === 'en'
    ? 'Connected via multi-brand OpenMouse bridge; defaults to Safe Read-Only mode.'
    : '通过多品牌 OpenMouse 协议桥接接入；默认开启只读保护。';
}

const TELEMETRY_KEY_EN: Readonly<Record<string, string>> = {
  协议族: 'Protocol Family',
  连接方式: 'Connection',
  充电状态: 'Charge State',
  DPI范围: 'DPI Range',
  当前全局触发行程: 'Global Actuation',
  快速触发: 'Rapid Trigger',
  连续快速触发: 'Continuous RT',
  当前板载配置: 'Active Profile',
  回报率: 'Polling Rate',
};

export function localizeTelemetryKey(key: string, locale: Locale): string {
  if (locale === 'zh') return key;
  return TELEMETRY_KEY_EN[key] ?? key;
}
