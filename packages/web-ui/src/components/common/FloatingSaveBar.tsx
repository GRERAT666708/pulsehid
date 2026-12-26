import { useI18n } from '../../i18n/index.js';

export interface FloatingSaveBarProps {
  visible: boolean;
  summary: string;
  busy?: boolean;
  readOnly?: boolean;
  onApply: () => void;
  onDiscard: () => void;
}

export function FloatingSaveBar({
  visible,
  summary,
  busy,
  readOnly,
  onApply,
  onDiscard,
}: FloatingSaveBarProps) {
  const { pick } = useI18n();
  return (
    <div className={`floating-save-bar ${visible ? 'open' : ''}`} aria-hidden={!visible}>
      <div className="floating-save-inner">
        <div className="floating-save-text">
          <span className="pulse-dot amber" />
          <span>{summary}</span>
        </div>
        <div className="badge-row">
          <button className="btn ghost" disabled={busy} onClick={onDiscard}>
            {pick('放弃更改', 'Discard')}
          </button>
          <button
            className="btn primary"
            disabled={busy || readOnly}
            title={
              readOnly
                ? pick('请先在左下角关闭安全只读锁', 'Unlock Safe Read-Only mode in the sidebar first')
                : undefined
            }
            onClick={onApply}
          >
            {busy ? pick('写入中...', 'Writing...') : pick('写入板载内存', 'Write to Onboard Memory')}
          </button>
        </div>
      </div>
    </div>
  );
}
