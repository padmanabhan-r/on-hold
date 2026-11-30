// Every drawn node says where its handles are, so React Flow draws each edge
// from the node's own size and never waits to measure the DOM. Without them a
// node object rebuilt on an update drops its handle bounds, and its edges
// vanish until a measurement that may never come (docs/runs.md, 28 Nov).
//
// A menu has one source handle per option, spread along its bottom edge in
// the menu's order, so the line to each option leaves from its own point and
// the line taken never runs through another option's key.
import { Position, type NodeHandle } from '@xyflow/react';

export const sourceHandleId = (index: number) => `s${String(index)}`;

// Where source handle `index` of `count` sits, as a fraction of the width.
export const sourceFraction = (index: number, count: number) => (index + 1) / (count + 1);

export function fixedHandles(width: number, height: number, sources = 1): NodeHandle[] {
  const count = Math.max(1, sources);
  return [
    { type: 'target', position: Position.Top, x: width / 2 - 0.5, y: 0, width: 1, height: 1 },
    ...Array.from({ length: count }, (_, i): NodeHandle => ({
      id: sourceHandleId(i),
      type: 'source',
      position: Position.Bottom,
      x: width * sourceFraction(i, count) - 0.5,
      y: height - 1,
      width: 1,
      height: 1,
    })),
  ];
}

// The handle for an option, or the middle one for anything else (a wait,
// speech, or the start's connection).
export function handleFor(count: number, optionIndex: number | null): string {
  const n = Math.max(1, count);
  if (optionIndex !== null && optionIndex >= 0 && optionIndex < n) return sourceHandleId(optionIndex);
  return sourceHandleId(Math.floor((n - 1) / 2));
}
