// ReplaySource under Vitest fake timers (Req 2.3, 2.7, 2.8, 3.6, 6.3).
import {
  DEMO_APOLOGY,
  DEMO_COMPANY_ID,
  JOIN_WINDOW_SECONDS,
  DEMO_NOTICE,
  FIRST_RECORDING,
  parseCallEvent,
  type CallEvent,
  type Recording,
} from '@on-hold/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplaySource, type ReplayTimers } from '../src/calls/replay-source.ts';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
const REQUEST = { companyId: DEMO_COMPANY_ID, reason: 'I need a refund' } as const;
const PERSON_MS = offsetOf(FIRST_RECORDING, 'person_detected');
const LAST_MAIN_MS = FIRST_RECORDING.main.at(-1)?.offsetMs ?? 0;

// Stands in for the Return_Recording (task 6): the First_Recording without its menu lines.
const OTHER_RECORDING: Recording = {
  ...FIRST_RECORDING,
  main: FIRST_RECORDING.main.filter((entry) => entry.event.type !== 'transcript_line' || entry.event.speaker !== 'menu'),
};

const timers: ReplayTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

function offsetOf(recording: Recording, type: CallEvent['type']): number {
  const entry = recording.main.find((candidate) => candidate.event.type === type);
  if (entry === undefined) throw new Error(`no ${type} in the recording`);
  return entry.offsetMs;
}

// received: the Recording's own Call_Events, in order. all: those plus the
// join_window_opened the replay sends with the person, as the live server
// does when it rings (1 Dec 2026, Costco call 4f9931c).
function newSource(): { source: ReplaySource; received: CallEvent[]; all: CallEvent[] } {
  const source = new ReplaySource({ first: FIRST_RECORDING, returnCall: OTHER_RECORDING, clock: () => Date.now(), timers });
  const received: CallEvent[] = [];
  const all: CallEvent[] = [];
  source.onEvent((event) => {
    all.push(event);
    if (event.type !== 'join_window_opened') received.push(event);
  });
  return { source, received, all };
}

// The time since the start request at which each event was delivered.
function elapsed(events: readonly CallEvent[]): number[] {
  return events.map((event) => event.at - T0);
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ReplaySource', () => {
  it('resolves start with a valid callId before any Call_Event is delivered', async () => {
    const { source, received } = newSource();
    const result = await source.start(REQUEST);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.callId).toMatch(/^[a-z0-9-]{1,64}$/);
    expect(received).toEqual([]);
    vi.advanceTimersByTime(0);
    expect(received[0]).toMatchObject({ type: 'call_started', callId: result.callId, seq: 0 });
  });

  it('delivers the main entries in Recording order, each within 100 ms after its offset (Req 2.3)', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(LAST_MAIN_MS);
    expect(received.map((event) => event.type)).toEqual(FIRST_RECORDING.main.map((entry) => entry.event.type));
    expect(received.map((event) => event.type)).toEqual(FIRST_RECORDING.main.map((entry) => entry.event.type));
    elapsed(received).forEach((ms, index) => {
      const offset = FIRST_RECORDING.main[index]?.offsetMs ?? Number.NaN;
      expect(ms).toBeGreaterThanOrEqual(offset);
      expect(ms).toBeLessThanOrEqual(offset + 100);
    });
    // What is delivered is a valid Call_Event.
    for (const event of received) expect(parseCallEvent(JSON.parse(JSON.stringify(event)))).toEqual({ ok: true, value: event });
  });

  it('delivers nothing before its offset', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(PERSON_MS - 1);
    expect(received.some((event) => event.type === 'person_detected')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(received.at(-1)?.type).toBe('person_detected');
  });

  it('plays the joined ending after the notice when the user joins (Req 2.7, 3.6)', async () => {
    const { source, received, all } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(PERSON_MS + 10_000);
    source.join();
    source.join(); // a second join changes nothing
    vi.advanceTimersByTime(120_000);

    const tail = received.slice(FIRST_RECORDING.main.length);
    expect(tail.map((event) => event.type)).toEqual(['user_joined', 'call_ended', 'summary']);
    expect(tail[1]).toMatchObject({ status: 'ended' });
    expect(elapsed(tail)).toEqual(FIRST_RECORDING.joined.map((entry) => PERSON_MS + 10_000 + entry.offsetMs));
    expect(received.at(FIRST_RECORDING.main.length - 1)).toMatchObject({ type: 'transcript_line', text: DEMO_NOTICE });
    expect(received.some((event) => event.type === 'transcript_line' && event.text === DEMO_APOLOGY)).toBe(false);
    expect(all.map((event) => event.seq)).toEqual(all.map((_event, index) => index));
  });

  it('opens the Join_Window with the person, as the live server does when it rings', async () => {
    const { source, all } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(PERSON_MS);
    const person = all.findIndex((event) => event.type === 'person_detected');
    expect(all[person + 1]).toMatchObject({ type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS, at: T0 + PERSON_MS });
    expect(parseCallEvent(JSON.parse(JSON.stringify(all[person + 1])))).toMatchObject({ ok: true });
  });

  it('holds a join made before the notice until the notice has been delivered (Req 3.6)', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(PERSON_MS);
    source.join();
    vi.advanceTimersByTime(LAST_MAIN_MS - PERSON_MS);
    const notice = received.findIndex((event) => event.type === 'transcript_line' && event.text === DEMO_NOTICE);
    const joined = received.findIndex((event) => event.type === 'user_joined');
    expect(notice).toBeGreaterThanOrEqual(0);
    expect(joined).toBe(notice + 1);
    expect(received[joined]?.at).toBe(T0 + LAST_MAIN_MS);
  });

  it('ignores a join before a person is detected', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(20_000);
    source.join();
    vi.advanceTimersByTime(200_000);
    expect(received.some((event) => event.type === 'user_joined')).toBe(false);
    expect(received.at(-2)).toMatchObject({ type: 'call_ended', status: 'missed' });
  });

  it('plays the missed ending when the Join_Window passes with no join (Req 6.3)', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    const windowEnds = PERSON_MS + JOIN_WINDOW_SECONDS * 1000;
    vi.advanceTimersByTime(windowEnds - 1);
    expect(received).toHaveLength(FIRST_RECORDING.main.length);
    vi.advanceTimersByTime(1);
    source.join(); // too late: ignored
    vi.advanceTimersByTime(120_000);

    const tail = received.slice(FIRST_RECORDING.main.length);
    expect(tail.map((event) => event.type)).toEqual(['transcript_line', 'call_ended', 'summary']);
    expect(tail[0]).toMatchObject({ speaker: 'assistant', text: DEMO_APOLOGY });
    expect(tail[1]).toMatchObject({ status: 'missed' });
    expect(elapsed(tail)).toEqual(FIRST_RECORDING.missed.map((entry) => windowEnds + entry.offsetMs));
    expect(received.some((event) => event.type === 'user_joined')).toBe(false);
  });

  it('on end(), delivers one call ended with the next seq at once and nothing more (Req 2.8)', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(20_000);
    const before = received.length;
    source.end();
    expect(received).toHaveLength(before + 1);
    expect(received.at(-1)).toMatchObject({ type: 'call_ended', status: 'ended', seq: before, at: T0 + 20_000 });
    source.end();
    source.join();
    vi.advanceTimersByTime(300_000);
    expect(received).toHaveLength(before + 1);
  });

  it('ignores end() once a call ended has been delivered', async () => {
    const { source, received } = newSource();
    await source.start(REQUEST);
    vi.advanceTimersByTime(PERSON_MS);
    source.join();
    vi.advanceTimersByTime(LAST_MAIN_MS - PERSON_MS + (FIRST_RECORDING.joined[1]?.offsetMs ?? 0));
    expect(received.at(-1)).toMatchObject({ type: 'call_ended', status: 'ended' });
    source.end();
    vi.advanceTimersByTime(60_000);
    expect(received.filter((event) => event.type === 'call_ended')).toHaveLength(1);
    expect(received.at(-1)?.type).toBe('summary');
  });

  it('refuses a second start while a call is live, and allows one after it ended', async () => {
    const { source, received } = newSource();
    const first = await source.start(REQUEST);
    await expect(source.start(REQUEST)).rejects.toThrow(/already live/);
    source.end();
    const second = await source.start(REQUEST);
    expect(first.ok && second.ok && first.callId !== second.callId).toBe(true);
    vi.advanceTimersByTime(0);
    expect(received.at(-1)).toMatchObject({ type: 'call_started', seq: 0 });
  });

  it('plays the return Recording only for the start right after useReturnRoute(true)', async () => {
    const { source, received } = newSource();
    source.useReturnRoute(true);
    await source.start(REQUEST);
    vi.advanceTimersByTime(LAST_MAIN_MS);
    expect(received).toHaveLength(OTHER_RECORDING.main.length);
    source.end();

    received.length = 0;
    await source.start(REQUEST);
    vi.advanceTimersByTime(LAST_MAIN_MS);
    expect(received).toHaveLength(FIRST_RECORDING.main.length);
  });

  it('always reports connected', () => {
    const { source } = newSource();
    const states: string[] = [];
    source.onConnection((state) => states.push(state));
    expect(states).toEqual(['connected']);
  });

  it('stops delivering to a listener that unsubscribed', async () => {
    const source = new ReplaySource({ first: FIRST_RECORDING, returnCall: OTHER_RECORDING, clock: () => Date.now(), timers });
    const received: CallEvent[] = [];
    const unsubscribe = source.onEvent((event) => received.push(event));
    await source.start(REQUEST);
    vi.advanceTimersByTime(1000);
    unsubscribe();
    const count = received.length;
    vi.advanceTimersByTime(60_000);
    expect(received).toHaveLength(count);
  });
});
