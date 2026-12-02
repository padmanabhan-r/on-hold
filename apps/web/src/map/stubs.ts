// The options a prompt offered that the call did not take, drawn as faint
// leaves under it. They are drawing only: read from the prompt's stored text,
// never saved, never part of the Map_View, the Map_List or the accessible map.
import type { Edge, Node } from '@xyflow/react';
import type { MapView } from '@on-hold/menu-map';
import { viewSlots } from './slots.ts';
import { CELL_HEIGHT, CELL_WIDTH, NODE_HEIGHT, NODE_WIDTH, freeCol, slotOffset, type Layout } from './grid-layout.ts';
import { fixedHandles, handleFor } from './handles.ts';
import { optionWords, shortLabel } from './node-names.ts';
import type { Signal } from './signal.ts';

// A Node_Id is 32 hex characters, so this prefix can never clash with one.
export const STUB_PREFIX = 'stub:';
export const STUB_SIZE = { width: NODE_WIDTH, height: 40 } as const;

export type StubNodeData = {
  readonly key: string;
  readonly label: string; // the short label drawn
  readonly fullLabel: string; // the option as the menu said it
  readonly index: number; // its place in the menu, for the fan-out
  readonly chosen: boolean; // its key was just pressed and the next menu isn't heard yet
  readonly signal: Signal;
};
export type StubFlowNode = Node<StubNodeData, 'stub'>;
export type StubFlowEdge = Edge<StubNodeData, 'stub'>;

const HIDDEN = { 'aria-hidden': true } as const;

// Each stub sits in its own key's slot in the row under its prompt, where a
// real node later taking that key will land. A cell a real node or another
// stub holds moves it to the nearest free one; stubs are drawing only, so
// they may move as the map grows, real nodes never do.
export interface StubOptions {
  readonly pendingKey: string | null; // keys pressed at the current node, not yet followed by a menu
  readonly signal: Signal;
}

export function stubsFor(
  view: MapView,
  layout: Layout,
  stub: StubOptions = { pendingKey: null, signal: 'still' },
): { nodes: StubFlowNode[]; edges: StubFlowEdge[] } {
  const used = new Set<string>();
  for (const cell of layout.values()) used.add(`${String(cell.row)}:${String(cell.col)}`);
  const nodes: StubFlowNode[] = [];
  const edges: StubFlowEdge[] = [];
  const slots = viewSlots(view);
  for (const prompt of view.nodes) {
    const cell = layout.get(prompt.id);
    if (prompt.kind !== 'prompt' || prompt.text === null || cell === undefined) continue;
    const taken = new Set<string>();
    for (const edge of view.edges) {
      if (edge.parentId === prompt.id && edge.action.kind === 'key') taken.add(edge.action.keys);
    }
    const row = cell.row + 1;
    const options = slots.get(prompt.id) ?? [];
    for (const [index, option] of options.entries()) {
      if (taken.has(option.key)) continue;
      const offset = slotOffset(index, options.length);
      const col = freeCol(used, row, cell.col + offset, offset < 0 ? -1 : 1);
      used.add(`${String(row)}:${String(col)}`);
      const id = `${STUB_PREFIX}${prompt.id}:${option.key}`;
      const data: StubNodeData = {
        key: option.key,
        label: shortLabel(optionWords(option.label)),
        fullLabel: option.label,
        index,
        chosen: prompt.here && stub.pendingKey === option.key,
        signal: stub.signal,
      };
      nodes.push({
        id,
        type: 'stub',
        position: {
          x: col * CELL_WIDTH,
          y: row * CELL_HEIGHT + (NODE_HEIGHT - STUB_SIZE.height) / 2,
        },
        width: STUB_SIZE.width,
        height: STUB_SIZE.height,
        measured: STUB_SIZE,
        handles: fixedHandles(STUB_SIZE.width, STUB_SIZE.height),
        style: STUB_SIZE,
        className: 'stub-node',
        draggable: false,
        selectable: false,
        connectable: false,
        focusable: false,
        domAttributes: HIDDEN,
        data,
      });
      edges.push({
        id: `${id}:edge`,
        source: prompt.id,
        sourceHandle: handleFor(options.length, index),
        target: id,
        type: 'stub',
        className: 'stub-edge-wrap',
        selectable: false,
        focusable: false,
        domAttributes: HIDDEN,
        data,
      });
    }
  }
  return { nodes, edges };
}
