// The Local_Store over a fake Storage (Req 8.2 to 8.5, 8.12).
import { emptyTree, merge, serializeTree, type MenuTree } from '@on-hold/menu-map';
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

describe('LocalStore writes', () => {
  it('reports a write that fails', () => {
    const storage = new FakeStorage();
    storage.failWrites = true;
    expect(new LocalStore(storage).savePastCall(pastCall(1))).toBe(false);
    expect(new LocalStore(null).savePastCall(pastCall(1))).toBe(false);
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

  it('forgets every past call and any menu an older version saved, and nothing else', () => {
    const storage = new FakeStorage();
    const store = new LocalStore(storage);
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, serializeTree(demoTree()));
    store.savePastCall(pastCall(1));
    storage.setItem('other-app', 'keep');
    store.forgetAll();
    expect(storage.keys()).toEqual(['other-app']);
    expect(store.readPastCalls().calls).toEqual([]);
  });
});
