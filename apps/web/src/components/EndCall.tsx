// End call in the bar, and its inline confirmation (Req 5.7). The call ends
// only when the user confirms; Keep waiting leaves the call as it was.
import { useEffect, useRef, type Ref } from 'react';

export interface EndCallButtonProps {
  readonly onClick: () => void;
  readonly expanded: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function EndCallButton({ onClick, expanded, ref }: EndCallButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className="bar-button"
      aria-expanded={expanded}
      aria-controls={expanded ? 'end-call-confirm' : undefined}
      onClick={onClick}
    >
      End call
    </button>
  );
}

export interface EndCallConfirmProps {
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function EndCallConfirm({ onConfirm, onCancel }: EndCallConfirmProps) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);
  return (
    <section
      className="end-confirm"
      id="end-call-confirm"
      aria-labelledby="end-confirm-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <h2 className="end-confirm__title" id="end-confirm-title">
        End the call?
      </h2>
      <p className="end-confirm__note">The assistant hangs up and you lose your place in the queue.</p>
      <div className="end-confirm__actions">
        <button type="button" className="button button--danger" onClick={onConfirm}>
          End call
        </button>
        <button ref={keep} type="button" className="button button--quiet" onClick={onCancel}>
          Keep waiting
        </button>
      </div>
    </section>
  );
}
