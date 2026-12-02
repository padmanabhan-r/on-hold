// A person who answers after the hold is the same ending one stage on: the
// map keeps one branch for the last key, and the person takes the cell the
// hold had, so key 1's badge never shows twice. Each call's map is its own
// (owner, 2 Dec 2026), so this is about one call's path from the start.
import type { MapView } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { createCallState, reduceCall, type CallState } from '../src/calls/call-state.ts';
import { placeNew, type Layout } from '../src/map/grid-layout.ts';

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

// The First_Recording's main entries, then its joined ending, as one call's Call_Events.
function demoCall(callId: string, t0: number): CallEvent[] {
  const last = FIRST_RECORDING.main.at(-1)?.offsetMs ?? 0;
  const timed: (readonly [number, CallEventBody])[] = [
    ...FIRST_RECORDING.main.map((entry) => [entry.offsetMs, entry.event] as const),
    ...FIRST_RECORDING.joined.map((entry) => [last + entry.offsetMs, entry.event] as const),
  ];
  return timed.map(([ms, body], seq): CallEvent => ({ ...body, callId, at: t0 + ms, seq }));
}

// Plays a call, keeping the grid layout the Live_Map keeps.
interface Played {
  readonly state: CallState;
  readonly layout: Layout;
}

function play(events: readonly CallEvent[], callId: string): Played[] {
  let state = createCallState({ callId, companyId: DEMO_COMPANY_ID, now: events[0]?.at ?? T0 });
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

describe('the map when a person answers after the hold', () => {
  it('draws one branch for key 1, and the person in the cell the hold had', () => {
    const call = play(demoCall('call-a', T0), 'call-a');
    const onHold = after(call, 'on_hold');
    const answered = after(call, 'person_detected');
    const queue = outcomeId(onHold.state.view, 'queue');
    expect(queue).toBeDefined();
    expect(keyEdges(onHold.state.view, '1')).toHaveLength(1);
    expect(here(onHold.state.view)).toMatchObject({ kind: 'outcome', outcome: 'queue' });

    expect(keyEdges(answered.state.view, '1')).toHaveLength(1);
    expect(answered.state.view.edges.filter((edge) => edge.status === 'superseded')).toEqual([]);
    expect(here(answered.state.view)).toMatchObject({ kind: 'outcome', outcome: 'person' });
    expect(outcomeId(answered.state.view, 'queue')).toBeUndefined();
    expect(answered.layout.get(outcomeId(answered.state.view, 'person') ?? '')).toEqual(onHold.layout.get(queue ?? ''));
  });
});
