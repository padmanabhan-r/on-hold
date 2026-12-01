// The options a menu offered and the call did not take, drawn as faint stubs.
import { emptyTree, merge } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, FIRST_RECORDING, toCallPath, type CallEvent } from '@on-hold/protocol';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStore, TREE_KEY_PREFIX } from '../src/store/local-store.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { FakeStorage } from './support/fake-storage.ts';
import { recordingEvents } from './support/recording.ts';
import { renderApp } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

// The stubs on the map, as "parent text start: key label".
const stubs = (root: ParentNode = document) =>
  [...root.querySelectorAll<HTMLElement>('.stub')].map((stub) => [stub.dataset.stubKey, stub.textContent]);
const stubKeysUnder = (menu: string) => {
  const id = [...document.querySelectorAll<HTMLElement>('.react-flow__node:not(.stub-node)')]
    .find((node) => node.getAttribute('aria-label')?.includes(menu))
    ?.querySelector<HTMLElement>('.mnode')?.dataset.nodeId;
  return [...document.querySelectorAll<HTMLElement>('.react-flow__node.stub-node')]
    .filter((node) => node.dataset.id?.startsWith(`stub:${String(id)}:`))
    .map((node) => node.querySelector<HTMLElement>('.stub')?.dataset.stubKey);
};

describe('Options not taken, on the live map', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: T0, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  });

  it('draws stubs for the keys not pressed, keeps the ring on the queue and leaves the Map_List alone', async () => {
    const source = new FakeEventSource();
    renderApp({ source });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start the sample call' }));
      await Promise.resolve();
    });
    for (const entry of FIRST_RECORDING.main) {
      act(() => void source.emit(entry.event as Parameters<FakeEventSource['emit']>[0]));
      if (entry.event.type === 'on_hold') break;
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(stubKeysUnder('power cut')).toEqual(['1', '3']);
    expect(stubKeysUnder('Billing and refunds. For a refund')).toEqual(['2', '3']);
    expect(stubs()).toEqual([
      ['1', 'Report a power cut'],
      ['3', 'Your meter is moving'],
      ['2', 'Pay a bill'],
      ['3', 'A bill sent'],
    ]);
    // Each short label ends on a whole word; the option as the menu said it stays in the title.
    expect([...document.querySelectorAll<HTMLElement>('.stub')].map((stub) => stub.title)).toEqual([
      'Report a power cut or flickering lights',
      'Your meter is moving on its own',
      'Pay a bill',
      'A bill sent to a former resident who still haunts the house',
    ]);
    // The ring is on the queue, never on a stub.
    const ring = document.querySelector('.pager-ring');
    expect(ring?.closest('.mnode')?.getAttribute('data-kind')).toBe('outcome');
    expect(document.querySelectorAll('.pager-ring')).toHaveLength(1);
    // Kept out of the accessible map and the Map_List.
    for (const node of document.querySelectorAll('.stub-node, .stub-edge-wrap')) {
      expect(node.getAttribute('aria-hidden')).toBe('true');
    }
    expect(document.querySelector('.map-list')?.textContent).not.toContain('Pay a bill');
    expect(document.querySelectorAll('.map-list__step')).toHaveLength(3);
    // No stub id is a Node_Id; every real id is 32 hex characters.
    const realIds = [...document.querySelectorAll<HTMLElement>('.mnode')].map((node) => node.dataset.nodeId);
    for (const id of realIds) expect(id).toMatch(/^[0-9a-f]{32}$/);
    for (const node of document.querySelectorAll<HTMLElement>('.stub-node')) {
      expect(realIds).not.toContain(node.dataset.id);
      expect(node.dataset.id?.startsWith('stub:')).toBe(true);
    }
    // No stub shares a cell with another stub or a real node.
    const boxes = [...document.querySelectorAll<HTMLElement>('.react-flow__node')].map((node) => node.style.transform);
    expect(new Set(boxes).size).toBe(boxes.length);
  });
});

describe('Options not taken, on the Saved map', () => {
  it('draws the stubs for a saved menu that has no active path', async () => {
    const storage = new FakeStorage();
    const start = emptyTree(DEMO_COMPANY_ID);
    const path = toCallPath(recordingEvents(FIRST_RECORDING, 'joined', 'call-1', T0) as CallEvent[]);
    if (!start.ok || path === null) throw new Error('setup failed');
    const merged = merge(start.value, path);
    if (!merged.ok) throw new Error('merge failed');
    new LocalStore(storage).saveTree(merged.value.tree);
    expect(storage.getItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID)).not.toBeNull();
    renderApp({ path: '/app/saved', storage });
    await userEvent.setup().click(screen.getByRole('link', { name: `${DEMO_COMPANY_NAME} Fictional` }));
    const map = document.querySelector('.saved-map') as HTMLElement;
    await waitFor(() => {
      expect(stubs(map).map(([key]) => key)).toEqual(['1', '3', '2', '3']);
    });
    expect(map.querySelectorAll('.pager-ring')).toHaveLength(0);
    expect(map.querySelector('.map-list')?.textContent).not.toContain('Pay a bill');
  });
});
