// The Route_Finder (Req 6, 7; design.md, "Route_Finder" and tie rule 4).
// The route does not depend on `now`; only the Trust_Score does (Req 6.13).
import { currentBranches } from './branch-status.ts';
import { MAX_TEXT_LENGTH } from './limits.ts';
import type { Result } from './result.ts';
import { codePointLength } from './text/code-points.ts';
import { buildIndex } from './tree/index.ts';
import { trustScore } from './trust.ts';
import type { MenuEdge, MenuNode, MenuTree, NodeId, RouteAction, RouteError, RouteResult, TimeValue } from './types.ts';

const INVALID_GOAL_LABEL: RouteError = Object.freeze({ code: 'invalid_goal_label' });
const INVALID_TIME: RouteError = Object.freeze({ code: 'invalid_time' });

// A Node carries the Goal_Label when one of its labels equals the query after
// trim() and toLowerCase() on both (Req 6.1).
function carries(node: MenuNode, query: string): boolean {
  return node.kind !== 'start' && node.labels.some((label) => label.trim().toLowerCase() === query);
}

// A route to a Node reached through Current_Branches only.
interface Candidate {
  readonly target: NodeId;
  readonly actions: readonly RouteAction[];
  readonly lastConfirmed: TimeValue; // earliest lastConfirmed along the route (Req 6.5)
  readonly lowestConfidence: number; // lowest Confidence on the route's Nodes (Req 7.1)
}

// Tie rule 4 (Req 6.3): later Last_Confirmed, then more Actions, then the
// smaller target Node_Id in code-unit order.
function better(a: Candidate, b: Candidate): boolean {
  if (a.lastConfirmed !== b.lastConfirmed) return a.lastConfirmed > b.lastConfirmed;
  if (a.actions.length !== b.actions.length) return a.actions.length > b.actions.length;
  return a.target < b.target;
}

function frozenAction(action: RouteAction): RouteAction {
  return Object.freeze({ ...action });
}

export function findRoute(tree: MenuTree, goalLabel: string, now: TimeValue): Result<RouteResult, RouteError> {
  const trimmed = goalLabel.trim();
  if (trimmed === '' || codePointLength(trimmed) > MAX_TEXT_LENGTH) {
    return Object.freeze({ ok: false, error: INVALID_GOAL_LABEL }); // Req 6.9
  }
  if (!Number.isSafeInteger(now) || now < 0) return Object.freeze({ ok: false, error: INVALID_TIME }); // Req 7.7
  const query = trimmed.toLowerCase();

  const index = buildIndex(tree);
  const current = currentBranches(index);
  const children = new Map<NodeId, MenuEdge[]>();
  for (const edge of index.parentEdge.values()) {
    if (!current.has(edge.child)) continue;
    const list = children.get(edge.parent);
    if (list === undefined) children.set(edge.parent, [edge]);
    else list.push(edge);
  }

  // Walk from the Start_Node through Current_Branches only (Req 6.2). The
  // Branch that leaves the Start_Node is the Connect_Action, left out of the
  // route (Req 6.4) but counted in its Last_Confirmed (Req 6.5).
  let best: Candidate | null = null;
  const stack: Candidate[] = [];
  const pushChildren = (from: NodeId, route: Candidate | null): void => {
    for (const edge of children.get(from) ?? []) {
      const node = index.nodes.get(edge.child);
      if (node === undefined || node.kind === 'start') continue;
      const actions = route === null || edge.action.kind === 'connect' ? (route?.actions ?? []) : [...route.actions, edge.action];
      stack.push({
        target: node.id,
        actions,
        lastConfirmed: Math.min(route?.lastConfirmed ?? edge.lastConfirmed, edge.lastConfirmed),
        lowestConfidence: Math.min(route?.lowestConfidence ?? node.confidence, node.confidence),
      });
    }
  };
  pushChildren(index.startId, null);
  for (let route = stack.pop(); route !== undefined; route = stack.pop()) {
    const node = index.nodes.get(route.target);
    if (node !== undefined && carries(node, query) && (best === null || better(route, best))) best = route;
    pushChildren(route.target, route);
  }

  if (best === null) {
    const anyCarries = tree.nodes.some((node) => carries(node, query));
    const reason = anyCarries ? 'only_superseded' : 'no_matching_goal'; // Req 6.7, 6.8
    return Object.freeze({ ok: true, value: Object.freeze({ kind: 'none', reason }) });
  }
  const actions = Object.freeze(best.actions.map(frozenAction));
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      kind: 'saved',
      targetNodeId: best.target,
      actions,
      lastConfirmed: best.lastConfirmed,
      trustScore: trustScore(best.lastConfirmed, best.lowestConfidence, now),
      keysAndWaitsOnly: actions.every((action) => action.kind === 'key' || action.kind === 'wait'), // Req 6.6
    }),
  });
}
