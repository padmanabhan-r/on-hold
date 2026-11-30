// The signal on the wire: small arrows travelling along a line of the map, at
// a calm, steady speed, faded in and out at the ends. SVG animateMotion, so
// it runs without React re-rendering. Never drawn under reduced motion; the
// caller leaves it out and the line's own arrowhead shows the direction.
import type { Current } from '../map/signal.ts';

const SPACING = 30; // px between arrows along the line

export interface SignalArrowsProps {
  readonly path: string;
  readonly length: number; // px along the path, near enough
  readonly current: Current;
}

export function SignalArrows({ path, length, current }: SignalArrowsProps) {
  const count = Math.max(1, Math.round(length / SPACING));
  const seconds = Math.max(0.6, length / current.speed);
  const dur = `${seconds.toFixed(2)}s`;
  return (
    <g className="signal" data-tone={current.tone} data-motion="on" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const begin = `${(-(i * seconds) / count).toFixed(2)}s`;
        return (
          <path key={i} className="signal__arrow" d="M-3.5 -3.4 L1.8 0 L-3.5 3.4">
            <animateMotion dur={dur} begin={begin} repeatCount="indefinite" rotate="auto" path={path} />
            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.12;0.85;1"
              dur={dur}
              begin={begin}
              repeatCount="indefinite"
            />
          </path>
        );
      })}
    </g>
  );
}

// A smooth-step path from source to target is close to its Manhattan length.
export function approxLength(sourceX: number, sourceY: number, targetX: number, targetY: number): number {
  return Math.abs(targetX - sourceX) + Math.abs(targetY - sourceY);
}
