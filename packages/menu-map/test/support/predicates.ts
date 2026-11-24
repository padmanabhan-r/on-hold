// Named predicates of the menu-map properties. A property and its regression
// tests (test/regressions/) call the same predicate, so they check the same
// condition (Req 16.3). Each returns true when the property holds.
import {
  branchStatus,
  findRoute,
  LIMIT_REPORT_ORDER,
  loadTree,
  MAX_TEXT_LENGTH,
  merge,
  sameText,
  serializeTree,
  treesEqual,
} from '../../src/index.ts';
import type {
  Action,
  CallPath,
  HeardItem,
  LimitName,
  MenuEdge,
  MenuNode,
  MenuTree,
  MergeOk,
  NodeId,
  RouteAction,
} from '../../src/index.ts';
import { digitSequence } from './digit-sequence.ts';
import { checkTreeLimits } from './invariants.ts';

// Property 4: The Text_Matcher is symmetric (Req 3.3).
export function textMatcherIsSymmetric(a: string, b: string): boolean {
  return sameText(a, b) === sameText(b, a);
}

// Property 8: Different digit sequences never match (Req 3.11).
export function differentDigitSequencesNeverMatch(a: string, b: string): boolean {
  return digitSequence(a) === digitSequence(b) || !sameText(a, b);
}

// Property 10: The Text_Matcher is transitive (Req 3.15).
export function textMatcherIsTransitive(a: string, b: string, c: string): boolean {
  return !(sameText(a, b) && sameText(b, c)) || sameText(a, c);
}

// Property 40: Allowed differences are judged the same (Req 3.2, 3.16, 3.17,
// 3.18). `b` is a variant of `a` made by variantArb.
export function allowedDifferencesJudgedSame(a: string, b: string): boolean {
  return sameText(a, b);
}

// ---------------------------------------------------------------------------
// Merge properties

// Req 3.9: two Actions are the same Action.
export function sameAction(a: Action, b: Action): boolean {
  switch (a.kind) {
    case 'connect':
    case 'wait':
      return b.kind === a.kind;
    case 'key':
      return b.kind === 'key' && a.keys === b.keys;
    case 'speech':
      return b.kind === 'speech' && sameText(a.phrase, b.phrase);
  }
}

// The merge properties take paths their generators build as Valid_Call_Paths.
// A Path_Error for one breaks Req 2.4 (or the generator), so it fails the
// test with its code rather than letting the case pass unchecked.
function mergeValid(tree: MenuTree, path: CallPath): MergeOk {
  const result = merge(tree, path);
  if (!result.ok) {
    throw new Error(`expected a Valid_Call_Path, got ${result.error.code} at step ${String(result.error.stepIndex)}`);
  }
  return result.value;
}

// Property 11: Merging the same path twice changes nothing (Req 4.7).
export function mergingTwiceChangesNothing(tree: MenuTree, path: CallPath): boolean {
  const once = mergeValid(tree, path).tree;
  return treesEqual(mergeValid(once, path).tree, once);
}

// Property 12: No known branch is lost (Req 4.8). Every Node of `tree` is in
// the result with the same id, kind and Outcome_Kind and at least its labels;
// every Edge with the same parent, child and Action (Req 3.9).
export function noKnownBranchIsLost(tree: MenuTree, path: CallPath): boolean {
  const after = mergeValid(tree, path).tree;
  const nodes = new Map<NodeId, MenuNode>(after.nodes.map((node) => [node.id, node]));
  const nodesKept = tree.nodes.every((node) => {
    const kept = nodes.get(node.id);
    if (kept === undefined || kept.kind !== node.kind) return false;
    if (node.kind === 'start' || kept.kind === 'start') return true;
    if (node.kind === 'outcome' && (kept.kind !== 'outcome' || kept.outcome !== node.outcome)) return false;
    return node.labels.every((label) => kept.labels.includes(label));
  });
  const edgesKept = tree.edges.every((edge) =>
    after.edges.some((kept) => kept.parent === edge.parent && kept.child === edge.child && sameAction(kept.action, edge.action)),
  );
  return nodesKept && edgesKept;
}

// Property 15: A prefix first, then the whole path, ends where the whole path
// ends (Req 4.11). `prefixLength` is from 1 to the path's length.
export function prefixThenWholeEndsWhereWholeEnds(tree: MenuTree, path: CallPath, prefixLength: number): boolean {
  const prefix: CallPath = { ...path, steps: path.steps.slice(0, prefixLength) };
  const stepwise = mergeValid(mergeValid(tree, prefix).tree, path).tree;
  return treesEqual(stepwise, mergeValid(tree, path).tree);
}

// Property 14: Diverging paths merge in either order (Req 4.10). Returns null
// when one of the four merges reports a Limit, which Req 4.10 leaves out.
export function divergingPathsMergeInEitherOrder(tree: MenuTree, p: CallPath, q: CallPath): boolean | null {
  const withP = mergeValid(tree, p);
  const withQ = mergeValid(tree, q);
  const pThenQ = mergeValid(withP.tree, q);
  const qThenP = mergeValid(withQ.tree, p);
  if ([withP, withQ, pThenQ, qThenP].some((result) => result.limitReports.length > 0)) return null;
  return treesEqual(pThenQ.tree, qThenP.tree);
}

// ---------------------------------------------------------------------------
// Branch status and route properties

function isCurrent(tree: MenuTree, child: NodeId): boolean {
  const result = branchStatus(tree, child);
  return result.ok && result.value.status === 'current';
}

// A Branch to a Prompt_Node or a Known_Outcome (not `cut_off` or `unknown`).
function leadsToKnown(node: MenuNode | undefined): boolean {
  if (node === undefined || node.kind === 'start') return false;
  return node.kind === 'prompt' || (node.outcome !== 'cut_off' && node.outcome !== 'unknown');
}

// The stored Node matches the Heard_Item (Req 3.6, 3.10, 3.12). The heard
// text is trimmed as the Merge prepares it; a merge with no Limit_Report cut
// no text.
function heardMatches(node: MenuNode, heard: HeardItem): boolean {
  if (node.kind === 'start' || node.kind !== heard.kind) return false;
  if (node.kind === 'prompt' && heard.kind === 'prompt') return sameText(node.text, heard.text.trim());
  if (node.kind !== 'outcome' || heard.kind !== 'outcome' || node.outcome !== heard.outcome) return false;
  return node.outcome !== 'message' || heard.outcome !== 'message' || sameText(node.text, heard.text.trim());
}

// Property 18: A newer call's branches become current (Req 5.7). Every time
// in `path` is later than every time in `tree`. Returns null when the merge
// reports a Limit, which Req 5.7 leaves out.
export function newerCallBranchesBecomeCurrent(tree: MenuTree, path: CallPath): boolean | null {
  const merged = mergeValid(tree, path);
  if (merged.limitReports.length > 0) return null;
  const after = merged.tree;
  const nodes = new Map<NodeId, MenuNode>(after.nodes.map((node) => [node.id, node]));
  let current = after.nodes[0]?.id;
  for (const step of path.steps) {
    const action: Action = step.action.kind === 'speech' ? { kind: 'speech', phrase: step.action.phrase.trim() } : step.action;
    const passed = after.edges.filter((edge) => {
      const child = nodes.get(edge.child);
      return edge.parent === current && sameAction(edge.action, action) && child !== undefined && heardMatches(child, step.heard);
    });
    const edge = passed[0];
    if (passed.length !== 1 || edge === undefined) return false; // the merged path is not in the tree
    if (leadsToKnown(nodes.get(edge.child)) && !isCurrent(after, edge.child)) return false;
    current = edge.child;
  }
  return true;
}

// The current child of each parent Node and Action (Req 3.9) that has a
// Branch to a Prompt_Node or a Known_Outcome, by branchStatus.
function currentOfKnownGroups(tree: MenuTree): { readonly edge: MenuEdge; readonly current: NodeId | null }[] {
  const nodes = new Map<NodeId, MenuNode>(tree.nodes.map((node) => [node.id, node]));
  const groups: MenuEdge[][] = [];
  for (const edge of tree.edges) {
    const group = groups.find((g) => g[0]?.parent === edge.parent && sameAction(g[0].action, edge.action));
    if (group === undefined) groups.push([edge]);
    else group.push(edge);
  }
  return groups
    .filter((group) => group.some((edge) => leadsToKnown(nodes.get(edge.child))))
    .map((group) => {
      const current = group.filter((edge) => isCurrent(tree, edge.child));
      return { edge: group[0]!, current: current.length === 1 ? current[0]!.child : null };
    });
}

// Property 19: An older call never changes the current branch (Req 5.10).
// Every time in `path` is earlier than every time in `tree`. Returns null
// when the merge reports a Limit, which Req 5.10 leaves out.
export function olderCallNeverChangesCurrentBranch(tree: MenuTree, path: CallPath): boolean | null {
  const merged = mergeValid(tree, path);
  if (merged.limitReports.length > 0) return null;
  const after = merged.tree;
  return currentOfKnownGroups(tree).every(({ edge, current }) => {
    if (current === null) return false; // not exactly one Current_Branch in the group (Req 5.4)
    const now = after.edges.filter(
      (e) => e.parent === edge.parent && sameAction(e.action, edge.action) && isCurrent(after, e.child),
    );
    return now.length === 1 && now[0]?.child === current;
  });
}

function carriesGoal(node: MenuNode | undefined, goal: string): boolean {
  const query = goal.trim().toLowerCase();
  return node !== undefined && node.kind !== 'start' && node.labels.some((label) => label.trim().toLowerCase() === query);
}

// The one Current_Branch under `parent` for `action`, or null.
function currentBranchFor(tree: MenuTree, parent: NodeId | undefined, action: Action): MenuEdge | null {
  const found = tree.edges.filter((edge) => edge.parent === parent && sameAction(edge.action, action) && isCurrent(tree, edge.child));
  return found.length === 1 ? (found[0] ?? null) : null;
}

// Property 20: A saved route exists in the tree (Req 6.10). `goal` and `now`
// are valid, so findRoute must return a Route_Result.
export function savedRouteExistsInTree(tree: MenuTree, goal: string, now: number): boolean {
  const result = findRoute(tree, goal, now);
  if (!result.ok) return false;
  const route = result.value;
  if (route.kind !== 'saved') return true;
  const nodes = new Map<NodeId, MenuNode>(tree.nodes.map((node) => [node.id, node]));
  let at = tree.nodes[0]?.id;
  let earliest = Number.POSITIVE_INFINITY;
  for (const action of [{ kind: 'connect' } as const, ...route.actions]) {
    const edge = currentBranchFor(tree, at, action);
    if (edge === null) return false;
    earliest = Math.min(earliest, edge.lastConfirmed);
    at = edge.child;
  }
  const actions: readonly Action[] = route.actions;
  return (
    carriesGoal(at === undefined ? undefined : nodes.get(at), goal) &&
    earliest === route.lastConfirmed &&
    actions.every((action) => action.kind !== 'connect') &&
    route.actions.length <= 11 &&
    route.keysAndWaitsOnly === !route.actions.some((action) => action.kind === 'speech')
  );
}

function sameRouteActions(a: readonly RouteAction[], b: readonly RouteAction[]): boolean {
  return (
    a.length === b.length &&
    a.every((action, i) => {
      const other = b[i];
      if (other === undefined || other.kind !== action.kind) return false;
      if (action.kind === 'key') return other.kind === 'key' && other.keys === action.keys;
      if (action.kind === 'speech') return other.kind === 'speech' && other.phrase === action.phrase;
      return true;
    })
  );
}

// Property 25: Trust never rises as time passes (Req 7.3). `goal`, `n1` and
// `n2` are valid and n1 <= n2.
export function trustNeverRisesAsTimePasses(tree: MenuTree, goal: string, n1: number, n2: number): boolean {
  const first = findRoute(tree, goal, n1);
  const second = findRoute(tree, goal, n2);
  if (!first.ok || !second.ok) return false;
  const [r1, r2] = [first.value, second.value];
  if (r1.kind !== 'saved' || r2.kind !== 'saved' || !sameRouteActions(r1.actions, r2.actions)) return true;
  return r2.trustScore <= r1.trustScore;
}

// ---------------------------------------------------------------------------
// Saving and loading properties

// The numbers of a Node or Edge, in a fixed order, for comparison under Object.is.
function numbersOf(item: MenuNode | MenuEdge): number[] {
  if ('parent' in item) return [item.firstHeard, item.lastConfirmed];
  return item.kind === 'start' ? [] : [item.confidence, item.heardAt];
}

function sameNumbers(a: readonly (MenuNode | MenuEdge)[], b: readonly (MenuNode | MenuEdge)[]): boolean {
  return (
    a.length === b.length &&
    a.every((item, i) => {
      const other = b[i];
      if (other === undefined) return false;
      const x = numbersOf(item);
      const y = numbersOf(other);
      return x.length === y.length && x.every((n, j) => Object.is(n, y[j]));
    })
  );
}

// Property 32: Save then load gives the same tree (Req 9.5). Every time and
// Confidence loads back as the same number under Object.is, so -0 and 0 count
// as different.
export function saveThenLoadGivesSameTree(tree: MenuTree): boolean {
  const loaded = loadTree(serializeTree(tree));
  if (!loaded.ok) return false;
  return (
    treesEqual(loaded.value, tree) &&
    sameNumbers(loaded.value.nodes, tree.nodes) &&
    sameNumbers(loaded.value.edges, tree.edges)
  );
}

// The Limits that stop a merge at the step that would break them (Req 11.3).
const STOPPING_LIMITS: ReadonlySet<LimitName> = new Set<LimitName>(['max_depth', 'max_children', 'max_nodes']);

// The Limit_Reports of one merge are in rising step index, same-step reports
// in LIMIT_REPORT_ORDER with no Limit twice (so at most one max_text_length
// per step), and none after the step where the merge stopped (Req 11.9).
function reportsInOrder(result: MergeOk, path: CallPath): boolean {
  const reports = result.limitReports;
  const rank = (limit: LimitName): number => LIMIT_REPORT_ORDER.indexOf(limit);
  const ordered = reports.every((report, i) => {
    const before = reports[i - 1];
    if (before === undefined) return true;
    return before.stepIndex < report.stepIndex || (before.stepIndex === report.stepIndex && rank(before.limit) < rank(report.limit));
  });
  // The merge stops at a step that breaks a structural Limit, at a step whose
  // Key_Action is too long (Req 11.8), or before a collision step; otherwise
  // it runs to the last step.
  const stops = [path.steps.length - 1];
  const structural = reports.find((report) => STOPPING_LIMITS.has(report.limit));
  if (structural !== undefined) stops.push(structural.stepIndex);
  const longKeys = path.steps.findIndex((step) => step.action.kind === 'key' && step.action.keys.length > MAX_TEXT_LENGTH);
  if (longKeys >= 0) stops.push(longKeys);
  if (result.collision !== null) stops.push(result.collision.stepIndex - 1);
  const stop = Math.min(...stops);
  return ordered && reports.every((report) => report.stepIndex >= 0 && report.stepIndex <= stop);
}

// Property 36: Limits hold after any run of merges (Req 11.6). `tree` is
// within every Limit. A merge that returns a Path_Error keeps the tree.
export function limitsHoldAfterMerges(tree: MenuTree, paths: readonly CallPath[]): boolean {
  let current = tree;
  for (const path of paths) {
    const result = merge(current, path);
    if (!result.ok) continue;
    if (!reportsInOrder(result.value, path)) return false;
    current = result.value.tree;
  }
  return checkTreeLimits(current).length === 0 && loadTree(serializeTree(current)).ok;
}
