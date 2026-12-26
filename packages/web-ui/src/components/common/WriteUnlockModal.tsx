import { useState } from 'react';
import type { VerificationTier } from '@pulsehid/hid-core';
import { useI18n } from '../../i18n/index.js';
import { VerificationBadge } from './VerificationBadge.js';

export interface WriteUnlockModalProps {
  open: boolean;
  deviceName: string;
  tier: VerificationTier;
  canAutoBackup: boolean;
  onConfirm: (saveSnapshot: boolean) => void;
  onCancel: () => void;
}

export function WriteUnlockModal({
  open,
  deviceName,
  tier,
  canAutoBackup,
  onConfirm,
  onCancel,
}: WriteUnlockModalProps) {
  const { pick } = useI18n();
  const [saveSnapshot, setSaveSnapshot] = useState(true);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="unlock-title">
      <div className="modal-card fade-in">
        <div className="row" style={{ marginBottom: 8 }}>
          <h3 id="unlock-title" style={{ margin: 0 }}>
            {pick('解锁实验性/多品牌设备写入权限', 'Unlock Write Access for Unverified Hardware')}
          </h3>
          <VerificationBadge tier={tier} />
        </div>

        <p className="muted" style={{ lineHeight: 1.6, marginTop: 4 }}>
          {pick(
            <>
              当前设备 <strong>{deviceName}</strong> 通过协议族或 <code>@openmouse/*</code>{' '}
              多品牌桥接驱动接入，尚未在作者实体设备完成全项实测。PulseHID 已永久屏蔽固件刷写与底层出厂校准命令，但常规板载参数（DPI、回报率、灯光等）写入仍请谨慎操作。
            </>,
            <>
              <strong>{deviceName}</strong> is connected via a shared protocol family or the{' '}
              <code>@openmouse/*</code> multi-brand bridge and has not yet been physically tested by
              the maintainer. PulseHID permanently omits firmware flashing (OTA/DFU) and raw factory
              calibration writes, but please proceed carefully when writing onboard settings.
            </>,
          )}
        </p>

        {canAutoBackup && (
          <label className="toggle-row" style={{ marginTop: 12, marginBottom: 12 }}>
            <div>
              <strong>
                {pick(
                  '解锁前自动保存当前配置快照（强烈推荐）',
                  'Auto-save a JSON configuration snapshot before unlocking (Recommended)',
                )}
              </strong>
              <div className="muted" style={{ fontSize: 12 }}>
                {pick(
                  '在本地保存一份当前参数 JSON 快照，便于异常时随时一键恢复',
                  'Downloads a local JSON snapshot of current settings for one-click restore',
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={saveSnapshot}
              onChange={(e) => setSaveSnapshot(e.target.checked)}
            />
          </label>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 16, marginBottom: 0 }}>
          <button className="btn" onClick={onCancel}>
            {pick('保持只读保护', 'Keep Read-Only')}
          </button>
          <button className="btn primary" onClick={() => onConfirm(canAutoBackup && saveSnapshot)}>
            {pick('确认解锁本次写入', 'Unlock Writes for Session')}
          </button>
        </div>
      </div>
    </div>
  );
}
