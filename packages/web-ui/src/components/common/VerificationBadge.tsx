import type { VerificationTier } from '@pulsehid/hid-core';
import { useI18n } from '../../i18n/index.js';
import { localizeVerificationNote } from '../../i18n/catalog-l10n.js';

export interface VerificationBadgeProps {
  tier?: VerificationTier;
  note?: string;
}

const TIER_META: Record<
  VerificationTier,
  { icon: string; zh: string; en: string; className: string }
> = {
  verified: {
    icon: '●',
    zh: '真机实测认证',
    en: 'Verified Hardware',
    className: 'tier-verified',
  },
  family: {
    icon: '●',
    zh: '社区协议兼容',
    en: 'Protocol Family',
    className: 'tier-family',
  },
  experimental: {
    icon: '●',
    zh: '实验性支持',
    en: 'Experimental',
    className: 'tier-experimental',
  },
};

export function VerificationBadge({ tier = 'experimental', note }: VerificationBadgeProps) {
  const { locale, pick } = useI18n();
  const meta = TIER_META[tier];
  const tooltip = localizeVerificationNote(tier, note, locale);
  return (
    <span className={`tier-badge ${meta.className}`} title={tooltip}>
      <span className="tier-dot">{meta.icon}</span>
      {pick(meta.zh, meta.en)}
    </span>
  );
}
