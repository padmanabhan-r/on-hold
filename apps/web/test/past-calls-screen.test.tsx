// Past calls, with one call's details and its own map (Req 8.2, 8.4, 8.7, 8.12).
import { emptyTree, merge, serializeTree, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, FIRST_RECORDING, toCallPath } from '@on-hold/protocol';
import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { STATUS_TEXT } from '../src/calls/status-text.ts';
import { formatDateTime } from '../src/format.ts';
import {
  CALL_UNREADABLE_TEXT,
  JOINED_TEXT,
  NO_CALLS_TEXT,
  NO_PERSON_TEXT,
  outcomeText,
  NO_PATH_TEXT,
  NO_SUCH_CALL_TEXT,
} from '../src/routes/PastCallsScreen.tsx';
import { LocalStore, PAST_CALLS_KEY, TREE_KEY_PREFIX } from '../src/store/local-store.ts';
import type { PastCall } from '../src/store/past-calls.ts';
import { FakeStorage } from './support/fake-storage.ts';
import { recordingEvents } from './support/recording.ts';
import { renderApp } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function demoPath(): CallPath {
  const path = toCallPath(recordingEvents(FIRST_RECORDING, 'joined', 'call-1', T0));
  if (path === null) throw new Error('setup failed');
  return path;
}

// A menu an older version saved for the company, with every call's menus in it.
function oldSavedTree(...paths: CallPath[]): MenuTree {
  const start = emptyTree(DEMO_COMPANY_ID);
  if (!start.ok) throw new Error('setup failed');
  let tree = start.value;
  for (const path of paths) {
    const merged = merge(tree, path);
    if (!merged.ok) throw new Error('merge failed');
    tree = merged.value.tree;
  }
  return tree;
}

const CALLS: PastCall[] = [
  { id: 'call-1', date: T0, companyId: DEMO_COMPANY_ID, reason: 'Double charge', goalLabel: 'refunds', status: 'missed', holdSeconds: 36, summary: 'Nobody joined.' },
  { id: 'call-2', date: T0 + 86_400_000, companyId: DEMO_COMPANY_ID, reason: 'Refund again', goalLabel: 'refunds', status: 'ended', holdSeconds: 3725, summary: null },
];

function filledStorage(calls: readonly PastCall[] = CALLS): FakeStorage {
  const storage = new FakeStorage();
  const store = new LocalStore(storage);
  storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, serializeTree(oldSavedTree(demoPath())));
  for (const call of calls) store.savePastCall(call);
  return storage;
}

describe('Past calls', () => {
  it('says there are none yet, with a way to make one', () => {
    renderApp({ path: '/app/calls' });
    expect(screen.getByText(NO_CALLS_TEXT)).toBeTruthy();
    // The way to make one is the sample call itself, as a proper button.
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Try a sample call' })).toBeTruthy();
  });

  it('lists calls newest first, each a link to its details with every field', () => {
    renderApp({ path: '/app/calls', storage: filledStorage() });
    const items = within(document.querySelector('.past-calls') as HTMLElement).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('.past-call__reason')?.textContent)).toEqual(['Refund again', 'Double charge']);
    const [newest, oldest] = items;
    expect(newest?.querySelector('a')?.getAttribute('href')).toBe('/app/calls/call-2');
    expect(newest?.textContent).toContain(formatDateTime(CALLS[1]!.date));
    expect(newest?.textContent).toContain(DEMO_COMPANY_NAME);
    expect(newest?.textContent).toContain(`${STATUS_TEXT.ended} · 1:02:05 on hold`);
    expect(oldest?.textContent).toContain(`${STATUS_TEXT.missed} · 0:36 on hold`);
    expect(oldest?.textContent).toContain('Nobody joined.');
  });

  it('opens a call’s details: summary, date, time on hold, how it ended, the reason, the path and its own map', async () => {
    const user = userEvent.setup();
    const withPath: PastCall = { ...CALLS[0]!, status: 'ended', summary: 'Reached Morgan in refunds.', path: demoPath(), answered: true, joined: true };
    renderApp({ path: '/app/calls', storage: filledStorage([withPath]) });
    await user.click(screen.getByRole('link', { name: /Double charge/ }));
    expect(window.location.pathname).toBe('/app/calls/call-1');
    expect(screen.getByRole('heading', { level: 1, name: `${DEMO_COMPANY_NAME} (fictional)` })).toBeTruthy();
    const main = screen.getByRole('main');
    expect(main.textContent).toContain(formatDateTime(T0));
    const facts = [...main.querySelectorAll('.call-detail__fact')].map((fact) => [
      fact.querySelector('dt')?.textContent,
      fact.querySelector('dd')?.textContent,
    ]);
    expect(facts).toEqual([
      ['How it ended', JOINED_TEXT],
      ['Time on hold', '0:36'],
      ['Why you called', 'Double charge'],
    ]);
    expect(main.textContent).toContain('Reached Morgan in refunds.');
    const steps = [...main.querySelectorAll('.map-list__step')].map((step) => step.textContent);
    expect(steps).toHaveLength(withPath.path!.steps.length);
    expect(steps[1]).toMatch(/^Pressed 2 /);
    const map = main.querySelector('.call-map') as HTMLElement;
    await waitFor(() => {
      expect(map.querySelectorAll('.react-flow__node:not(.stub-node)').length).toBeGreaterThan(0);
    });
    // The map is this call's path and nothing else: every node on it is lit.
    const lit = map.querySelectorAll('.mnode[data-state="active"], .mnode[data-state="here"]');
    expect(lit).toHaveLength(withPath.path!.steps.length + 1);
    expect(map.querySelectorAll('.mnode')).toHaveLength(withPath.path!.steps.length + 1);
    expect(screen.queryByRole('link', { name: /saved menu/i })).toBeNull();
    await user.click(document.querySelector('.back-link') as HTMLElement);
    expect(window.location.pathname).toBe('/app/calls');
  });

  it('says when a call’s path wasn’t kept, and when a call isn’t on this device', () => {
    const { unmount } = renderApp({ path: '/app/calls/call-2', storage: filledStorage() });
    // Neither the path nor a map: no other call's menu stands in for it.
    expect(screen.getAllByText(NO_PATH_TEXT)).toHaveLength(2);
    expect(document.querySelector('.call-map')).toBeNull();
    expect(screen.getByText('No summary was written for this call.')).toBeTruthy();
    unmount();
    renderApp({ path: '/app/calls/call-9', storage: filledStorage() });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Call not found');
    expect(screen.getByText(NO_SUCH_CALL_TEXT)).toBeTruthy();
  });

  it('says how each call really ended: joined, no person, missed or cut off', () => {
    const base = CALLS[1]!;
    expect(outcomeText({ ...base, answered: true, joined: true })).toBe(JOINED_TEXT);
    expect(outcomeText({ ...base, answered: false, joined: false })).toBe(NO_PERSON_TEXT);
    expect(outcomeText(base)).toBe(STATUS_TEXT.ended);
    expect(outcomeText({ ...base, status: 'missed', answered: true, joined: false })).toBe(STATUS_TEXT.missed);
    expect(outcomeText({ ...base, status: 'cut_off', answered: false })).toBe(STATUS_TEXT.cut_off);
  });

  it('clears calls it cannot read, says so, and shows the rest', () => {
    const storage = filledStorage();
    const stored = JSON.parse(storage.getItem(PAST_CALLS_KEY) ?? '[]') as unknown[];
    storage.setItem(PAST_CALLS_KEY, JSON.stringify([...stored, { id: 'broken' }]));
    renderApp({ path: '/app/calls', storage });
    expect(screen.getByText(CALL_UNREADABLE_TEXT)).toBeTruthy();
    expect(document.querySelectorAll('.past-call')).toHaveLength(2);
  });

  it('keeps the path a call took when it ends, so its details can show it', () => {
    const storage = new FakeStorage();
    const store = new LocalStore(storage);
    store.savePastCall({ ...CALLS[0]!, path: demoPath() });
    const read = store.readPastCalls();
    expect(read.cleared).toBe(false);
    expect(read.calls[0]?.path).toEqual(demoPath());
    // A stored path for another company is not this call's, so the entry is refused.
    storage.setItem(PAST_CALLS_KEY, JSON.stringify([{ ...CALLS[0]!, path: { ...demoPath(), companyId: 'other' } }]));
    expect(store.readPastCalls()).toEqual({ calls: [], cleared: true });
  });

  it('forgets every past call, and any menu an older version saved, after a confirmation', async () => {
    const user = userEvent.setup();
    const storage = filledStorage();
    renderApp({ path: '/app/calls', storage });
    await user.click(screen.getByRole('button', { name: 'Forget past calls' }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(storage.length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Forget past calls' }));
    await user.click(screen.getByRole('button', { name: 'Forget' }));
    expect(storage.length).toBe(0);
    expect(screen.getByText(NO_CALLS_TEXT)).toBeTruthy();
  });
});

// Regression, from the owner (2 Dec 2026): "We dont need to save menus - we
// just need to see past call." A past call's map was the company's saved map,
// with every earlier call's menus on it and this call's path lit. Now it is
// drawn from this call's own path alone.
describe("a past call's map", () => {
  // A second call that heard only the main menu and went to the queue on 3.
  function otherPath(): CallPath {
    const first = demoPath().steps[0]!;
    if (first.heard.kind !== 'prompt') throw new Error('setup failed');
    return {
      companyId: DEMO_COMPANY_ID,
      steps: [
        { ...first, at: T0 + 86_400_000, heard: { ...first.heard, heardAt: T0 + 86_401_000 } },
        { action: { kind: 'key', keys: '3' }, at: T0 + 86_420_000, heard: { kind: 'outcome', outcome: 'queue', heardAt: T0 + 86_425_000, confidence: 1, goalLabels: [] } },
      ],
    };
  }

  it('holds only that call’s steps, though other calls and an old saved menu hold more', async () => {
    const storage = new FakeStorage();
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, serializeTree(oldSavedTree(demoPath(), otherPath())));
    const store = new LocalStore(storage);
    store.savePastCall({ ...CALLS[0]!, path: demoPath() });
    store.savePastCall({ ...CALLS[1]!, path: otherPath() });
    renderApp({ path: '/app/calls/call-2', storage });
    const map = document.querySelector('.call-map') as HTMLElement;
    await waitFor(() => {
      expect(map.querySelectorAll('.mnode')).toHaveLength(otherPath().steps.length + 1);
    });
    // Start, the main menu and the queue: nothing from the first call's billing menu.
    expect([...map.querySelectorAll('.mnode')].map((node) => node.getAttribute('data-kind'))).toEqual(['start', 'prompt', 'outcome']);
    expect(map.querySelectorAll('.mnode:not([data-state="active"]):not([data-state="here"])')).toHaveLength(0);
  });
});
