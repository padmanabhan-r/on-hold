import { describe, expect, it } from 'vitest';
import { branchStatus, emptyTree, merge, treesEqual } from '../src/index.ts';
import type { CallPath, HeardItem, MenuTree, NodeId, OutcomeKind } from '../src/index.ts';

const COMPANY = 'demo-haunted-helpline';

function startTree(): MenuTree {
  const result = emptyTree(COMPANY);
  if (!result.ok) throw new Error(`emptyTree failed: ${result.error.rule}`);
  return result.value;
}

function mergeAll(paths: readonly CallPath[]): MenuTree {
  let tree = startTree();
  for (const path of paths) {
    const result = merge(tree, path);
    if (!result.ok) throw new Error(`merge failed: ${result.error.code}`);
    expect(result.value.limitReports).toEqual([]);
    tree = result.value.tree;
  }
  return tree;
}

function outcome(kind: Exclude<OutcomeKind, 'message'>, heardAt: number): HeardItem {
  return { kind: 'outcome', outcome: kind, heardAt, confidence: 0.8, goalLabels: [] };
}

// connect at `t` to "press 1 for refunds", then key 1 at t + 5 to `then`.
function call(t: number, then: Exclude<OutcomeKind, 'message'>): CallPath {
  return {
    companyId: COMPANY,
    steps: [
      {
        action: { kind: 'connect' },
        at: t,
        heard: { kind: 'prompt', text: 'press 1 for refunds', heardAt: t, confidence: 0.9, goalLabels: [] },
      },
      { action: { kind: 'key', keys: '1' }, at: t + 5, heard: outcome(then, t + 10) },
    ],
  };
}

function idOf(tree: MenuTree, kind: OutcomeKind): NodeId {
  const node = tree.nodes.find((n) => n.kind === 'outcome' && n.outcome === kind);
  if (node === undefined) throw new Error(`no ${kind} node`);
  return node.id;
}

function statusOf(tree: MenuTree, id: NodeId): string {
  const result = branchStatus(tree, id);
  if (!result.ok) throw new Error(`branchStatus failed: ${result.error.code}`);
  return result.value.status;
}

describe('branchStatus', () => {
  it('keeps a Branch to a Known_Outcome current when a cut_off Branch has a later Last_Confirmed (Req 5.2)', () => {
    const tree = mergeAll([call(1000, 'queue'), call(2000, 'cut_off')]);
    expect(statusOf(tree, idOf(tree, 'queue'))).toBe('current');
    expect(statusOf(tree, idOf(tree, 'cut_off'))).toBe('superseded');
  });

  it('takes the latest Branch when every Branch leads to cut_off or unknown (Req 5.3)', () => {
    const tree = mergeAll([call(1000, 'cut_off'), call(2000, 'unknown')]);
    expect(statusOf(tree, idOf(tree, 'unknown'))).toBe('current');
    expect(statusOf(tree, idOf(tree, 'cut_off'))).toBe('superseded');
  });

  it('breaks a Last_Confirmed tie among cut_off and unknown Branches by the smaller Node_Id (Req 5.3)', () => {
    const tree = mergeAll([call(1000, 'cut_off'), call(1000, 'unknown')]);
    const [smaller, larger] = [idOf(tree, 'cut_off'), idOf(tree, 'unknown')].sort();
    expect(statusOf(tree, smaller!)).toBe('current');
    expect(statusOf(tree, larger!)).toBe('superseded');
  });

  it('returns the status with First_Heard and Last_Confirmed (Req 5.6)', () => {
    const tree = mergeAll([call(1000, 'queue'), call(900, 'queue')]);
    expect(branchStatus(tree, idOf(tree, 'queue'))).toEqual({
      ok: true,
      value: { status: 'current', firstHeard: 905, lastConfirmed: 1005 },
    });
  });

  it('names an id that is not in the tree, and the Start_Node id, as errors (Req 5.8)', () => {
    const tree = mergeAll([call(1000, 'queue')]);
    const before = structuredClone(tree);
    const missing = '0'.repeat(32);
    const start = tree.nodes[0]?.id ?? '';
    expect(branchStatus(tree, missing)).toEqual({ ok: false, error: { code: 'unknown_node', nodeId: missing } });
    expect(branchStatus(tree, start)).toEqual({ ok: false, error: { code: 'start_node', nodeId: start } });
    expect(treesEqual(tree, before)).toBe(true);
  });
});
