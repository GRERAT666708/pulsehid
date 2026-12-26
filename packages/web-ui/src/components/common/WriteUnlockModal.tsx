import { useState } from 'react';
import type { VerificationTier } from '@pulsehid/hid-core';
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
  const [saveSnapshot, setSaveSnapshot] = useState(true);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="unlock-title">
      <div className="modal-card fade-in">
        <div className="row" style={{ marginBottom: 8 }}>
          <h3 id="unlock-title" style={{ margin: 0 }}>
            解锁实验性/多品牌设备写入权限
          </h3>
          <VerificationBadge tier={tier} />
        </div>

        <p className="muted" style={{ lineHeight: 1.6, marginTop: 4 }}>
          当前设备 <strong>{deviceName}</strong> 通过 <code>@openmouse/*</code>{' '}
          多品牌协议桥接驱动，未经作者本机真机实测。PulseHID 已永久屏蔽固件刷写与底层出厂校准命令，但常规板载参数（DPI、回报率、灯光等）写入仍请谨慎操作。
        </p>

        {canAutoBackup && (
          <label className="toggle-row" style={{ marginTop: 12, marginBottom: 12 }}>
            <div>
              <strong>解锁前自动保存当前配置快照（强烈推荐）</strong>
              <div className="muted" style={{ fontSize: 12 }}>
                在本地保存一份当前参数 JSON 快照，便于异常时随时一键恢复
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
            保持只读保护
          </button>
          <button className="btn primary" onClick={() => onConfirm(canAutoBackup && saveSnapshot)}>
            确认解锁本次写入
          </button>
        </div>
      </div>
    </div>
  );
}
