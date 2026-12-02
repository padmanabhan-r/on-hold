// Map_View to React Flow (Req 4.2): one drawn node per Map_View Node, with
// its Node_Id, and one drawn edge per Map_View Edge, named by its child. The
// map is drawn from the Map_View alone; the only other things drawn are the
// stubs for options not taken, kept apart in stubNodes and stubEdges.
import type { Edge, Node } from '@xyflow/react';
import type { MapView, MapViewAction, MapViewNode, TimeValue } from '@on-hold/menu-map';
import { parseMenuOptions } from '@on-hold/protocol';
import { nodePosition, nodeSize, type Layout } from './grid-layout.ts';
import { fixedHandles, handleFor } from './handles.ts';
import { nodeNames } from './node-names.ts';
import type { Signal } from './signal.ts';
import { stubsFor, type StubFlowEdge, type StubFlowNode } from './stubs.ts';

// How the pager ring on the current node shows the call (design.md, "Map").
export type RingMode = 'steady' | 'chase' | 'lit' | 'off';

export type MenuNodeData = {
  readonly node: MapViewNode;
  readonly name: string; // the short name drawn on the node
  readonly ring: RingMode | null; // set on the Node the call is at now
  readonly confirmed: TimeValue | null; // its Branch's Last_Confirmed, on the Saved map
  readonly signal: Signal;
  readonly sources: number; // source handles along its bottom: one per option of a menu
  readonly flag: string | null; // a short note on the node the call is at, e.g. where the user took over
};
export type MenuFlowNode = Node<MenuNodeData, 'menu'>;

export type KeyEdgeData = {
  readonly action: MapViewAction;
  readonly superseded: boolean;
  readonly active: boolean;
  readonly latest: boolean; // the edge into the node the call is at now, with no key pressed since
  readonly signal: Signal;
};
export type KeyFlowEdge = Edge<KeyEdgeData, 'key'>;

export interface FlowOptions {
  readonly ring: RingMode | null; // null draws no ring (the Saved map)
  readonly showConfirmed: boolean;
  readonly signal?: Signal; // what the lines carry; 'still' when not given
  readonly pendingKey?: string | null;
  readonly hereFlag?: string | null; // drawn on the node the call is at now
  readonly labels?: ReadonlyMap<string, string>; // the Planning_Model's step names, by text (step_labelled)
}

export interface Flow {
  readonly nodes: MenuFlowNode[];
  readonly edges: KeyFlowEdge[];
  readonly stubNodes: StubFlowNode[]; // options heard but not taken, drawing only
  readonly stubEdges: StubFlowEdge[];
}

export function toFlow(view: MapView, layout: Layout, options: FlowOptions): Flow {
  const confirmed = new Map(view.edges.map((edge) => [edge.childId, edge.lastConfirmed]));
  const names = nodeNames(view, options.labels);
  const signal = options.signal ?? 'still';
  const here = new Set(view.nodes.filter((node) => node.here).map((node) => node.id));
  // Each menu's options, in the menu's order, for one handle per option.
  const menuOptions = new Map(
    view.nodes.map((node) => [node.id, node.kind === 'prompt' && node.text !== null ? parseMenuOptions(node.text) : []]),
  );
  const sourcesOf = (id: string) => Math.max(1, menuOptions.get(id)?.length ?? 0);
  const optionIndex = (parentId: string, action: MapViewAction) =>
    action.kind === 'key' ? (menuOptions.get(parentId) ?? []).findIndex((option) => option.key === action.keys) : null;
  const nodes = view.nodes.map((node): MenuFlowNode => {
    const cell = layout.get(node.id);
    if (cell === undefined) throw new Error(`No grid cell for node ${node.id}`);
    const size = nodeSize(node.kind);
    const name = names.get(node.id) ?? '';
    return {
      id: node.id,
      type: 'menu',
      position: nodePosition(cell, node.kind),
      width: size.width,
      height: size.height,
      measured: size,
      handles: fixedHandles(size.width, size.height, sourcesOf(node.id)),
      style: { width: size.width, height: size.height },
      draggable: false,
      selectable: false,
      connectable: false,
      ariaRole: 'group',
      ariaLabel: [node.text === null ? name : `${name}: ${node.text}`, node.here ? (options.hereFlag ?? null) : null].filter((part) => part !== null).join('. '),
      data: {
        node,
        name,
        ring: node.here ? options.ring : null,
        confirmed: options.showConfirmed ? (confirmed.get(node.id) ?? null) : null,
        signal,
        sources: sourcesOf(node.id),
        flag: node.here ? (options.hereFlag ?? null) : null,
      },
    };
  });
  const edges = view.edges.map(
    (edge): KeyFlowEdge => ({
      id: edge.childId,
      source: edge.parentId,
      sourceHandle: handleFor(sourcesOf(edge.parentId), optionIndex(edge.parentId, edge.action)),
      target: edge.childId,
      type: 'key',
      selectable: false,
      focusable: false,
      data: {
        action: edge.action,
        superseded: edge.status === 'superseded',
        active: edge.active,
        // Once a key is pressed the signal moves on to the option being taken.
        latest: here.has(edge.childId) && (options.pendingKey ?? null) === null,
        signal,
      },
    }),
  );
  const stubs = stubsFor(view, layout, { pendingKey: options.pendingKey ?? null, signal });
  return { nodes, edges, stubNodes: stubs.nodes, stubEdges: stubs.edges };
}
