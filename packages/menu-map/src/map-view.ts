// The Map_View_Builder (Req 8; design.md, "Map_View_Builder" and "Map_View").
// 1. An Active_Path is validated exactly as the Merge does, and the same
//    Path_Error is returned (Req 8.5).
// 2. The path is walked from the Start_Node, computing each step's child
//    Node_Id as the Merge does; the first step with no matching Branch gives
//    `not_in_tree` (Req 8.6).
// 3. Nodes are listed in the tree's canonical order (each after its parent),
//    Edges in the order of their child Nodes, with `status` from the same
//    currentBranches that branchStatus uses (Req 8.1, 8.2).
// The result is plain, deep-frozen data with no undefined values (Req 8.8).
import { currentBranches } from './branch-status.ts';
import { childNodeId } from './node-id.ts';
import { hasTooManyKeys, prepareStep } from './path/prepare.ts';
import { validatePath } from './path/validate.ts';
import type { Result } from './result.ts';
import { actionKey, buildIndex, heardKey, type TreeIndex } from './tree/index.ts';
import type {
  Action,
  CallPath,
  MapView,
  MapViewAction,
  MapViewEdge,
  MapViewNode,
  MenuNode,
  MenuTree,
  NodeId,
  PathError,
} from './types.ts';

// The Nodes and Edges an Active_Path passes through. Every Edge is named by
// its child Node_Id, since each non-start Node has exactly one Edge into it.
interface Walk {
  readonly active: ReadonlySet<NodeId>;
  readonly here: NodeId;
}

function notInTree(stepIndex: number): PathError {
  return Object.freeze({ code: 'not_in_tree', stepIndex });
}

// Matches each Path_Step to a Branch by the Merge's own matching (Req 8.3):
// the child Node_Id from the prepared step, then the same content check the
// Merge makes before it reuses a Node.
function walkPath(index: TreeIndex, path: CallPath): Result<Walk, PathError> {
  const active = new Set<NodeId>([index.startId]);
  let current = index.startId;
  for (const [i, step] of path.steps.entries()) {
    // The Merge stores nothing of a step with too many keys (Req 11.8).
    if (hasTooManyKeys(step.action)) return { ok: false, error: notInTree(i) };
    const prepared = prepareStep(step);
    const id = childNodeId(current, prepared.action, prepared.heard);
    const node = index.nodes.get(id);
    const edge = index.parentEdge.get(id);
    if (
      node === undefined ||
      edge === undefined ||
      edge.parent !== current ||
      actionKey(edge.action) !== actionKey(prepared.action) ||
      heardKey(node) !== heardKey(prepared.heard)
    ) {
      return { ok: false, error: notInTree(i) };
    }
    active.add(id);
    current = id;
  }
  return { ok: true, value: { active, here: current } };
}

function viewAction(action: Action): MapViewAction {
  switch (action.kind) {
    case 'connect':
    case 'wait':
      return Object.freeze({ kind: action.kind });
    case 'key':
      return Object.freeze({ kind: 'key', keys: action.keys });
    case 'speech':
      return Object.freeze({ kind: 'speech', phrase: action.phrase });
  }
}

function viewNode(node: MenuNode, index: TreeIndex, walk: Walk | null): MapViewNode {
  const base = {
    id: node.id,
    parentId: index.parentEdge.get(node.id)?.parent ?? null,
    depth: index.depth.get(node.id) ?? 0,
    active: walk?.active.has(node.id) ?? false,
    here: walk?.here === node.id,
  };
  if (node.kind === 'start') {
    return Object.freeze({
      ...base,
      kind: 'start',
      outcome: null,
      text: null,
      confidence: null,
      labels: Object.freeze([]),
    });
  }
  const labels = Object.freeze([...node.labels]);
  if (node.kind === 'prompt') {
    return Object.freeze({ ...base, kind: 'prompt', outcome: null, text: node.text, confidence: node.confidence, labels });
  }
  const text = node.outcome === 'message' ? node.text : null;
  return Object.freeze({ ...base, kind: 'outcome', outcome: node.outcome, text, confidence: null, labels });
}

export function buildMapView(tree: MenuTree, activePath?: CallPath): Result<MapView, PathError> {
  const index = buildIndex(tree);
  let walk: Walk | null = null;
  if (activePath !== undefined) {
    const error = validatePath(tree.companyId, activePath);
    if (error !== null) return Object.freeze({ ok: false, error });
    const walked = walkPath(index, activePath);
    if (!walked.ok) return Object.freeze(walked);
    walk = walked.value;
  }
  const current = currentBranches(index);
  const nodes = tree.nodes.map((node) => viewNode(node, index, walk));
  const edges = tree.edges.map(
    (edge): MapViewEdge =>
      Object.freeze({
        parentId: edge.parent,
        childId: edge.child,
        action: viewAction(edge.action),
        firstHeard: edge.firstHeard,
        lastConfirmed: edge.lastConfirmed,
        status: current.has(edge.child) ? 'current' : 'superseded',
        active: walk?.active.has(edge.child) ?? false,
      }),
  );
  return Object.freeze({
    ok: true,
    value: Object.freeze({ companyId: tree.companyId, nodes: Object.freeze(nodes), edges: Object.freeze(edges) }),
  });
}
