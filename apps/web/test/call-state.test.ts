// The call-state reducer (Req 2.4, 4.1, 4.6, 5.1, 5.3, 5.5, 6.1).
import { buildMapView, emptyTree, merge, type MenuTree } from '@on-hold/menu-map';
import {
  DEMO_COMPANY_ID,
  DEMO_GOAL_LABEL,
  JOIN_WINDOW_SECONDS,
  FIRST_RECORDING,
  toCallPath,
  type CallEvent,
  type CallEventBody,
} from '@on-hold/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createCallState,
  formatDuration,
  holdSeconds,
  joinSecondsLeft,
  reduceCall,
  type CallInput,
  type CallState,
  type CallStatus,
} from '../src/calls/call-state.ts';
import { ReplaySource } from '../src/calls/replay-source.ts';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
const CALL_ID = 'replay-test-1';

function startTree(companyId: string = DEMO_COMPANY_ID): MenuTree {
  const result = emptyTree(companyId);
  if (!result.ok) throw new Error(`emptyTree failed: ${result.error.rule}`);
  return result.value;
}

// Builds a call's Call_Events from bodies and their times after T0, numbered from 0.
function events(...items: readonly (readonly [number, CallEventBody])[]): CallEvent[] {
  return items.map(([ms, body], seq): CallEvent => ({ ...body, callId: CALL_ID, at: T0 + ms, seq }));
}

function run(state: CallState, inputs: readonly (CallEvent | CallInput)[]): CallState {
  return inputs.reduce<CallState>(
    (current, input) => reduceCall(current, 'kind' in input ? input : { kind: 'event', event: input }),
    state,
  );
}

function fresh(companyId?: string): CallState {
  return createCallState({ callId: CALL_ID, startTree: startTree(companyId), now: T0 });
}

const tick = (ms: number): CallInput => ({ kind: 'tick', now: T0 + ms });

const STARTED: CallEventBody = { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: DEMO_GOAL_LABEL };
const MENU: CallEventBody = { type: 'menu_heard', text: 'Press 2 for billing.', confidence: 0.9 };

// The First_Recording's main entries at their offsets, then the joined ending at the last main offset.
function firstCallJoined(): CallEvent[] {
  const last = FIRST_RECORDING.main.at(-1)?.offsetMs ?? 0;
  return events(
    ...FIRST_RECORDING.main.map((entry) => [entry.offsetMs, entry.event] as const),
    ...FIRST_RECORDING.joined.map((entry) => [last + entry.offsetMs, entry.event] as const),
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Call_Status (Req 5.1)', () => {
  const cases: readonly (readonly [CallEventBody, CallStatus | null])[] = [
    [STARTED, 'dialling'],
    [MENU, 'in_menu'],
    [{ type: 'key_pressed', keys: '2', reason: 'billing' }, 'in_menu'],
    [{ type: 'on_hold' }, 'on_hold'],
    [{ type: 'person_detected', confidence: 0.9 }, 'person_answered'],
    [{ type: 'user_joined' }, 'joined'],
    [{ type: 'call_ended', status: 'ended' }, 'ended'],
    [{ type: 'call_ended', status: 'missed' }, 'missed'],
    [{ type: 'call_ended', status: 'cut_off' }, 'cut_off'],
  ];
  it.each(cases)('%o sets %s', (body, expected) => {
    expect(run(fresh(), events([0, body])).status).toBe(expected);
  });

  it.each<CallEventBody>([
    { type: 'transcript_line', text: 'Welcome.', speaker: 'menu' },
    { type: 'speech_said', text: 'refund' },
    { type: 'summary', text: 'Done.' },
  ])('%o leaves the status unchanged', (body) => {
    const state = run(fresh(), events([0, { type: 'on_hold' }], [1000, body]));
    expect(state.status).toBe('on_hold');
  });

  it('starts with no status before any Call_Event', () => {
    expect(fresh().status).toBeNull();
  });
});

describe('repeats and other calls (Req 2.4)', () => {
  it('ignores a Call_Event whose seq was already received, returning the same state', () => {
    const [started, menu] = events([0, STARTED], [2000, MENU]);
    if (started === undefined || menu === undefined) throw new Error('missing events');
    const state = run(fresh(), [started, menu]);
    expect(reduceCall(state, { kind: 'event', event: menu })).toBe(state);
    expect(reduceCall(state, { kind: 'event', event: { ...started, type: 'on_hold' } as CallEvent })).toBe(state);
  });

  it("ignores another call's Call_Events", () => {
    const state = fresh();
    const other: CallEvent = { ...STARTED, callId: 'replay-other', at: T0, seq: 0 } as CallEvent;
    expect(reduceCall(state, { kind: 'event', event: other })).toBe(state);
  });
});

describe('hold time (Req 5.3, 5.6)', () => {
  it('counts the open hold up to now and turns 59:59 into 1:00:00', () => {
    let state = run(fresh(), events([0, STARTED], [2000, MENU], [4000, { type: 'on_hold' }]));
    state = reduceCall(state, tick(4000 + 3599_999));
    expect(holdSeconds(state)).toBe(3599);
    expect(formatDuration(holdSeconds(state))).toBe('59:59');
    state = reduceCall(state, tick(4000 + 3600_000));
    expect(holdSeconds(state)).toBe(3600);
    expect(formatDuration(holdSeconds(state))).toBe('1:00:00');
  });

  it('sums every hold, each up to the next Call_Event that changes the status', () => {
    const state = run(
      fresh(),
      events(
        [0, STARTED],
        [2000, MENU],
        [4000, { type: 'on_hold' }],
        [9000, { type: 'transcript_line', text: 'Your call matters.', speaker: 'menu' }], // no status change
        [10_500, { type: 'on_hold' }], // already on hold
        [14_900, { type: 'menu_heard', text: 'Press 1 to keep holding.', confidence: 0.9 }],
        [20_000, { type: 'on_hold' }],
        [27_000, { type: 'person_detected', confidence: 0.9 }],
      ),
    );
    expect(state.holds).toEqual([
      { from: T0 + 4000, to: T0 + 14_900 },
      { from: T0 + 20_000, to: T0 + 27_000 },
    ]);
    // 10.9 s counts as 10, then 7 s; later ticks add nothing.
    expect(holdSeconds(reduceCall(state, tick(500_000)))).toBe(17);
  });

  it('stops when the call ends, and is 0 for a call with no hold', () => {
    const held = run(fresh(), [...events([0, STARTED], [5000, { type: 'on_hold' }], [65_000, { type: 'call_ended', status: 'ended' }]), tick(900_000)]);
    expect(holdSeconds(held)).toBe(60);
    const noHold = run(fresh(), [...events([0, STARTED], [5000, { type: 'call_ended', status: 'ended' }]), tick(900_000)]);
    expect(formatDuration(holdSeconds(noHold))).toBe('0:00');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [9, '0:09'],
    [61, '1:01'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3661, '1:01:01'],
    [36_000, '10:00:00'],
  ])('%i s is %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('a person answers (Req 6.1, 6.2)', () => {
  // The person at 50 s; the server rings the user and opens its window at 60 s
  // (the Notice played in between): the count runs from the ring.
  const answered = (): CallState =>
    run(fresh(), events([0, STARTED], [2000, MENU], [4000, { type: 'on_hold' }], [50_000, { type: 'person_detected', confidence: 0.9 }]));
  // Numbered on from the four Call_Events before it.
  const later = (seq: number, ms: number, body: CallEventBody): CallEvent => ({ ...body, callId: CALL_ID, at: T0 + ms, seq }) as CallEvent;
  const rung = (): CallState => run(answered(), [later(4, 60_000, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS })]);

  it('counts the Join_Window down by whole seconds from the ring, and never below 0', () => {
    expect(joinSecondsLeft(fresh())).toBeNull();
    // While the Notice plays there is no count.
    expect(joinSecondsLeft(reduceCall(answered(), tick(55_000)))).toBeNull();
    const state = rung();
    const left = (ms: number): number | null => joinSecondsLeft(reduceCall(state, tick(ms)));
    expect(left(60_000)).toBe(JOIN_WINDOW_SECONDS);
    expect(left(60_999)).toBe(30);
    expect(left(61_000)).toBe(29);
    expect(left(89_999)).toBe(1);
    expect(left(90_000)).toBe(0);
    expect(left(500_000)).toBe(0);
    expect(left(59_000)).toBe(30); // a clock behind the event doesn't add time
  });

  it('accepts one join request while a person waits, before the ring and after the count, until the server ends the call', () => {
    expect(reduceCall(fresh(), { kind: 'join_requested' }).joinRequested).toBe(false);
    const early = reduceCall(reduceCall(answered(), tick(55_000)), { kind: 'join_requested' });
    expect(early.joinRequested).toBe(true);
    const waiting = reduceCall(rung(), tick(70_000));
    const joined = reduceCall(waiting, { kind: 'join_requested' });
    expect(joined.joinRequested).toBe(true);
    expect(reduceCall(joined, { kind: 'join_requested' })).toBe(joined);
    // The page's count is at 0, but only the server closes the window.
    expect(reduceCall(reduceCall(rung(), tick(95_000)), { kind: 'join_requested' }).joinRequested).toBe(true);
    const missed = run(rung(), [later(5, 91_000, { type: 'call_ended', status: 'missed' })]);
    expect(reduceCall(missed, { kind: 'join_requested' })).toBe(missed);
  });
});

describe('transcript (Req 5.4, 5.5)', () => {
  it('keeps the latest line, and drops lines received after the user joined', () => {
    const state = run(
      fresh(),
      events(
        [0, STARTED],
        [1000, { type: 'transcript_line', text: 'Welcome.', speaker: 'menu' }],
        [2000, { type: 'transcript_line', text: 'Hello, this is Morgan.', speaker: 'agent' }],
        [3000, { type: 'person_detected', confidence: 0.9 }],
        [4000, { type: 'user_joined' }],
        [5000, { type: 'transcript_line', text: 'Thanks for joining.', speaker: 'agent' }],
      ),
    );
    expect(state.transcript).toEqual({ text: 'Hello, this is Morgan.', speaker: 'agent' });
    expect(state.status).toBe('joined');
  });
});

describe('connection and summary (Req 2.5, 5.6)', () => {
  it('records the connection state and leaves the rest of the call as it was', () => {
    const state = run(fresh(), events([0, STARTED], [2000, MENU]));
    const lost = reduceCall(state, { kind: 'connection', state: 'lost' });
    expect(lost.connection).toBe('lost');
    expect({ ...lost, connection: 'connected' }).toEqual(state);
    expect(reduceCall(lost, { kind: 'connection', state: 'lost' })).toBe(lost);
    expect(reduceCall(lost, { kind: 'connection', state: 'connected' }).connection).toBe('connected');
  });

  it('keeps the summary text', () => {
    expect(run(fresh(), events([0, { type: 'summary', text: 'Pressed 2.' }])).summary).toBe('Pressed 2.');
  });
});

describe('the map (Req 4.1, 4.6)', () => {
  it('starts from the start tree view, then merges the Call_Path so far on each completed step', () => {
    const state = fresh();
    const startView = buildMapView(state.startTree);
    expect(startView.ok && state.view).toEqual(startView.ok ? startView.value : null);

    const all = firstCallJoined();
    const firstMenu = all.findIndex((event) => event.type === 'menu_heard');
    const afterMenu = run(state, all.slice(0, firstMenu + 1));
    expect(afterMenu.view.nodes).toHaveLength(2);
    expect(afterMenu.view.nodes.filter((node) => node.here)).toMatchObject([{ kind: 'prompt' }]);

    const done = run(state, all);
    const path = toCallPath(all);
    if (path === null) throw new Error('no Call_Path');
    const merged = merge(state.startTree, path);
    if (!merged.ok) throw new Error(merged.error.code);
    expect(done.tree).toEqual(merged.value.tree);
    expect(done.path).toEqual(path);
    const view = buildMapView(merged.value.tree, path);
    expect(view.ok && done.view).toEqual(view.ok ? view.value : null);
    // Start, two menus and the person: three branches.
    expect(done.view.nodes.map((node) => node.kind)).toEqual(['start', 'prompt', 'prompt', 'outcome']);
    expect(done.view.edges).toHaveLength(3);
    expect(done.view.nodes.filter((node) => node.here)).toMatchObject([{ kind: 'outcome', outcome: 'person' }]);
    expect(done.mapError).toBe(false);
  });

  it('does not touch the map for a key press alone', () => {
    const before = run(fresh(), events([0, STARTED], [2000, MENU]));
    const after = reduceCall(before, {
      kind: 'event',
      event: { type: 'key_pressed', keys: '2', reason: 'billing', callId: CALL_ID, at: T0 + 3000, seq: 2 },
    });
    expect(after.view).toBe(before.view);
  });

  it('keeps the last map on a Path_Error, keeps updating the rest, and clears the error on the next good update', () => {
    const before = run(fresh(), events([0, STARTED], [2000, MENU], [3500, { type: 'key_pressed', keys: '2', reason: 'billing' }]));
    // An on hold stamped before the key press it follows: merge returns time_order.
    const [, , , onHold, line, person] = events(
      [0, STARTED],
      [2000, MENU],
      [3500, { type: 'key_pressed', keys: '2', reason: 'billing' }],
      [3000, { type: 'on_hold' }],
      [9000, { type: 'transcript_line', text: 'Your call matters.', speaker: 'menu' }],
      [50_000, { type: 'person_detected', confidence: 0.9 }],
    );
    if (onHold === undefined || line === undefined || person === undefined) throw new Error('missing events');

    const broken = run(before, [onHold, line, tick(10_000)]);
    expect(broken.mapError).toBe(true);
    expect(broken.view).toBe(before.view);
    expect(broken.tree).toBe(before.tree);
    expect(broken.path).toBe(before.path);
    expect(broken.status).toBe('on_hold');
    expect(broken.transcript?.text).toBe('Your call matters.');
    expect(holdSeconds(broken)).toBe(7);

    // The person replaces the bad queue outcome, so the path is valid again.
    const fixed = reduceCall(broken, { kind: 'event', event: person });
    expect(fixed.mapError).toBe(false);
    expect(fixed.view.nodes.filter((node) => node.here)).toMatchObject([{ kind: 'outcome', outcome: 'person' }]);
  });

  it("sets the map error when the call's company doesn't match the start tree", () => {
    const state = run(fresh('another-company'), events([0, STARTED], [2000, MENU]));
    expect(state.mapError).toBe(true);
    expect(state.view.nodes).toHaveLength(1);
    expect(state.status).toBe('in_menu');
  });
});

describe('ReplaySource into reduceCall', () => {
  it('plays the First_Recording with a join to an ended call with its summary and hold time', async () => {
    vi.useFakeTimers({ now: T0 });
    const source = new ReplaySource({
      first: FIRST_RECORDING,
      returnCall: FIRST_RECORDING,
      clock: () => Date.now(),
      timers: {
        setTimeout: (callback, ms) => setTimeout(callback, ms),
        clearTimeout: (handle) => {
          clearTimeout(handle as ReturnType<typeof setTimeout>);
        },
      },
    });
    const received: CallEvent[] = [];
    source.onEvent((event) => received.push(event));
    const result = await source.start({ companyId: DEMO_COMPANY_ID, reason: 'I need a refund' });
    if (!result.ok) throw new Error('start refused');
    let state = createCallState({ callId: result.callId, startTree: startTree(), now: T0 });
    const statuses: (CallStatus | null)[] = [];
    source.onEvent((event) => {
      state = reduceCall(state, { kind: 'event', event });
      if (statuses.at(-1) !== state.status) statuses.push(state.status);
    });
    vi.advanceTimersByTime(55_000);
    state = reduceCall(state, { kind: 'tick', now: Date.now() });
    source.join();
    vi.advanceTimersByTime(60_000);

    expect(statuses).toEqual(['dialling', 'in_menu', 'on_hold', 'person_answered', 'joined', 'ended']);
    expect(state.summary).toMatch(/You joined the call/);
    const hold = FIRST_RECORDING.main.find((entry) => entry.event.type === 'on_hold')?.offsetMs ?? 0;
    const person = FIRST_RECORDING.main.find((entry) => entry.event.type === 'person_detected')?.offsetMs ?? 0;
    expect(holdSeconds(state)).toBe(Math.floor((person - hold) / 1000));
    expect(state.view.nodes).toHaveLength(4);
    // The replay adds the join_window_opened Call_Event the live server sends when it rings.
    expect(received).toHaveLength(FIRST_RECORDING.main.length + FIRST_RECORDING.joined.length + 1);
  });
});
