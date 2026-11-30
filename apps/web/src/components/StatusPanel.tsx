// The Call_Status in its fixed words beside the hold timer (Req 5.2, 5.3).
// Each new status is announced in the same words: "A person answered" in an
// assertive live region only, every other status in a polite one (Req 9.3).
import type { CallStatus } from '../calls/call-state.ts';
import { statusText } from '../calls/status-text.ts';
import { HoldTimer } from './HoldTimer.tsx';

export interface StatusPanelProps {
  readonly status: CallStatus | null;
  readonly holdSeconds: number;
  readonly ended: boolean;
}

function timerLabel(status: CallStatus | null, ended: boolean): string {
  if (ended) return 'Total hold';
  return status === 'on_hold' ? 'On hold' : 'Hold time';
}

export function StatusPanel({ status, holdSeconds, ended }: StatusPanelProps) {
  const text = statusText(status);
  const urgent = status === 'person_answered';
  return (
    <div className="status-panel" data-status={status ?? 'connecting'}>
      <HoldTimer
        seconds={holdSeconds}
        label={timerLabel(status, ended)}
        playing={status === 'on_hold'}
        idle={holdSeconds === 0 && status !== 'on_hold' && !ended}
      />
      <p className="status-panel__text" data-testid="status-text">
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
