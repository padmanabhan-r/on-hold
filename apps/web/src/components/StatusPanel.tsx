// The Call_Status in its fixed words beside the hold timer (Req 5.2, 5.3).
// Each new status is announced in the same words: "A person answered" in an
// assertive live region only, every other status in a polite one (Req 9.3).
import type { CallStatus } from '../calls/call-state.ts';
import { statusText } from '../calls/status-text.ts';
import { formatDuration } from '../calls/call-state.ts';
import { HoldTimer } from './HoldTimer.tsx';

export interface StatusPanelProps {
  readonly status: CallStatus | null;
  readonly holdSeconds: number;
  readonly ended: boolean;
  // A person answered on a phone: Join leads, so the hold time shrinks to one
  // line and the status line (the Join panel says it) gives way.
  readonly compact?: boolean;
}

// One label for the timer everywhere.
export const TIMER_LABEL = 'Time on hold';
// Before the hold starts there is no hold time yet: say so, not a stalled 0:00.
export const NOT_ON_HOLD_TEXT = 'Not on hold yet';
export const heldText = (seconds: number) => `Held ${formatDuration(seconds)}`;

export function StatusPanel({ status, holdSeconds, ended, compact = false }: StatusPanelProps) {
  const text = statusText(status);
  const urgent = status === 'person_answered';
  const idle = holdSeconds === 0 && status !== 'on_hold' && !ended;
  return (
    <div className="status-panel" data-status={status ?? 'connecting'} data-compact={compact ? 'yes' : 'no'}>
      {compact && <p className="status-panel__held">{heldText(holdSeconds)}</p>}
      <HoldTimer seconds={holdSeconds} label={TIMER_LABEL} playing={status === 'on_hold'} idle={idle} idleText={NOT_ON_HOLD_TEXT} />
      <p className={compact ? 'status-panel__text sr-only' : 'status-panel__text'} data-testid="status-text">
        <span className="status-panel__light" aria-hidden="true" />
        {text}
      </p>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="polite-region">
        {urgent ? '' : text}
      </div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true" data-testid="assertive-region">
        {urgent ? text : ''}
      </div>
    </div>
  );
}
