// The hold time, very large, in tabular figures (Req 5.3, 5.6), with a slow
// waveform beside it while the hold music plays. It sits in no live region:
// a once-a-second count is not announced (Req 9.3).
import type { CSSProperties } from 'react';
import { formatDuration } from '../calls/call-state.ts';
import { useReducedMotion } from './use-reduced-motion.ts';

// Bar heights of the still waveform, and the order the bars move in.
const BARS = [0.35, 0.6, 0.9, 0.5, 0.75, 1, 0.55, 0.8, 0.4, 0.7, 0.95, 0.45, 0.65, 0.3, 0.85, 0.5, 0.7, 0.4];
const ORDER = [3, 7, 1, 11, 5, 14, 9, 0, 16, 4, 12, 2, 8, 15, 6, 13, 10, 17];

export interface HoldTimerProps {
  readonly seconds: number;
  readonly label: string;
  readonly playing?: boolean; // the hold music is playing
  readonly idle?: boolean; // not on hold yet: the timer waits small, so the map leads
  readonly idleText?: string; // shown instead of 0:00 while idle
}

export function HoldTimer({ seconds, label, playing = false, idle = false, idleText }: HoldTimerProps) {
  const reducedMotion = useReducedMotion();
  return (
    <div className="hold-timer" data-playing={playing ? 'yes' : 'no'} data-idle={idle ? 'yes' : 'no'}>
      <span className="hold-timer__label">{label}</span>
      <span className="hold-timer__row">
        <span className="hold-timer__time" data-testid="hold-time">
          {idle && idleText !== undefined ? idleText : formatDuration(seconds)}
        </span>
        <span className="wave" data-motion={playing && !reducedMotion ? 'on' : 'off'} aria-hidden="true">
          {BARS.map((height, i) => (
            <span
              key={i}
              className="wave__bar"
              style={{ '--h': height, '--d': `${String((ORDER[i] ?? 0) * -0.13)}s` } as CSSProperties}
            />
          ))}
        </span>
      </span>
    </div>
  );
}
