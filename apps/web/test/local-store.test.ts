// The Local_Store over a fake Storage (Req 8.1 to 8.5, 8.12).
import { emptyTree, merge, serializeTree, treesEqual, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, toCallPath } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { LocalStore, PAST_CALLS_KEY, TREE_KEY_PREFIX } from '../src/store/local-store.ts';
import { MAX_PAST_CALLS, type PastCall } from '../src/store/past-calls.ts';
import { FakeStorage } from './support/fake-storage.ts';
import { recordingEvents } from './support/recording.ts';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

function demoTree(): MenuTree {
  const start = emptyTree(DEMO_COMPANY_ID);
  const path = toCallPath(recordingEvents(FIRST_RECORDING, 'joined', 'call-1', T0));
  if (!start.ok || path === null) throw new Error('setup failed');
  const merged = merge(start.value, path);
  if (!merged.ok) throw new Error('merge failed');
  return merged.value.tree;
}

function pastCall(n: number, overrides: Partial<PastCall> = {}): PastCall {
  return {
    id: `call-${String(n)}`,
    date: T0 + n * 60_000,
    companyId: DEMO_COMPANY_ID,
    reason: 'I need a refund',
    goalLabel: 'refunds',
    status: 'ended',
    holdSeconds: 36,
    summary: null,
    ...overrides,
  };
}

describe('LocalStore trees', () => {
  it('gives an empty tree when nothing is stored, and the stored one after a save, replacing the last', () => {
    const storage = new FakeStorage();
    const store = new LocalStore(storage);
    const empty = store.loadTree(DEMO_COMPANY_ID);
    expect(empty.cleared).toBe(false);
    expect(empty.tree.nodes).toHaveLength(1);
    expect(store.saveTree(empty.tree)).toBe(true);
    const tree = demoTree();
    expect(store.saveTree(tree)).toBe(true);
    expect(storage.getItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID)).toBe(serializeTree(tree));
    expect(treesEqual(store.loadTree(DEMO_COMPANY_ID).tree, tree)).toBe(true);
    expect(store.savedTrees().trees.map((saved) => saved.companyId)).toEqual([DEMO_COMPANY_ID]);
  });

  it('removes a tree the Loader rejects and reports it', () => {
    const storage = new FakeStorage();
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, '{"version":1,');
    const store = new LocalStore(storage);
    const loaded = store.loadTree(DEMO_COMPANY_ID);
    expect(loaded.cleared).toBe(true);
    expect(loaded.tree.nodes).toHaveLength(1);
    expect(storage.getItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID)).toBeNull();
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, 'not json');
    expect(store.savedTrees()).toEqual({ trees: [], cleared: true });
    expect(storage.length).toBe(0);
  });

  it('reports a write that fails', () => {
    const storage = new FakeStorage();
    storage.failWrites = true;
    const store = new LocalStore(storage);
    expect(store.saveTree(demoTree())).toBe(false);
    expect(store.savePastCall(pastCall(1))).toBe(false);
    expect(new LocalStore(null).saveTree(demoTree())).toBe(false);
  });
});

describe('LocalStore past calls', () => {
  it('adds, updates by id, and keeps only the newest 50', () => {
    const storage = new FakeStorage();
    const store = new LocalStore(storage);
    for (let n = 1; n <= MAX_PAST_CALLS + 3; n += 1) expect(store.savePastCall(pastCall(n))).toBe(true);
    let { calls } = store.readPastCalls();
    expect(calls).toHaveLength(MAX_PAST_CALLS);
    expect(calls[0]?.id).toBe('call-4');
    expect(calls.at(-1)?.id).toBe(`call-${String(MAX_PAST_CALLS + 3)}`);
    store.savePastCall(pastCall(MAX_PAST_CALLS + 3, { summary: 'Reached the refunds team.' }));
    calls = store.readPastCalls().calls;
    expect(calls).toHaveLength(MAX_PAST_CALLS);
    expect(calls.at(-1)?.summary).toBe('Reached the refunds team.');
    expect(JSON.stringify(calls)).not.toMatch(/transcript/i);
  });

  it('removes entries that lack a field or have one of the wrong type, and keeps the rest', () => {
    const storage = new FakeStorage();
    const { reason: _dropped, ...noReason } = pastCall(2);
    storage.setItem(
      PAST_CALLS_KEY,
      JSON.stringify([pastCall(1), noReason, { ...pastCall(3), holdSeconds: '36' }, { ...pastCall(4), status: 'joined' }, pastCall(5)]),
    );
    const store = new LocalStore(storage);
    const loaded = store.readPastCalls();
    expect(loaded.cleared).toBe(true);
    expect(loaded.calls.map((call) => call.id)).toEqual(['call-1', 'call-5']);
    expect(store.readPastCalls()).toEqual({ calls: loaded.calls, cleared: false });
  });

  it('removes a list that is not JSON or not an array', () => {
    const storage = new FakeStorage();
    const store = new LocalStore(storage);
    for (const text of ['[{', '{"id":"x"}']) {
      storage.setItem(PAST_CALLS_KEY, text);
      expect(store.readPastCalls()).toEqual({ calls: [], cleared: true });
      expect(storage.getItem(PAST_CALLS_KEY)).toBeNull();
    }
  });

  it('forgets every saved tree and past call, and nothing else', () => {
    const storage = new FakeStorage();
    const store = new LocalStore(storage);
    store.saveTree(demoTree());
    store.savePastCall(pastCall(1));
    storage.setItem('other-app', 'keep');
    store.forgetAll();
    expect(storage.keys()).toEqual(['other-app']);
    expect(store.savedTrees().trees).toEqual([]);
    expect(store.readPastCalls().calls).toEqual([]);
  });
});
