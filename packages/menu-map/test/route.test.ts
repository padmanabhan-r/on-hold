import { describe, expect, it } from 'vitest';
import { emptyTree, findRoute, merge, treesEqual } from '../src/index.ts';
import type { Action, CallPath, HeardItem, MenuTree, RouteResult } from '../src/index.ts';

const COMPANY = 'demo-haunted-helpline';
const PROMPT = 'bfc7dc9f55cae58e997de3796699b047';
const QUEUE = '0adf7ee0b096e35a5ab62c07f6c9ce3a';

function mergeAll(paths: readonly CallPath[]): MenuTree {
  const empty = emptyTree(COMPANY);
  if (!empty.ok) throw new Error(`emptyTree failed: ${empty.error.rule}`);
  let tree = empty.value;
  for (const path of paths) {
    const result = merge(tree, path);
    if (!result.ok) throw new Error(`merge failed: ${result.error.code}`);
    tree = result.value.tree;
  }
  return tree;
}

function routeOf(tree: MenuTree, goal: string, now: number): RouteResult {
  const result = findRoute(tree, goal, now);
  if (!result.ok) throw new Error(`findRoute failed: ${result.error.code}`);
  return result.value;
}

function prompt(text: string, heardAt: number, confidence: number, goalLabels: readonly string[] = []): HeardItem {
  return { kind: 'prompt', text, heardAt, confidence, goalLabels };
}

function outcome(kind: 'queue' | 'person', heardAt: number, confidence: number, goalLabels: readonly string[]): HeardItem {
  return { kind: 'outcome', outcome: kind, heardAt, confidence, goalLabels };
}

function path(...steps: readonly (readonly [Action, number, HeardItem])[]): CallPath {
  return { companyId: COMPANY, steps: steps.map(([action, at, heard]) => ({ action, at, heard })) };
}

const CONNECT: Action = { kind: 'connect' };
const KEY_1: Action = { kind: 'key', keys: '1' };

// design.md, "Tie rules", worked example: calls A, B and C.
const callA = path(
  [CONNECT, 1000, prompt('Press one for refunds.', 1000, 0.9)],
  [KEY_1, 1005, outcome('queue', 1010, 0.8, ['Refunds '])],
);
const callB = path(
  [CONNECT, 1000, prompt('press 1 for refunds', 1000, 0.95, ['refunds', 'billing', 'sales'])],
  [KEY_1, 1005, outcome('person', 1010, 0.7, ['refunds'])],
);
const callC = path([CONNECT, 900, prompt('PRESS 1 FOR REFUNDS', 900, 0.99, ['Payments', 'accounts', 'zebra'])]);

describe('findRoute', () => {
  for (const [name, calls] of [
    ['B before C', [callA, callB, callC]],
    ['C before B', [callA, callC, callB]],
  ] as const) {
    it(`finds the worked example's route to queue, ${name}`, () => {
      const route = routeOf(mergeAll(calls), 'refunds', 3_601_000);
      expect(route).toMatchObject({
        kind: 'saved',
        targetNodeId: QUEUE,
        actions: [{ kind: 'key', keys: '1' }],
        lastConfirmed: 1000,
        keysAndWaitsOnly: true,
      });
      expect(route.kind === 'saved' && route.trustScore.toFixed(4)).toBe('0.7989');
    });
  }

  it('matches Goal_Labels ignoring case and spaces at both ends (Req 6.1)', () => {
    const route = routeOf(mergeAll([callA]), '  REFUNDS\t', 2000);
    expect(route).toMatchObject({ kind: 'saved', targetNodeId: QUEUE });
  });

  it('gives a route to a child of the Start_Node no Actions (Req 6.4)', () => {
    const tree = mergeAll([path([CONNECT, 1000, prompt('press 1 for refunds', 1000, 0.9, ['sales'])])]);
    expect(routeOf(tree, 'sales', 1000)).toMatchObject({ kind: 'saved', targetNodeId: PROMPT, actions: [], keysAndWaitsOnly: true });
  });

  it('sets keysAndWaitsOnly to false for a route with a Speech_Action (Req 6.6)', () => {
    const tree = mergeAll([
      path(
        [CONNECT, 1000, prompt('say what you need', 1000, 0.9)],
        [{ kind: 'wait' }, 1005, prompt('please say it again', 1006, 0.9)],
        [{ kind: 'speech', phrase: 'billing' }, 1010, outcome('queue', 1012, 0.9, ['billing'])],
      ),
    ]);
    expect(routeOf(tree, 'billing', 2000)).toMatchObject({
      kind: 'saved',
      actions: [{ kind: 'wait' }, { kind: 'speech', phrase: 'billing' }],
      keysAndWaitsOnly: false,
    });
  });

  it('returns no_matching_goal when no Node carries the Goal_Label (Req 6.7)', () => {
    expect(routeOf(mergeAll([callA]), 'billing', 2000)).toEqual({ kind: 'none', reason: 'no_matching_goal' });
  });

  it('returns only_superseded when every Node carrying the Goal_Label is below a Superseded_Branch (Req 6.8)', () => {
    // key 1 leads to queue and to person with equal Last_Confirmed; queue's
    // smaller Node_Id makes it current, so person's Branch is superseded.
    const tree = mergeAll([
      callA,
      path([CONNECT, 1000, prompt('press 1 for refunds', 1000, 0.9)], [KEY_1, 1005, outcome('person', 1010, 0.7, ['agent'])]),
    ]);
    expect(routeOf(tree, 'agent', 2000)).toEqual({ kind: 'none', reason: 'only_superseded' });
  });

  it('rejects a Goal_Label that is empty or longer than Max_Text_Length after trimming (Req 6.9)', () => {
    const tree = mergeAll([callA]);
    expect(findRoute(tree, ' \t ', 2000)).toEqual({ ok: false, error: { code: 'invalid_goal_label' } });
    expect(findRoute(tree, ` ${'a'.repeat(161)} `, 2000)).toEqual({ ok: false, error: { code: 'invalid_goal_label' } });
    expect(findRoute(tree, ` ${'a'.repeat(160)} `, 2000)).toEqual({ ok: true, value: { kind: 'none', reason: 'no_matching_goal' } });
  });

  it('scores a "now" before Last_Confirmed as if it were Last_Confirmed (Req 7.6)', () => {
    const tree = mergeAll([callA]);
    const atLastConfirmed = routeOf(tree, 'refunds', 1000);
    expect(atLastConfirmed.kind === 'saved' && atLastConfirmed.trustScore).toBe(0.8);
    expect(routeOf(tree, 'refunds', 0)).toEqual(atLastConfirmed);
  });

  it('rejects a "now" that is not a whole number from 0 to 2^53 - 1 and leaves the tree unchanged (Req 7.7)', () => {
    const tree = mergeAll([callA]);
    const before = structuredClone(tree);
    for (const now of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(findRoute(tree, 'refunds', now)).toEqual({ ok: false, error: { code: 'invalid_time' } });
    }
    expect(treesEqual(tree, before)).toBe(true);
  });
});
