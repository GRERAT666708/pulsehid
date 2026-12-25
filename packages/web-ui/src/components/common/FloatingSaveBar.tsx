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
  return (
    <div className={`floating-save-bar ${visible ? 'open' : ''}`} aria-hidden={!visible}>
      <div className="floating-save-inner">
        <div className="floating-save-text">
          <span className="pulse-dot amber" />
          <span>{summary}</span>
        </div>
        <div className="badge-row">
          <button className="btn ghost" disabled={busy} onClick={onDiscard}>
            放弃更改
          </button>
          <button
            className="btn primary"
            disabled={busy || readOnly}
            title={readOnly ? '请先在左下角关闭安全只读锁' : undefined}
            onClick={onApply}
          >
            {busy ? '写入中...' : '写入板载内存'}
          </button>
        </div>
      </div>
    </div>
  );
}
