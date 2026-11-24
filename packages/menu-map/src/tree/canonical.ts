// Canonical order and deep freeze (design.md, "In-memory tree"):
// - nodes: pre-order walk from the Start_Node, children by ascending Node_Id;
// - edges: one per non-start Node, in the same order as their child Nodes;
// - labels on each Node: ascending UTF-16 code-unit order.
// With this order, Tree_Equality is deep equality.
import type { MenuEdge, MenuNode, MenuTree, NodeId } from '../types.ts';

function byCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function withSortedLabels(node: MenuNode): MenuNode {
  if (node.kind === 'start') return Object.freeze({ id: node.id, kind: 'start' });
  return Object.freeze({ ...node, labels: Object.freeze([...node.labels].sort(byCodeUnits)) });
}

function frozenEdge(edge: MenuEdge): MenuEdge {
  return Object.freeze({ ...edge, action: Object.freeze({ ...edge.action }) });
}

// Builds the canonical, deep-frozen tree from its Nodes and Edges in any order.
// Nodes not reachable from the Start_Node are left out; the Merge never makes
// any, and the Loader rejects them before it gets here.
export function canonicalTree(
  companyId: string,
  nodes: Iterable<MenuNode>,
  edges: Iterable<MenuEdge>,
): MenuTree {
  const nodeById = new Map<NodeId, MenuNode>();
  let startId: NodeId | null = null;
  for (const node of nodes) {
    nodeById.set(node.id, node);
    if (node.kind === 'start') startId = node.id;
  }
  const children = new Map<NodeId, MenuEdge[]>();
  for (const edge of edges) {
    const list = children.get(edge.parent);
    if (list === undefined) children.set(edge.parent, [edge]);
    else list.push(edge);
  }
  const orderedNodes: MenuNode[] = [];
  const orderedEdges: MenuEdge[] = [];
  // Iterative pre-order walk: push children in descending id order so the
  // smallest id is visited first.
  const stack: { readonly id: NodeId; readonly edge: MenuEdge | null }[] =
    startId === null ? [] : [{ id: startId, edge: null }];
  const visited = new Set<NodeId>();
  while (stack.length > 0) {
    const top = stack.pop();
    if (top === undefined) break;
    const node = nodeById.get(top.id);
    if (node === undefined || visited.has(top.id)) continue;
    visited.add(top.id);
    orderedNodes.push(withSortedLabels(node));
    if (top.edge !== null) orderedEdges.push(frozenEdge(top.edge));
    const out = [...(children.get(top.id) ?? [])].sort((a, b) => byCodeUnits(b.child, a.child));
    for (const edge of out) stack.push({ id: edge.child, edge });
  }
  return Object.freeze({
    companyId,
    nodes: Object.freeze(orderedNodes),
    edges: Object.freeze(orderedEdges),
  });
}
