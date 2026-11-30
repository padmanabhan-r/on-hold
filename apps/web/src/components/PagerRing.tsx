// The pager ring: twelve lights around the node the call is at now. Steady
// amber in the menu, a slow amber chase on hold, every light green and
// flashing when a person answers, unlit once the call is over. Under reduced motion nothing
// moves: the chase is shown as a fixed pattern of lit and dim lights (Req 9.4).
import type { CSSProperties } from 'react';
import type { RingMode } from '../map/to-flow.ts';

export const RING_DOTS = 12;
const GAP = 10; // from the node's edge to the centre line of the lights
const DOT_RADIUS = 3.6;
const PAD = GAP + DOT_RADIUS + 1;

// The still frame of the chase: the head and a short fading tail.
const STILL_CHASE = [1, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.3, 0.5, 0.75];

interface Point {
  readonly x: number;
  readonly y: number;
}

// `count` points spaced evenly along a rounded rectangle, clockwise, starting
// half a step past the middle of its top edge, so no light sits on the line
// in or out of the node, or on the key badge there.
export function perimeterPoints(width: number, height: number, radius: number, count: number): Point[] {
  const r = Math.min(radius, width / 2, height / 2);
  const top = width - 2 * r;
  const side = height - 2 * r;
  const arc = (Math.PI * r) / 2;
  const total = 2 * top + 2 * side + 4 * arc;
  const corner = (cx: number, cy: number, from: number, t: number): Point => {
    const angle = from + (t / arc) * (Math.PI / 2);
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };
  const at = (distance: number): Point => {
    let s = ((distance % total) + total) % total;
    if (s < top) return { x: r + s, y: 0 };
    s -= top;
    if (s < arc) return corner(width - r, r, -Math.PI / 2, s);
    s -= arc;
    if (s < side) return { x: width, y: r + s };
    s -= side;
    if (s < arc) return corner(width - r, height - r, 0, s);
    s -= arc;
    if (s < top) return { x: width - r - s, y: height };
    s -= top;
    if (s < arc) return corner(r, height - r, Math.PI / 2, s);
    s -= arc;
    if (s < side) return { x: 0, y: height - r - s };
    s -= side;
    return corner(r, r, Math.PI, s);
  };
  return Array.from({ length: count }, (_, i) => at(top / 2 + ((i + 0.5) * total) / count));
}

export interface PagerRingProps {
  readonly mode: RingMode;
  readonly width: number; // the node's box
  readonly height: number;
  readonly radius: number; // the node's corner radius
  readonly reducedMotion: boolean;
}

export function PagerRing({ mode, width, height, radius, reducedMotion }: PagerRingProps) {
  const points = perimeterPoints(width + 2 * GAP, height + 2 * GAP, radius + GAP, RING_DOTS);
  const moving = (mode === 'chase' || mode === 'lit') && !reducedMotion;
  return (
    <svg
      className="pager-ring"
      data-mode={mode}
      data-motion={moving ? 'on' : 'off'}
      width={width + 2 * PAD}
      height={height + 2 * PAD}
      style={{ left: -PAD, top: -PAD }}
      aria-hidden="true"
      focusable="false"
    >
      {points.map((point, i) => (
        <circle
          key={i}
          className="pager-ring__dot"
          cx={point.x + PAD - GAP}
          cy={point.y + PAD - GAP}
          r={DOT_RADIUS}
          style={
            {
              '--i': i,
              opacity: mode === 'chase' && !moving ? STILL_CHASE[i] : undefined,
            } as CSSProperties
          }
        />
      ))}
    </svg>
  );
}
