// Saved menus and Past calls, with one call's details (Req 8.2, 8.4, 8.6, 8.7, 8.12).
import { emptyTree, merge, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, FIRST_RECORDING, toCallPath } from '@on-hold/protocol';
import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { STATUS_TEXT } from '../src/calls/status-text.ts';
import { formatDate, formatDateTime } from '../src/format.ts';
import {
  CALL_UNREADABLE_TEXT,
  JOINED_TEXT,
  NO_CALLS_TEXT,
  NO_PERSON_TEXT,
  outcomeText,
  NO_PATH_TEXT,
  NO_SUCH_CALL_TEXT,
} from '../src/routes/PastCallsScreen.tsx';
import { NO_MENUS_TEXT, TREE_UNREADABLE_TEXT } from '../src/routes/SavedScreen.tsx';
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

function demoTree(): MenuTree {
  const start = emptyTree(DEMO_COMPANY_ID);
  if (!start.ok) throw new Error('setup failed');
  const merged = merge(start.value, demoPath());
  if (!merged.ok) throw new Error('merge failed');
  return merged.value.tree;
}

const CALLS: PastCall[] = [
  { id: 'call-1', date: T0, companyId: DEMO_COMPANY_ID, reason: 'Double charge', goalLabel: 'refunds', status: 'missed', holdSeconds: 36, summary: 'Nobody joined.' },
  { id: 'call-2', date: T0 + 86_400_000, companyId: DEMO_COMPANY_ID, reason: 'Refund again', goalLabel: 'refunds', status: 'ended', holdSeconds: 3725, summary: null },
];

function filledStorage(calls: readonly PastCall[] = CALLS): FakeStorage {
  const storage = new FakeStorage();
  const store = new LocalStore(storage);
  store.saveTree(demoTree());
  for (const call of calls) store.savePastCall(call);
  return storage;
}

describe('Saved menus', () => {
  it('says there are none yet, with a way to make one', () => {
    renderApp({ path: '/app/saved' });
    expect(screen.getByText(NO_MENUS_TEXT)).toBeTruthy();
    // The way to make one is the sample call itself, as a proper button.
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Try a sample call' })).toBeTruthy();
  });

  it('shows each saved company as a card with its map in miniature and when each branch was last confirmed', () => {
    renderApp({ path: '/app/saved', storage: filledStorage() });
    const card = document.querySelector('.company-card') as HTMLElement;
    expect(within(card).getByRole('link', { name: `${DEMO_COMPANY_NAME} (fictional)` }).getAttribute('href')).toBe(
      `/app/saved/${DEMO_COMPANY_ID}`,
    );
    expect(card.querySelector('svg.mini-map')).toBeTruthy();
    const dates = [...card.querySelectorAll('.company-card__date')].map((date) => date.textContent);
    const keyed = demoTree().edges.filter((edge) => edge.action.kind !== 'connect');
    expect(dates).toEqual(keyed.map((edge) => `Confirmed ${formatDate(edge.lastConfirmed)}`));
    expect(document.querySelector('.past-call')).toBeNull();
  });

  it('opens a saved menu read-only, with each branch’s last confirmed date, and a way back', async () => {
    const user = userEvent.setup();
    const tree = demoTree();
    renderApp({ path: '/app/saved', storage: filledStorage() });
    await user.click(screen.getByRole('link', { name: `${DEMO_COMPANY_NAME} (fictional)` }));
    expect(window.location.pathname).toBe(`/app/saved/${DEMO_COMPANY_ID}`);
    expect(screen.getByRole('heading', { level: 1, name: `${DEMO_COMPANY_NAME} (fictional)` })).toBeTruthy();
    const map = document.querySelector('.saved-map') as HTMLElement;
    await waitFor(() => {
      expect(map.querySelectorAll('.react-flow__node:not(.stub-node)')).toHaveLength(tree.nodes.length);
    });
    expect(map.querySelectorAll('.pager-ring')).toHaveLength(0);
    const dates = tree.edges.map((edge) => `Last confirmed ${formatDate(edge.lastConfirmed)}`);
    expect([...map.querySelectorAll('.map-list__date')].map((date) => date.textContent)).toEqual(dates);
    expect(map.textContent).toContain(`Confirmed ${formatDate(tree.edges[0]!.lastConfirmed)}`);
    const buttons = within(map).queryAllByRole('button');
    expect(buttons.every((button) => button.classList.contains('react-flow__controls-button'))).toBe(true);
    const back = document.querySelector('.back-link') as HTMLElement;
    expect(back.textContent).toBe('Saved menus');
    await user.click(back);
    expect(window.location.pathname).toBe('/app/saved');
  });

  it('says so when a company has no saved menu on this device', () => {
    renderApp({ path: '/app/saved/another-company' });
    expect(screen.getByText('No saved menu for this company on this device.')).toBeTruthy();
  });

  it('clears a menu it cannot read and says so', () => {
    const storage = filledStorage();
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, '{"version":99}');
    renderApp({ path: '/app/saved', storage });
    expect(screen.getByText(TREE_UNREADABLE_TEXT)).toBeTruthy();
    expect(screen.getByText(NO_MENUS_TEXT)).toBeTruthy();
  });

  it('forgets every saved menu and past call after a confirmation', async () => {
    const user = userEvent.setup();
    const storage = filledStorage();
    renderApp({ path: '/app/saved', storage });
    await user.click(screen.getByRole('button', { name: 'Forget saved data' }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(storage.length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Forget saved data' }));
    await user.click(screen.getByRole('button', { name: 'Forget' }));
    expect(storage.length).toBe(0);
    expect(screen.getByText(NO_MENUS_TEXT)).toBeTruthy();
  });
});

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

  it('opens a call’s details: summary, date, time on hold, how it ended, the reason, the path and the map with that path lit', async () => {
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
    // Every node on the path this call took is lit.
    const lit = map.querySelectorAll('.mnode[data-state="active"], .mnode[data-state="here"]');
    expect(lit).toHaveLength(withPath.path!.steps.length + 1);
    expect(screen.getByRole('link', { name: 'Open the saved menu' }).getAttribute('href')).toBe(`/app/saved/${DEMO_COMPANY_ID}`);
    await user.click(document.querySelector('.back-link') as HTMLElement);
    expect(window.location.pathname).toBe('/app/calls');
  });

  it('says when a call’s path wasn’t kept, and when a call isn’t on this device', () => {
    const { unmount } = renderApp({ path: '/app/calls/call-2', storage: filledStorage() });
    expect(screen.getByText(NO_PATH_TEXT)).toBeTruthy();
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
});
