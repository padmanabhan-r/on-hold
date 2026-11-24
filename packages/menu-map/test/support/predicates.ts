// Named predicates of the menu-map properties. A property and its regression
// tests (test/regressions/) call the same predicate, so they check the same
// condition (Req 16.3). Each returns true when the property holds.
import { merge, sameText, treesEqual } from '../../src/index.ts';
import type { Action, CallPath, MenuNode, MenuTree, MergeOk, NodeId } from '../../src/index.ts';
import { digitSequence } from './digit-sequence.ts';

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
