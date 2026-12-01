// Regression, from the second demo call on the saved route: while the call
// was on hold, the Live_Map drew two branches for key 1 under the billing
// menu, the hold and, dimmed in the cell beside it, the person who answered
// on the first call, so key 1's badge showed twice. A person who answers after
// the hold is the same ending one stage on, so a route keeps one ending, and
// the stage the call is at takes that ending's cell.
import { emptyTree, merge, type MapView, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { createCallState, reduceCall, type CallState } from '../src/calls/call-state.ts';
import { placeNew, type Layout } from '../src/map/grid-layout.ts';

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const HOUR = 3_600_000;

function empty(): MenuTree {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) throw new Error('emptyTree failed');
  return tree.value;
}

// The First_Recording's main entries, then its joined ending, as one call's Call_Events.
function demoCall(callId: string, t0: number): CallEvent[] {
  const last = FIRST_RECORDING.main.at(-1)?.offsetMs ?? 0;
  const timed: (readonly [number, CallEventBody])[] = [
    ...FIRST_RECORDING.main.map((entry) => [entry.offsetMs, entry.event] as const),
    ...FIRST_RECORDING.joined.map((entry) => [last + entry.offsetMs, entry.event] as const),
  ];
  return timed.map(([ms, body], seq): CallEvent => ({ ...body, callId, at: t0 + ms, seq }));
}

// The demo call up to its on hold Call_Event, then ended there.
function endedOnHold(callId: string, t0: number): CallEvent[] {
  const all = demoCall(callId, t0);
  const hold = all.findIndex((event) => event.type === 'on_hold');
  const held = all.slice(0, hold + 1);
  const at = (held.at(-1)?.at ?? t0) + 5000;
  return [...held, { type: 'call_ended', status: 'ended', callId, at, seq: held.length }];
}

// Plays a call from its start tree, keeping the grid layout the Live_Map keeps.
interface Played {
  readonly state: CallState;
  readonly layout: Layout;
}

function play(startTree: MenuTree, events: readonly CallEvent[], callId: string): Played[] {
  let state = createCallState({ callId, startTree, now: events[0]?.at ?? T0 });
  let layout: Layout = placeNew(new Map(), state.view);
  const steps: Played[] = [{ state, layout }];
  for (const event of events) {
    state = reduceCall(state, { kind: 'event', event });
    layout = placeNew(layout, state.view);
    steps.push({ state, layout });
  }
  return steps;
}

function after(steps: readonly Played[], type: CallEvent['type']): Played {
  const step = steps.find((s) => s.state.events.at(-1)?.type === type);
  if (step === undefined) throw new Error(`no ${type} Call_Event`);
  return step;
}

const keyEdges = (view: MapView, keys: string) =>
  view.edges.filter((edge) => edge.action.kind === 'key' && edge.action.keys === keys);
const here = (view: MapView) => view.nodes.find((node) => node.here);
const outcomeId = (view: MapView, outcome: 'queue' | 'person') =>
  view.nodes.find((node) => node.kind === 'outcome' && node.outcome === outcome)?.id;

describe('the map on a second call along the saved route', () => {
  it('draws one branch for key 1 while on hold, in the cell where the first call\'s person was', () => {
    const first = play(empty(), demoCall('call-a', T0), 'call-a');
    const firstTree = first.at(-1)?.state.tree ?? empty();

    const second = play(firstTree, demoCall('call-b', T0 + HOUR), 'call-b');
    const before = second[0];
    const onHold = after(second, 'on_hold');
    if (before === undefined) throw new Error('no start');

    expect(keyEdges(onHold.state.view, '1')).toHaveLength(1);
    expect(onHold.state.view.edges.filter((edge) => edge.status === 'superseded')).toEqual([]);
    expect(here(onHold.state.view)).toMatchObject({ kind: 'outcome', outcome: 'queue' });
    const personBefore = outcomeId(before.state.view, 'person');
    const queueNow = outcomeId(onHold.state.view, 'queue');
    expect(personBefore).toBeDefined();
    expect(queueNow).toBeDefined();
    expect(onHold.layout.get(queueNow ?? '')).toEqual(before.layout.get(personBefore ?? ''));

    // The person answers: the first call's person again, in the same cell.
    const answered = after(second, 'person_detected');
    expect(keyEdges(answered.state.view, '1')).toHaveLength(1);
    expect(answered.state.view.edges.filter((edge) => edge.status === 'superseded')).toEqual([]);
    expect(here(answered.state.view)).toMatchObject({ id: personBefore, kind: 'outcome', outcome: 'person' });
    expect(answered.layout.get(personBefore ?? '')).toEqual(before.layout.get(personBefore ?? ''));
    expect(second.at(-1)?.state.tree.nodes.map((node) => node.id)).toEqual(firstTree.nodes.map((node) => node.id));
  });

  it('draws one branch for key 1 when the first call ended on hold and the second reaches a person', () => {
    const first = play(empty(), endedOnHold('call-a', T0), 'call-a');
    const firstTree = first.at(-1)?.state.tree ?? empty();
    expect(firstTree.nodes.some((node) => node.kind === 'outcome' && node.outcome === 'queue')).toBe(true);

    const second = play(firstTree, demoCall('call-b', T0 + HOUR), 'call-b');
    const onHold = after(second, 'on_hold');
    const answered = after(second, 'person_detected');
    const queue = outcomeId(onHold.state.view, 'queue');

    expect(keyEdges(onHold.state.view, '1')).toHaveLength(1);
    expect(keyEdges(answered.state.view, '1')).toHaveLength(1);
    expect(answered.state.view.edges.filter((edge) => edge.status === 'superseded')).toEqual([]);
    expect(here(answered.state.view)).toMatchObject({ kind: 'outcome', outcome: 'person' });
    expect(answered.layout.get(outcomeId(answered.state.view, 'person') ?? '')).toEqual(onHold.layout.get(queue ?? ''));
  });

  it('keeps a different ending on the same key as a superseded branch: the menu changed', () => {
    // A first call whose key 1 ended in a message, not a hold.
    const first = play(empty(), demoCall('call-a', T0), 'call-a');
    const path = first.at(-1)?.state.path;
    if (path === null || path === undefined) throw new Error('no Call_Path');
    const last = path.steps.at(-1);
    if (last === undefined) throw new Error('no step');
    const message = {
      ...path,
      steps: [
        ...path.steps.slice(0, -1),
        { ...last, heard: { kind: 'outcome', outcome: 'message', text: 'Please call back tomorrow.', heardAt: last.heard.heardAt, confidence: 0.9, goalLabels: [] } },
      ],
    } as const;
    const merged = merge(empty(), message);
    if (!merged.ok) throw new Error(merged.error.code);

    const onHold = after(play(merged.value.tree, demoCall('call-b', T0 + HOUR), 'call-b'), 'on_hold');
    expect(keyEdges(onHold.state.view, '1')).toHaveLength(2);
    expect(onHold.state.view.edges.filter((edge) => edge.status === 'superseded')).toHaveLength(1);
    expect(here(onHold.state.view)).toMatchObject({ kind: 'outcome', outcome: 'queue' });
  });
});
