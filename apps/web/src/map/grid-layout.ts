// A fixed grid for the menu map (Req 4.3). A node's row is its depth; its
// column is chosen once, when it first appears, and kept while it stays in
// the view, so a drawn node never moves as the map grows.
import type { MapView, MapViewNode, NodeId } from '@on-hold/menu-map';

export interface Cell {
  readonly row: number;
  readonly col: number;
}

export type Layout = ReadonlyMap<NodeId, Cell>;

// One grid cell, and the largest node drawn in it.
export const CELL_WIDTH = 176;
export const CELL_HEIGHT = 112;
export const NODE_WIDTH = 152;
export const NODE_HEIGHT = 72;

export interface Size {
  readonly width: number;
  readonly height: number;
}

// A prompt fills its cell; the start is a small pill and an outcome a disc.
export function nodeSize(kind: MapViewNode['kind']): Size {
  switch (kind) {
    case 'start':
      return { width: 112, height: 32 };
    case 'prompt':
      return { width: NODE_WIDTH, height: NODE_HEIGHT };
    case 'outcome':
      return { width: NODE_HEIGHT, height: NODE_HEIGHT };
  }
}

// The node's top-left corner, centred in its cell.
export function nodePosition(cell: Cell, kind: MapViewNode['kind']): { x: number; y: number } {
  const size = nodeSize(kind);
  return {
    x: cell.col * CELL_WIDTH + (NODE_WIDTH - size.width) / 2,
    y: cell.row * CELL_HEIGHT + (NODE_HEIGHT - size.height) / 2,
  };
}

// Keeps the cell of every node still in the view and gives each new node, in
// view order (parents first), row = depth and col = max(parent's column, one
// past the last column used in that row). A node that left the view gives up
// its cell, so a node that replaces it (a queue turning into a person) can
// take the free column.
export function placeNew(layout: Layout, view: MapView): Map<NodeId, Cell> {
  const placed = new Map<NodeId, Cell>();
  for (const node of view.nodes) {
    const cell = layout.get(node.id);
    if (cell !== undefined) placed.set(node.id, cell);
  }
  const lastColInRow = new Map<number, number>();
  for (const cell of placed.values()) {
    lastColInRow.set(cell.row, Math.max(lastColInRow.get(cell.row) ?? -1, cell.col));
  }
  for (const node of view.nodes) {
    if (placed.has(node.id)) continue;
    const parentCol = node.parentId === null ? 0 : (placed.get(node.parentId)?.col ?? 0);
    const row = node.depth;
    const col = Math.max(parentCol, (lastColInRow.get(row) ?? -1) + 1);
    placed.set(node.id, { row, col });
    lastColInRow.set(row, col);
  }
  return placed;
}
