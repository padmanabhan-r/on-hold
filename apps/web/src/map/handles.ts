// Every drawn node says where its two handles are, so React Flow draws each
// edge from the node's own size and never waits to measure the DOM. Without
// them a node object rebuilt on an update drops its handle bounds, and its
// edges vanish until a measurement that may never come (docs/runs.md, 28 Nov).
import { Position, type NodeHandle } from '@xyflow/react';

export function fixedHandles(width: number, height: number): NodeHandle[] {
  const x = width / 2 - 0.5;
  return [
    { type: 'target', position: Position.Top, x, y: 0, width: 1, height: 1 },
    { type: 'source', position: Position.Bottom, x, y: height - 1, width: 1, height: 1 },
  ];
}
