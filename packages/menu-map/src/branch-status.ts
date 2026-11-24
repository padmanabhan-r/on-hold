// Branch status (Req 5; design.md, "Branch status" and tie rule 3). Status is
// computed from the stored Last_Confirmed values, Outcome_Kinds and Node_Ids
// each time it is asked for, and never stored (Req 5.5).
import type { Result } from './result.ts';
import { actionKey, buildIndex, type TreeIndex } from './tree/index.ts';
import type { BranchStatus, BranchStatusError, MenuEdge, MenuNode, MenuTree, NodeId } from './types.ts';

// A Branch to a Prompt_Node or a Known_Outcome comes before one to `cut_off`
// or `unknown` (rule 3.1).
function leadsToKnown(node: MenuNode | undefined): boolean {
  if (node === undefined || node.kind === 'start') return false;
  return node.kind === 'prompt' || (node.outcome !== 'cut_off' && node.outcome !== 'unknown');
}

// True when `a` comes before `b` under tie rule 3: known before cut_off or
// unknown, then later lastConfirmed, then smaller child Node_Id in code-unit
// order. First_Heard is not used (Req 5.10).
function comesFirst(a: MenuEdge, b: MenuEdge, nodes: ReadonlyMap<NodeId, MenuNode>): boolean {
  const knownA = leadsToKnown(nodes.get(a.child));
  const knownB = leadsToKnown(nodes.get(b.child));
  if (knownA !== knownB) return knownA;
  if (a.lastConfirmed !== b.lastConfirmed) return a.lastConfirmed > b.lastConfirmed;
  return a.child < b.child;
}

// The child Node_Ids of the Current_Branches: one per parent Node and Action
// key (Req 5.2, 5.3, 5.4). Every other Branch is a Superseded_Branch.
export function currentBranches(index: TreeIndex): ReadonlySet<NodeId> {
  const groups = new Map<NodeId, Map<string, MenuEdge>>();
  for (const edge of index.parentEdge.values()) {
    let byAction = groups.get(edge.parent);
    if (byAction === undefined) {
      byAction = new Map();
      groups.set(edge.parent, byAction);
    }
    const key = actionKey(edge.action);
    const best = byAction.get(key);
    if (best === undefined || comesFirst(edge, best, index.nodes)) byAction.set(key, edge);
  }
  const current = new Set<NodeId>();
  for (const byAction of groups.values()) for (const edge of byAction.values()) current.add(edge.child);
  return current;
}

// The Branch_Status_Function (Req 5.6, 5.8): the status and times of the
// Branch into `childId`.
export function branchStatus(tree: MenuTree, childId: NodeId): Result<BranchStatus, BranchStatusError> {
  const index = buildIndex(tree);
  const edge = index.parentEdge.get(childId);
  if (edge === undefined) {
    const code = childId === index.startId && index.nodes.has(childId) ? 'start_node' : 'unknown_node';
    return Object.freeze({ ok: false, error: Object.freeze({ code, nodeId: childId }) });
  }
  const status = currentBranches(index).has(childId) ? 'current' : 'superseded';
  return Object.freeze({
    ok: true,
    value: Object.freeze({ status, firstHeard: edge.firstHeard, lastConfirmed: edge.lastConfirmed }),
  });
}
