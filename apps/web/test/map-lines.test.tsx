// Every line on the map is drawn and stays drawn (docs/runs.md, 28 and 30 Nov):
// each drawn node carries its own handles, so React Flow never waits to
// measure it, and a line draws itself once, when its edge first appears.
import { buildMapView, emptyTree, merge } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, toCallPath, type CallEvent } from '@on-hold/protocol';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placeNew } from '../src/map/grid-layout.ts';
import { toFlow } from '../src/map/to-flow.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function heldView() {
  const start = emptyTree(DEMO_COMPANY_ID);
  if (!start.ok) throw new Error('no tree');
  const events = FIRST_RECORDING.main
    .filter((entry) => entry.offsetMs <= 14000)
    .map((entry, seq) => ({ ...entry.event, callId: 'c', seq, at: T0 + entry.offsetMs }) as CallEvent);
  const path = toCallPath(events);
  if (path === null) throw new Error('no path');
  const merged = merge(start.value, path);
  if (!merged.ok) throw new Error('no merge');
  const view = buildMapView(merged.value.tree, path);
  if (!view.ok) throw new Error('no view');
  return view.value;
}

describe('Map lines', () => {
  it('gives every drawn node its size and both handles, so no edge waits for a measurement', () => {
    const view = heldView();
    const flow = toFlow(view, placeNew(new Map(), view), { ring: 'chase', showConfirmed: false, signal: 'hold' });
    for (const node of [...flow.nodes, ...flow.stubNodes]) {
      expect(node.measured, node.id).toEqual({ width: node.width, height: node.height });
      expect(node.handles?.map((handle) => [handle.type, handle.position])).toEqual([
        ['target', 'top'],
        ['source', 'bottom'],
      ]);
      const [target, source] = node.handles ?? [];
      expect(target?.y).toBe(0);
      expect((source?.y ?? 0) + (source?.height ?? 0)).toBe(node.height);
    }
  });

  it('keeps every line on the page, the same element, through 10 s of ticks on hold, and draws each once', async () => {
    const source = new FakeEventSource();
    renderApp({ source });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
      await Promise.resolve();
    });
    for (const entry of FIRST_RECORDING.main) {
      act(() => void source.emit(entry.event as Parameters<FakeEventSource['emit']>[0]));
      if (entry.event.type === 'on_hold') break;
    }
    await advance(10);
    const lines = () => [...document.querySelectorAll('.react-flow__edge-path.kedge')];
    const first = lines();
    expect(first).toHaveLength(3); // Call start to Main menu, then keys 2 and 1
    for (let i = 0; i < 10; i += 1) {
      await advance(1000);
      const now = lines();
      expect(now).toHaveLength(3);
      now.forEach((line, index) => {
        expect(line).toBe(first[index]);
        expect(line.getAttribute('d')).toMatch(/^M/);
      });
    }
  });
});
