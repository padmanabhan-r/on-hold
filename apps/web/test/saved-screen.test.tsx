// The Saved menus and past calls screen (Req 8.4, 8.6, 8.7, 8.12).
import { emptyTree, merge, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, FIRST_RECORDING, toCallPath } from '@on-hold/protocol';
import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { STATUS_TEXT } from '../src/calls/status-text.ts';
import { formatDate, formatDateTime } from '../src/format.ts';
import {
  CALL_UNREADABLE_TEXT,
  NO_CALLS_TEXT,
  NO_MENUS_TEXT,
  TREE_UNREADABLE_TEXT,
} from '../src/routes/SavedScreen.tsx';
import { LocalStore, PAST_CALLS_KEY, TREE_KEY_PREFIX } from '../src/store/local-store.ts';
import type { PastCall } from '../src/store/past-calls.ts';
import { FakeStorage } from './support/fake-storage.ts';
import { recordingEvents } from './support/recording.ts';
import { renderApp } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function demoTree(): MenuTree {
  const start = emptyTree(DEMO_COMPANY_ID);
  const path = toCallPath(recordingEvents(FIRST_RECORDING, 'joined', 'call-1', T0));
  if (!start.ok || path === null) throw new Error('setup failed');
  const merged = merge(start.value, path);
  if (!merged.ok) throw new Error('merge failed');
  return merged.value.tree;
}

const CALLS: PastCall[] = [
  { id: 'call-1', date: T0, companyId: DEMO_COMPANY_ID, reason: 'Double charge', goalLabel: 'refunds', status: 'missed', holdSeconds: 36, summary: 'Nobody joined.' },
  { id: 'call-2', date: T0 + 86_400_000, companyId: DEMO_COMPANY_ID, reason: 'Refund again', goalLabel: 'refunds', status: 'ended', holdSeconds: 3725, summary: null },
];

function filledStorage(): FakeStorage {
  const storage = new FakeStorage();
  const store = new LocalStore(storage);
  store.saveTree(demoTree());
  for (const call of CALLS) store.savePastCall(call);
  return storage;
}

describe('Saved menus and past calls', () => {
  it('says there is nothing saved yet', () => {
    renderApp({ path: '/saved' });
    expect(screen.getByText(NO_MENUS_TEXT)).toBeTruthy();
    expect(screen.getByText(NO_CALLS_TEXT)).toBeTruthy();
  });

  it('lists saved menus by company and past calls newest first, with every field', () => {
    renderApp({ path: '/saved', storage: filledStorage() });
    expect(screen.getByRole('link', { name: `${DEMO_COMPANY_NAME} Fictional` })).toBeTruthy();
    const items = within(document.querySelector('.past-calls') as HTMLElement).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('.past-call__reason')?.textContent)).toEqual(['Refund again', 'Double charge']);
    const [newest, oldest] = items;
    expect(newest?.textContent).toContain(formatDateTime(CALLS[1]!.date));
    expect(newest?.textContent).toContain(DEMO_COMPANY_NAME);
    expect(newest?.textContent).toContain(`${STATUS_TEXT.ended} · Hold 1:02:05`);
    expect(oldest?.textContent).toContain(`${STATUS_TEXT.missed} · Hold 0:36`);
    expect(oldest?.textContent).toContain('Nobody joined.');
  });

  it('shows each saved company as a card with its map in miniature and when each branch was last confirmed', () => {
    renderApp({ path: '/saved', storage: filledStorage() });
    const card = document.querySelector('.company-card') as HTMLElement;
    expect(card.querySelector('svg.mini-map')).toBeTruthy();
    const dates = [...card.querySelectorAll('.company-card__date')].map((date) => date.textContent);
    const tree = demoTree();
    const keyed = tree.edges.filter((edge) => edge.action.kind !== 'connect');
    expect(dates).toEqual(keyed.map((edge) => `Confirmed ${formatDate(edge.lastConfirmed)}`));
  });

  it('opens a saved menu read-only, with each branch’s last confirmed date', async () => {
    const user = userEvent.setup();
    const tree = demoTree();
    renderApp({ path: '/saved', storage: filledStorage() });
    await user.click(screen.getByRole('link', { name: `${DEMO_COMPANY_NAME} Fictional` }));
    expect(window.location.pathname).toBe(`/saved/${DEMO_COMPANY_ID}`);
    const map = document.querySelector('.saved-map') as HTMLElement;
    await waitFor(() => {
      expect(map.querySelectorAll('.react-flow__node:not(.stub-node)')).toHaveLength(tree.nodes.length);
    });
    expect(map.querySelectorAll('.pager-ring')).toHaveLength(0);
    const dates = tree.edges.map((edge) => `Last confirmed ${formatDate(edge.lastConfirmed)}`);
    const branches = [...map.querySelectorAll('.map-list__date')].map((date) => date.textContent);
    expect(branches).toEqual(dates);
    expect(map.textContent).toContain(`Confirmed ${formatDate(tree.edges[0]!.lastConfirmed)}`);
    const buttons = within(map).queryAllByRole('button');
    expect(buttons.every((button) => button.classList.contains('react-flow__controls-button'))).toBe(true);
  });

  it('clears entries it cannot read, says so, and shows the rest', () => {
    const storage = filledStorage();
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, '{"version":99}');
    const stored = JSON.parse(storage.getItem(PAST_CALLS_KEY) ?? '[]') as unknown[];
    storage.setItem(PAST_CALLS_KEY, JSON.stringify([...stored, { id: 'broken' }]));
    renderApp({ path: '/saved', storage });
    expect(screen.getByText(TREE_UNREADABLE_TEXT)).toBeTruthy();
    expect(screen.getByText(CALL_UNREADABLE_TEXT)).toBeTruthy();
    expect(screen.getByText(NO_MENUS_TEXT)).toBeTruthy();
    expect(document.querySelectorAll('.past-call')).toHaveLength(2);
  });

  it('forgets every saved menu and past call after a confirmation', async () => {
    const user = userEvent.setup();
    const storage = filledStorage();
    renderApp({ path: '/saved', storage });
    await user.click(screen.getByRole('button', { name: 'Forget saved data' }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(storage.length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Forget saved data' }));
    await user.click(screen.getByRole('button', { name: 'Forget' }));
    expect(storage.length).toBe(0);
    expect(screen.getByText(NO_MENUS_TEXT)).toBeTruthy();
    expect(screen.getByText(NO_CALLS_TEXT)).toBeTruthy();
  });
});
