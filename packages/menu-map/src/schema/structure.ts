// The Loader's structure and Limit checks (Req 10.6, 10.7; design.md,
// "Structure checks" and "Limit checks"). They run on a document whose shape
// is already checked, in the order below, and return the first problem found.
// A structure problem names the rule and one Node_Id: the smallest in
// code-unit order when several are involved.
import { MAX_CHILDREN, MAX_DEPTH, MAX_LABELS, MAX_NODES, MAX_TEXT_LENGTH } from '../limits.ts';
import { childNodeId, startNodeId, type PreparedHeard } from '../node-id.ts';
import { codePointLength } from '../text/code-points.ts';
import { actionKey, buildIndex, heardKey } from '../tree/index.ts';
import type { LimitName, LoadError, MenuEdge, MenuNode, NodeId, TreeRule } from '../types.ts';
import type { ReadTree } from './v1.ts';

type HearingNode = Exclude<MenuNode, { readonly kind: 'start' }>;

function smallest(ids: Iterable<NodeId>): NodeId | null {
  let least: NodeId | null = null;
  for (const id of ids) if (least === null || id < least) least = id;
  return least;
}

function treeError(rule: TreeRule, nodeId: NodeId): LoadError {
  return { code: 'invalid_tree', rule, nodeId };
}

function heardOf(node: HearingNode): PreparedHeard {
  if (node.kind === 'prompt') return { kind: 'prompt', text: node.text };
  if (node.outcome === 'message') return { kind: 'outcome', outcome: 'message', text: node.text };
  return { kind: 'outcome', outcome: node.outcome };
}

// The twelve invalid_tree rules, in design.md's order.
export function checkStructure(tree: ReadTree): LoadError | null {
  const { companyId, nodes, edges } = tree;
  const byId = new Map<NodeId, MenuNode>();
  const repeated = new Set<NodeId>();
  for (const node of nodes) {
    if (byId.has(node.id)) repeated.add(node.id);
    byId.set(node.id, node);
  }
  // 1. Two Nodes with one id.
  const duplicate = smallest(repeated);
  if (duplicate !== null) return treeError('duplicate_node_id', duplicate);

  // 2. An Edge names a parent or child that isn't a Node.
  const unknown = smallest(edges.flatMap((edge) => [edge.parent, edge.child]).filter((id) => !byId.has(id)));
  if (unknown !== null) return treeError('unknown_node', unknown);

  // 3. Not exactly one Start_Node. With none, the id the Start_Node would
  //    have for this Company_Id is named.
  const starts = nodes.filter((node) => node.kind === 'start');
  const start = starts[0];
  if (starts.length !== 1 || start === undefined) {
    return treeError('start_count', smallest(starts.map((node) => node.id)) ?? startNodeId(companyId));
  }
  const startId = start.id;

  // 4. An Edge into the Start_Node.
  if (edges.some((edge) => edge.child === startId)) return treeError('start_has_parent', startId);

  const parentsOf = new Map<NodeId, number>();
  for (const edge of edges) parentsOf.set(edge.child, (parentsOf.get(edge.child) ?? 0) + 1);
  // 5. A non-start Node with no Edge into it.
  const orphan = smallest(nodes.filter((node) => node.kind !== 'start' && !parentsOf.has(node.id)).map((node) => node.id));
  if (orphan !== null) return treeError('no_parent', orphan);
  // 6. A Node with two or more Edges into it.
  const twoParents = smallest([...parentsOf].filter(([, count]) => count > 1).map(([id]) => id));
  if (twoParents !== null) return treeError('two_parents', twoParents);

  // 7. A Node not reachable from the Start_Node. With one parent each, that
  //    only happens in a cycle.
  const children = new Map<NodeId, NodeId[]>();
  for (const edge of edges) {
    const list = children.get(edge.parent);
    if (list === undefined) children.set(edge.parent, [edge.child]);
    else list.push(edge.child);
  }
  const reached = new Set<NodeId>([startId]);
  const queue: NodeId[] = [startId];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const child of children.get(id) ?? []) {
      if (!reached.has(child)) {
        reached.add(child);
        queue.push(child);
      }
    }
  }
  const unreached = smallest(nodes.map((node) => node.id).filter((id) => !reached.has(id)));
  if (unreached !== null) return treeError('cycle', unreached);

  // 8. An Outcome_Node with children.
  const parentOutcome = smallest(
    edges.filter((edge) => byId.get(edge.parent)?.kind === 'outcome').map((edge) => edge.parent),
  );
  if (parentOutcome !== null) return treeError('outcome_has_children', parentOutcome);

  // 9. A connect Edge not from the Start_Node, or another Edge from it.
  const misplaced = smallest(
    edges.filter((edge) => (edge.parent === startId) !== (edge.action.kind === 'connect')).map((edge) => edge.child),
  );
  if (misplaced !== null) return treeError('misplaced_connect', misplaced);

  // 10. First_Heard later than Last_Confirmed.
  const timeOrder = smallest(edges.filter((edge) => edge.firstHeard > edge.lastConfirmed).map((edge) => edge.child));
  if (timeOrder !== null) return treeError('first_heard_after_last_confirmed', timeOrder);

  // 11. Two children of one parent, through the same Action, that the Merge
  //     would match (Req 3.7).
  const siblings = new Map<string, NodeId[]>();
  for (const edge of edges) {
    const child = byId.get(edge.child);
    if (child === undefined) continue;
    const key = JSON.stringify([edge.parent, actionKey(edge.action), heardKey(child)]);
    const list = siblings.get(key);
    if (list === undefined) siblings.set(key, [edge.child]);
    else list.push(edge.child);
  }
  const matching = smallest([...siblings.values()].filter((ids) => ids.length > 1).flat());
  if (matching !== null) return treeError('matching_siblings', matching);

  // 12. A stored id that differs from the id recomputed from its parent, Edge
  //     and content, so a hand-edited file can't plant a false match.
  if (startId !== startNodeId(companyId)) return treeError('node_id_mismatch', startId);
  const wrongId = smallest(
    edges
      .filter((edge: MenuEdge) => {
        const child = byId.get(edge.child);
        return child !== undefined && child.kind !== 'start' && childNodeId(edge.parent, edge.action, heardOf(child)) !== child.id;
      })
      .map((edge) => edge.child),
  );
  if (wrongId !== null) return treeError('node_id_mismatch', wrongId);
  return null;
}

function limitError(limit: LimitName, value: number): LoadError {
  return { code: 'limit_exceeded', limit, value };
}

function tooLong(text: string): boolean {
  return codePointLength(text) > MAX_TEXT_LENGTH;
}

// The Limit checks, in design.md's order: Max_Nodes, Max_Depth, Max_Children,
// Max_Labels, Max_Text_Length. Run only on a tree that passed checkStructure.
export function checkLimits(tree: ReadTree): LoadError | null {
  if (tree.nodes.length > MAX_NODES) return limitError('max_nodes', MAX_NODES);
  const index = buildIndex(tree);
  if ([...index.depth.values()].some((depth) => depth > MAX_DEPTH)) return limitError('max_depth', MAX_DEPTH);
  if ([...index.childCount.values()].some((count) => count > MAX_CHILDREN)) {
    return limitError('max_children', MAX_CHILDREN);
  }
  const hearings = tree.nodes.filter((node): node is HearingNode => node.kind !== 'start');
  if (hearings.some((node) => node.labels.length > MAX_LABELS)) return limitError('max_labels', MAX_LABELS);
  const longNode = hearings.some(
    (node) => node.labels.some(tooLong) || ((node.kind === 'prompt' || node.outcome === 'message') && tooLong(node.text)),
  );
  const longAction = tree.edges.some(({ action }) =>
    action.kind === 'key' ? action.keys.length > MAX_TEXT_LENGTH : action.kind === 'speech' && tooLong(action.phrase),
  );
  if (longNode || longAction) return limitError('max_text_length', MAX_TEXT_LENGTH);
  return null;
}
