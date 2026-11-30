// The options a prompt offered that the call did not take, drawn as faint
// leaves under it. They are drawing only: read from the prompt's stored text,
// never saved, never part of the Map_View, the Map_List or the accessible map.
import type { Edge, Node } from '@xyflow/react';
import type { MapView } from '@on-hold/menu-map';
import { parseMenuOptions } from '@on-hold/protocol';
import { CELL_HEIGHT, CELL_WIDTH, NODE_HEIGHT, NODE_WIDTH, type Layout } from './grid-layout.ts';

// A Node_Id is 32 hex characters, so this prefix can never clash with one.
export const STUB_PREFIX = 'stub:';
export const STUB_SIZE = { width: NODE_WIDTH, height: 44 } as const;

export type StubNodeData = { readonly key: string; readonly label: string };
export type StubFlowNode = Node<StubNodeData, 'stub'>;
export type StubFlowEdge = Edge<StubNodeData, 'stub'>;

const HIDDEN = { 'aria-hidden': true } as const;

// Each stub sits in the row under its prompt, in the first free column from
// the prompt's own, so no stub overlaps a real node or another stub.
export function stubsFor(view: MapView, layout: Layout): { nodes: StubFlowNode[]; edges: StubFlowEdge[] } {
  const used = new Set<string>();
  for (const cell of layout.values()) used.add(`${String(cell.row)}:${String(cell.col)}`);
  const nodes: StubFlowNode[] = [];
  const edges: StubFlowEdge[] = [];
  for (const prompt of view.nodes) {
    const cell = layout.get(prompt.id);
    if (prompt.kind !== 'prompt' || prompt.text === null || cell === undefined) continue;
    const taken = new Set<string>();
    for (const edge of view.edges) {
      if (edge.parentId === prompt.id && edge.action.kind === 'key') taken.add(edge.action.keys);
    }
    const row = cell.row + 1;
    let col = cell.col;
    for (const option of parseMenuOptions(prompt.text)) {
      if (taken.has(option.key)) continue;
      while (used.has(`${String(row)}:${String(col)}`)) col += 1;
      used.add(`${String(row)}:${String(col)}`);
      const id = `${STUB_PREFIX}${prompt.id}:${option.key}`;
      const data = { key: option.key, label: option.label };
      nodes.push({
        id,
        type: 'stub',
        position: {
          x: col * CELL_WIDTH,
          y: row * CELL_HEIGHT + (NODE_HEIGHT - STUB_SIZE.height) / 2,
        },
        width: STUB_SIZE.width,
        height: STUB_SIZE.height,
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
