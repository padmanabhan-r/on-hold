// The fixed grid and the Map_View to React Flow conversion (Req 4.2, 4.3).
import { buildMapView, emptyTree, merge, type CallPath, type MapView, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, toCallPath, type CallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { CELL_HEIGHT, CELL_WIDTH, placeNew, type Layout } from '../src/map/grid-layout.ts';
import { toFlow } from '../src/map/to-flow.ts';
import { recordingEvents } from './support/recording.ts';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

function start(): MenuTree {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) throw new Error('emptyTree failed');
  return tree.value;
}

function viewFor(tree: MenuTree, path: CallPath | null): MapView {
  if (path === null) {
    const view = buildMapView(tree);
    if (!view.ok) throw new Error('buildMapView failed');
    return view.value;
  }
  const merged = merge(tree, path);
  if (!merged.ok) throw new Error(`merge failed: ${merged.error.code}`);
  const view = buildMapView(merged.value.tree, path);
  if (!view.ok) throw new Error(`buildMapView failed: ${view.error.code}`);
  return view.value;
}

// The Map_View after each Call_Event that completes a Path_Step, as the Live
// call screen sees it during the First_Recording.
function growingViews(): MapView[] {
  const events = recordingEvents(FIRST_RECORDING, 'joined', 'call-1', T0);
  const views = [viewFor(start(), null)];
  const seen: CallEvent[] = [];
  for (const event of events) {
    seen.push(event);
    if (event.type === 'menu_heard' || event.type === 'on_hold' || event.type === 'person_detected') {
      views.push(viewFor(start(), toCallPath(seen)));
    }
  }
  return views;
}

// The grid cell a stub was drawn in, read back from its position.
function stubCells(view: MapView, layout: Layout): Map<string, { row: number; col: number }> {
  const flow = toFlow(view, layout, { ring: null, showConfirmed: false });
  return new Map(
    flow.stubNodes.map((stub) => [stub.id, { row: Math.floor(stub.position.y / CELL_HEIGHT), col: stub.position.x / CELL_WIDTH }]),
  );
}
// The first view that has the queue: the Cobweb Lane hold state.
function holdView(): MapView {
  const view = growingViews().find((candidate) => candidate.nodes.some((node) => node.kind === 'outcome'));
  if (view === undefined) throw new Error('no hold view');
  return view;
}
describe('placeNew', () => {
  it('fans each menu\'s options out in one row under it, in the menu\'s own order', () => {
    const view = holdView();
    const layout = placeNew(new Map(), view);
    const cells = view.nodes.map((node) => [node.kind, layout.get(node.id)]);
    expect(cells).toEqual([
      ['start', { row: 0, col: 0 }],
      ['prompt', { row: 1, col: 0 }], // the main menu
      ['prompt', { row: 2, col: 0 }], // billing, key 2: the middle slot
      ['outcome', { row: 3, col: -1 }], // the queue, key 1: the first slot
    ]);
    const stubs = [...stubCells(view, layout)].map(([id, cell]) => [id.split(':')[2], cell.row, cell.col]);
    expect(stubs).toEqual([
      ['1', 2, -1],
      ['3', 2, 1],
      ['2', 3, 0],
      ['3', 3, 1],
    ]);
  });
  it('puts a stub and the real node that later takes its key in the same cell', () => {
    let layout: Layout = new Map();
    const stubAt = new Map<string, { row: number; col: number }>();
    const checked: string[] = [];
    for (const view of growingViews()) {
      layout = placeNew(layout, view);
      for (const edge of view.edges) {
        if (edge.action.kind !== 'key') continue;
        const before = stubAt.get(`stub:${edge.parentId}:${edge.action.keys}`);
        if (before !== undefined) {
          expect(layout.get(edge.childId)).toEqual(before);
          checked.push(edge.childId);
        }
      }
      for (const [id, cell] of stubCells(view, layout)) stubAt.set(id, cell);
    }
    expect(checked.length).toBeGreaterThanOrEqual(2); // billing took stub 2, the queue took stub 1
  });
  it('never puts two nodes or stubs in one cell as the map grows', () => {
    let layout: Layout = new Map();
    for (const view of growingViews()) {
      layout = placeNew(layout, view);
      const cells = [...layout.values(), ...stubCells(view, layout).values()].map((c) => `${String(c.row)}:${String(c.col)}`);
      expect(new Set(cells).size).toBe(cells.length);
    }
  });
  it('moves a node that finds its slot taken to the nearest free cell', () => {
    const view = holdView();
    const layout = placeNew(new Map(), view);
    const queue = view.nodes.find((node) => node.kind === 'outcome');
    if (queue === undefined) throw new Error('no queue');
    const slot = layout.get(queue.id);
    const squatter = new Map([...layout].filter(([id]) => id !== queue.id));
    // A real node already holds the queue's slot, so the queue takes the next cell out.
    const other = view.nodes.find((node) => node.kind === 'start');
    if (other === undefined || slot === undefined) throw new Error('setup');
    squatter.set(other.id, slot);
    const next = placeNew(squatter, view);
    expect(next.get(queue.id)).toEqual({ row: slot.row, col: slot.col - 1 });
  });
  it('gives each key the menu text does not name its own slot, centred under the menu', () => {
    const events = recordingEvents(FIRST_RECORDING, null, 'call-1', T0);
    const first = toCallPath(events.slice(0, (events.findIndex((e) => e.type === 'menu_heard') ?? 0) + 1));
    if (first === null) throw new Error('no path');
    const main = first.steps[0];
    if (main === undefined || main.heard.kind !== 'prompt') throw new Error('no menu');
    const odd = (key: string, at: number) => ({
      companyId: DEMO_COMPANY_ID,
      steps: [
        { ...main, heard: { ...main.heard, text: 'Please hold while we find you a ghoul.' } },
        { action: { kind: 'key' as const, keys: key }, at, heard: { kind: 'outcome' as const, outcome: 'queue' as const, heardAt: at + 1, confidence: 0.9, goalLabels: [] } },
      ],
    });
    const one = merge(start(), odd('1', main.heard.heardAt + 1000));
    if (!one.ok) throw new Error(`merge failed ${one.error.code}`);
    const two = merge(one.value.tree, odd('2', main.heard.heardAt + 2000));
    if (!two.ok) throw new Error(`merge failed ${two.error.code}`);
    const view = viewFor(two.value.tree, odd('2', main.heard.heardAt + 2000));
    const layout = placeNew(new Map(), view);
    const rows = view.nodes.filter((node) => node.depth === 2).map((node) => layout.get(node.id)?.col);
    expect(rows.slice().sort()).toEqual([-0.5, 0.5]);
    expect(stubCells(view, layout).size).toBe(0);
  });
  it('keeps every drawn node in its cell, and at its position, as the map grows', () => {
    let layout: Layout = new Map();
    let previous: MapView | null = null;
    for (const view of growingViews()) {
      const next = placeNew(layout, view);
      expect(next.size).toBe(view.nodes.length);
      if (previous !== null) {
        const before = toFlow(previous, layout, { ring: null, showConfirmed: false });
        const after = new Map(toFlow(view, next, { ring: null, showConfirmed: false }).nodes.map((n) => [n.id, n]));
        for (const node of before.nodes) {
          const now = after.get(node.id);
          if (now !== undefined) expect(now.position, node.id).toEqual(node.position);
        }
        if (view.nodes.length > previous.nodes.length) {
          for (const node of previous.nodes) expect(after.has(node.id), node.id).toBe(true);
        }
      }
      layout = next;
      previous = view;
    }
  });

  it('gives a second branch its own column and leaves the first where it was', () => {
    const events = recordingEvents(FIRST_RECORDING, null, 'call-1', T0);
    // Up to the second menu: start, main menu, billing menu.
    const menus = events.flatMap((event, index) => (event.type === 'menu_heard' ? [index] : []));
    const first = toCallPath(events.slice(0, (menus[1] ?? 0) + 1));
    if (first === null) throw new Error('no path');
    const firstView = viewFor(start(), first);
    const layout = placeNew(new Map(), firstView);
    const mainMenu = first.steps[0];
    if (mainMenu === undefined) throw new Error('no step');
    const branch: CallPath = {
      companyId: DEMO_COMPANY_ID,
      steps: [
        mainMenu,
        { action: { kind: 'key', keys: '3' }, at: T0 + 4000, heard: { kind: 'outcome', outcome: 'queue', heardAt: T0 + 5000, confidence: 0.9, goalLabels: [] } },
      ],
    };
    const tree = merge(start(), first);
    if (!tree.ok) throw new Error('merge failed');
    const grown = viewFor(tree.value.tree, branch);
    const next = placeNew(layout, grown);
    for (const [id, cell] of layout) expect(next.get(id)).toEqual(cell);
    const outcome = grown.nodes.find((node) => node.kind === 'outcome');
    expect(outcome && next.get(outcome.id)).toEqual({ row: 2, col: 1 });
  });
});

describe('toFlow', () => {
  it('draws one node per Map_View node and one edge per Map_View edge, with the same ids', () => {
    const view = growingViews().at(-1);
    if (view === undefined) throw new Error('no views');
    const flow = toFlow(view, placeNew(new Map(), view), { ring: 'chase', showConfirmed: false });
    expect(flow.nodes.map((node) => node.id)).toEqual(view.nodes.map((node) => node.id));
    expect(flow.edges.map((edge) => [edge.id, edge.source, edge.target])).toEqual(
      view.edges.map((edge) => [edge.childId, edge.parentId, edge.childId]),
    );
    const ringed = flow.nodes.filter((node) => node.data.ring !== null);
    expect(ringed.map((node) => node.id)).toEqual(view.nodes.filter((node) => node.here).map((node) => node.id));
    expect(ringed).toHaveLength(1);
  });

  it('places nodes on the grid: x from the column, y from the row', () => {
    const view = growingViews().at(-1);
    if (view === undefined) throw new Error('no views');
    const layout = placeNew(new Map(), view);
    const flow = toFlow(view, layout, { ring: null, showConfirmed: true });
    for (const node of flow.nodes) {
      const cell = layout.get(node.id);
      if (cell === undefined) throw new Error('no cell');
      expect(node.position.x).toBeGreaterThanOrEqual(cell.col * CELL_WIDTH);
      expect(node.position.y).toBeGreaterThanOrEqual(cell.row * CELL_HEIGHT);
      expect(node.position.y).toBeLessThan((cell.row + 1) * CELL_HEIGHT);
    }
    const prompt = flow.nodes.find((node) => node.data.node.kind === 'prompt');
    expect(prompt?.data.confirmed).toBe(view.edges.find((edge) => edge.childId === prompt?.id)?.lastConfirmed);
  });
});
