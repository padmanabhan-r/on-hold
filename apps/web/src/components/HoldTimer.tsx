// The hold time, large, in tabular figures (Req 5.3, 5.6). It sits in no
// live region: a once-a-second count is not announced (Req 9.3).
import { formatDuration } from '../calls/call-state.ts';

export interface HoldTimerProps {
  readonly seconds: number;
  readonly label: string;
}

export function HoldTimer({ seconds, label }: HoldTimerProps) {
  return (
    <div className="hold-timer">
      <span className="hold-timer__label">{label}</span>
      <span className="hold-timer__time" data-testid="hold-time">
        {formatDuration(seconds)}
      </span>
    </div>
  );
}
