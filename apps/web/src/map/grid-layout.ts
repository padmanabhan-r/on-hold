// A fixed grid for the menu map (Req 4.3). A node's row is its depth. A
// prompt's options, taken or not, form one row under it in the menu's own
// order, centred under it; a real node's cell is chosen once, when it first
// appears, and kept while it stays in the view, so a drawn node never moves.
import type { MapView, MapViewNode, NodeId } from '@on-hold/menu-map';
import { parseMenuOptions } from '@on-hold/protocol';

export interface Cell {
  readonly row: number;
  readonly col: number; // a half step when a menu has an even number of options
}
export type Layout = ReadonlyMap<NodeId, Cell>;

// One grid cell, and the largest node drawn in it. A menu's name sits on one
// line (map/node-names.ts keeps it to about 20 characters), so a box is wide
// and short; three columns still fit a 390 px phone at a readable zoom.
export const CELL_WIDTH = 132;
export const CELL_HEIGHT = 84;
export const NODE_WIDTH = 124;
export const NODE_HEIGHT = 42;

export interface Size {
  readonly width: number;
  readonly height: number;
}

// A prompt fills its cell; the start is a small pill and an outcome a disc.
export function nodeSize(kind: MapViewNode['kind']): Size {
  switch (kind) {
    case 'start':
      return { width: 96, height: 32 };
    case 'prompt':
      return { width: NODE_WIDTH, height: NODE_HEIGHT };
    case 'outcome':
      return { width: 68, height: 68 };
  }
}

// The node's top-left corner, centred in its cell. A node taller than the
// prompt row (the outcome disc) hangs from the cell's top edge, so it stays inside its cell.
export function nodePosition(cell: Cell, kind: MapViewNode['kind']): { x: number; y: number } {
  const size = nodeSize(kind);
  return {
    x: cell.col * CELL_WIDTH + (NODE_WIDTH - size.width) / 2,
    y: cell.row * CELL_HEIGHT + Math.max(0, (NODE_HEIGHT - size.height) / 2),
  };
}

const keyOfCell = (row: number, col: number) => `${String(row)}:${String(col)}`;

// Where option number `index` of `count` sits, in columns from its menu's own.
export const slotOffset = (index: number, count: number) => index - (count - 1) / 2;

// The column offset of the option a menu's text gives to `key`, or null when
// the text yields no options or not that key (the caller then falls back).
export function optionOffset(text: string | null, key: string): number | null {
  if (text === null) return null;
  const options = parseMenuOptions(text);
  const index = options.findIndex((option) => option.key === key);
  return index < 0 ? null : slotOffset(index, options.length);
}

// The nearest free column to `col` in `row`, trying outward in `dir` first.
export function freeCol(taken: ReadonlySet<string>, row: number, col: number, dir: 1 | -1): number {
  for (let step = 0; ; step += 1) {
    for (const next of [col + dir * step, col - dir * step]) {
      if (!taken.has(keyOfCell(row, next))) return next;
    }
  }
}

// Keeps the cell of every node still in the view and gives each new node, in
// view order (parents first), row = depth and the slot of its key in its
// parent's options (optionOffset). Without a slot (no options read, or a
// key the text does not name) it takes col = max(parent's column, one past
// the last column used in that row). A taken cell moves a new node to the
// nearest free one: a node that left the view gives up its cell, so a queue
// turning into a person takes the same one.
// shortcut: a branch taken later lands on its stub's cell but its own
// options may crowd a neighbour's, which then shift sideways; a full tidy
// tree would have to move drawn nodes, so upgrade only if Req 4.3 is relaxed.
export function placeNew(layout: Layout, view: MapView): Map<NodeId, Cell> {
  const placed = new Map<NodeId, Cell>();
  for (const node of view.nodes) {
    const cell = layout.get(node.id);
    if (cell !== undefined) placed.set(node.id, cell);
  }
  const taken = new Set<string>();
  const lastColInRow = new Map<number, number>();
  for (const cell of placed.values()) {
    taken.add(keyOfCell(cell.row, cell.col));
    lastColInRow.set(cell.row, Math.max(lastColInRow.get(cell.row) ?? -Infinity, cell.col));
  }
  const byId = new Map(view.nodes.map((node) => [node.id, node]));
  const edgeTo = new Map(view.edges.map((edge) => [edge.childId, edge]));
  for (const node of view.nodes) {
    if (placed.has(node.id)) continue;
    const parentCell = node.parentId === null ? undefined : placed.get(node.parentId);
    const edge = edgeTo.get(node.id);
    const offset =
      parentCell !== undefined && edge?.action.kind === 'key' && node.parentId !== null
        ? optionOffset(byId.get(node.parentId)?.text ?? null, edge.action.keys)
        : null;
    const row = node.depth;
    let col: number;
    if (parentCell !== undefined && offset !== null) {
      col = freeCol(taken, row, parentCell.col + offset, offset < 0 ? -1 : 1);
    } else {
      col = Math.max(parentCell?.col ?? 0, (lastColInRow.get(row) ?? -Infinity) + 1);
    }
    placed.set(node.id, { row, col });
    taken.add(keyOfCell(row, col));
    lastColInRow.set(row, Math.max(lastColInRow.get(row) ?? -Infinity, col));
  }
  return placed;
}
