import type { VerificationTier } from '@pulsehid/hid-core';

export interface VerificationBadgeProps {
  tier?: VerificationTier;
  note?: string;
}

const TIER_META: Record<
  VerificationTier,
  { icon: string; label: string; className: string; defaultNote: string }
> = {
  verified: {
    icon: '●',
    label: '真机实测认证',
    className: 'tier-verified',
    defaultNote: '已在 macOS 实体真机完成读写与回归测试',
  },
  family: {
    icon: '●',
    label: '社区协议兼容',
    className: 'tier-family',
    defaultNote: '来自社区已验证协议族，默认开启只读保护，解锁前自动备份快照',
  },
  experimental: {
    icon: '●',
    label: '实验性支持',
    className: 'tier-experimental',
    defaultNote: '基于通用多品牌协议识别，未经作者本机真机实测，建议先备份快照',
  },
};

export function VerificationBadge({ tier = 'experimental', note }: VerificationBadgeProps) {
  const meta = TIER_META[tier];
  return (
    <span className={`tier-badge ${meta.className}`} title={note ?? meta.defaultNote}>
      <span className="tier-dot">{meta.icon}</span>
      {meta.label}
    </span>
  );
}
