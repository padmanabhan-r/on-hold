// TreeIndex: maps built from a MenuTree for one call (design.md, "The Merge",
// step 2). The maps are fresh for each call, so a caller may change them
// without touching the tree they came from.
import { normalForm } from '../text/normal-form.ts';
import type { Action, MenuEdge, MenuNode, MenuTree, NodeId } from '../types.ts';
import type { PreparedHeard } from '../node-id.ts';

export interface TreeIndex {
  readonly startId: NodeId;
  readonly nodes: Map<NodeId, MenuNode>;
  // The Edge into each non-start Node, by child id.
  readonly parentEdge: Map<NodeId, MenuEdge>;
  readonly childCount: Map<NodeId, number>;
  // Edges between the Start_Node and each Node.
  readonly depth: Map<NodeId, number>;
}

export function buildIndex(tree: MenuTree): TreeIndex {
  const nodes = new Map<NodeId, MenuNode>();
  let startId = '';
  for (const node of tree.nodes) {
    nodes.set(node.id, node);
    if (node.kind === 'start') startId = node.id;
  }
  const parentEdge = new Map<NodeId, MenuEdge>();
  const childCount = new Map<NodeId, number>();
  for (const node of tree.nodes) childCount.set(node.id, 0);
  for (const edge of tree.edges) {
    parentEdge.set(edge.child, edge);
    childCount.set(edge.parent, (childCount.get(edge.parent) ?? 0) + 1);
  }
  const depth = new Map<NodeId, number>();
  for (const node of tree.nodes) depth.set(node.id, depthOf(node.id, parentEdge, nodes.size));
  return { startId, nodes, parentEdge, childCount, depth };
}

// Walks up the parent Edges. The bound stops the walk on a cycle, which a
// tree from emptyTree, merge or loadTree never has.
function depthOf(id: NodeId, parentEdge: ReadonlyMap<NodeId, MenuEdge>, bound: number): number {
  let count = 0;
  let edge = parentEdge.get(id);
  while (edge !== undefined && count <= bound) {
    count += 1;
    edge = parentEdge.get(edge.parent);
  }
  return count;
}

// Two Actions are the same Action exactly when their keys are equal (Req 3.9).
export function actionKey(action: Action): string {
  switch (action.kind) {
    case 'connect':
    case 'wait':
      return action.kind;
    case 'key':
      return `key:${action.keys}`;
    case 'speech':
      return `speech:${normalForm(action.phrase)}`;
  }
}

// Two Heard_Items match exactly when their keys are equal (Req 3.6, 3.10, 3.12).
export function heardKey(heard: PreparedHeard | MenuNode): string {
  if (heard.kind === 'start') return 'start';
  if (heard.kind === 'prompt') return `prompt:${normalForm(heard.text)}`;
  if (heard.outcome === 'message') return `outcome:message:${normalForm(heard.text)}`;
  return `outcome:${heard.outcome}`;
}
