// Regression, from the owner's Air India call (2 Dec 2026; the transcript is
// test/fixtures/transcripts/air-india-quick-menu.json). The owner: "The company
// map looks messy. It is all over the place. This call was a mess. It did not
// respond on time and the call ended."
// 1. The travel menu ran from its last option straight into "Sorry, we did not
//    receive any response." The model listened, then on the re-prompt pressed
//    4, a key that menu never offered.
// 2. The tail of the menu read again ("Please press two.") drew a new box and
//    pressed 1 a second time, so the map showed four menus for three.
// 3. On the booking menu no option named baggage, the model waited, and the
//    line hung up.
// The owner, after: some lines take no key while their prompt plays. A key
// pressed early on such a line is pressed once more, as soon as the same menu
// stops reading; a line that took it reads a new menu, and nothing is repeated.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

interface Segment {
  readonly at: number;
  readonly text: string;
  readonly modelChose: string;
}
interface Transcript {
  readonly reason: string;
  readonly goalLabel: string;
  readonly segments: readonly Segment[];
}
const AIR_INDIA = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/air-india-quick-menu.json'), 'utf8')) as Transcript;
const SEGMENTS = AIR_INDIA.segments;
const text = (i: number): string => SEGMENTS[i]?.text ?? '';
const MAIN_MENU = 3;
const TRAVEL_MENU = 4; // the menu, then "Sorry, we did not receive any response."
const TRY_AGAIN = 5;
const INVALID_ENTRY = 6;
const PRESS_TWO = 7;
const BOOKING_MENU = 8;
const TRAVEL_OPTIONS = 'For travel-related inquiries and assistance, please press one. For inquiries related to our Maharaja Club program, please press two.';
// What the model was measured to take on this call to answer a menu ask.
const MODEL_MS = 1_100;

type Choice = Extract<ModelAnswer, { purpose: 'menu' }>['choice'];
type MenuAsk = Extract<ModelAsk, { purpose: 'menu' }>;

// The words a key answer copies as the menu it answers.
function promptFor(i: number): string | null {
  if (i === MAIN_MENU || i === BOOKING_MENU) return text(i);
  if (i >= TRAVEL_MENU && i <= PRESS_TWO) return TRAVEL_OPTIONS;
  return null;
}

function recorded(i: number): Choice {
  const chose = SEGMENTS[i]?.modelChose ?? 'listen';
  const key = /^key (\S+)$/.exec(chose);
  if (key?.[1] !== undefined) return { kind: 'key', keys: key[1] };
  return { kind: 'listen' };
}

interface Run {
  readonly fx: Effect[];
  readonly d: EngineDriver;
  readonly committedAt: number[]; // when each Segment was committed
  readonly asked: { readonly segment: number; readonly ask: MenuAsk; readonly atMs: number }[];
}

// Plays the call frame by frame from the answer: the line's speech as loud
// Frames ending a second before each Segment is committed, silence between,
// and each menu ask answered MODEL_MS after it was made, by `model`, which is
// told which Segment the ask ends on.
function play(model: (segment: number, ask: MenuAsk) => Choice, upTo: number): Run {
  const d = new EngineDriver();
  const id = 'call-1';
  const fx: Effect[] = [];
  const feed = (input: Parameters<EngineDriver['feed']>[0]): void => {
    fx.push(...d.feed(input));
  };
  const later = (ms: number): number => (d.now += ms);
  feed({ kind: 'start', nowMs: later(0), callId: id, anonId: 'anon-a', companyId: 'company-a', reason: AIR_INDIA.reason, tree: null });
  const goal = d.state.calls[id]?.ask;
  if (goal === null || goal === undefined) throw new Error('no goal ask');
  feed({ kind: 'modelAnswer', nowMs: later(900), callId: id, askId: goal.askId, answer: { purpose: 'goal', goalLabel: AIR_INDIA.goalLabel }, usage: null });
  feed({ kind: 'created', nowMs: later(300), callId: id });
  feed({ kind: 'callStatus', nowMs: later(2_000), callId: id, status: 'in-progress' });
  feed({ kind: 'streamStart', nowMs: later(100), callId: id });

  const t0 = d.now;
  const plan = SEGMENTS.slice(0, upTo + 1).map((s) => ({ commitAt: t0 + Math.round(s.at * 1000), speechEnd: t0 + Math.round(s.at * 1000) - 1_000, start: 0 }));
  let lastEnd = t0;
  for (const p of plan) {
    const i = plan.indexOf(p);
    const words = text(i).split(/\s+/).length;
    p.start = Math.max(lastEnd + 700, p.speechEnd - words * 350);
    lastEnd = p.speechEnd;
  }
  const committedAt: number[] = [];
  const asked: Run['asked'] = [];
  const askedAt = new Map<number, number>();
  const last = plan.at(-1);
  if (last === undefined) throw new Error('no segments');
  while (d.now < last.commitAt + 3_000) {
    const t = later(20);
    const loud = plan.some((p) => t >= p.start && t < p.speechEnd);
    feed({ kind: 'frame', nowMs: t, callId: id, ulaw: loud ? LOUD : QUIET, silent: !loud });
    const next = plan[committedAt.length];
    if (next !== undefined && t >= next.commitAt) {
      committedAt.push(t);
      feed({ kind: 'sttCommitted', nowMs: t, callId: id, text: text(committedAt.length - 1), confidence: 0.9 });
    }
    const ask = d.state.calls[id]?.ask;
    if (ask === null || ask === undefined) continue;
    const sent = fx.find((e): e is Extract<Effect, { kind: 'askModel' }> => e.kind === 'askModel' && e.askId === ask.askId);
    const menuAsk = sent?.ask;
    if (menuAsk?.purpose !== 'menu') continue;
    if (!askedAt.has(ask.askId)) {
      askedAt.set(ask.askId, t);
      const segment = SEGMENTS.findIndex((s) => s.text === menuAsk.pieces?.at(-1));
      asked.push({ segment, ask: menuAsk, atMs: t });
    }
    if (t >= (askedAt.get(ask.askId) ?? t) + MODEL_MS) {
      const segment = asked.find((a) => a.ask === menuAsk)?.segment ?? -1;
      const choice = model(segment, menuAsk);
      const answer: ModelAnswer = { purpose: 'menu', choice, reason: 'A turn.', prompt: choice.kind === 'key' ? promptFor(segment) : null, goalLabel: null };
      feed({ kind: 'modelAnswer', nowMs: t, callId: id, askId: ask.askId, answer, usage: null });
    }
  }
  return { fx, d, committedAt, asked };
}

function keys(run: Run): { keys: string; atMs: number }[] {
  const out: { keys: string; atMs: number }[] = [];
  for (const step of run.d.steps) for (const e of step.effects) if (e.kind === 'keyUpdate') out.push({ keys: e.keys, atMs: step.input.nowMs });
  return out;
}

function menusHeard(run: Run): string[] {
  return run.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'menu_heard' ? [e.event.text] : []));
}

function steps(run: Run): string[] {
  return (run.d.state.calls['call-1']?.steps ?? []).map((s) => (s.heard.kind === 'prompt' ? s.heard.text : `(${s.heard.outcome})`));
}

describe('a quick phone menu, answered in time (Air India call, 2 Dec 2026)', () => {
  it('never presses a key the menu did not offer, and never presses twice for one menu, whatever the model answers', () => {
    // The model's answers exactly as they were on the call.
    const run = play((i) => recorded(i), PRESS_TWO);
    expect(keys(run).map((k) => k.keys)).toEqual(['4', '1']);
    expect(menusHeard(run)).toEqual([text(MAIN_MENU), TRAVEL_OPTIONS]);
    // "Please press two." is the end of the menu already answered: nothing to ask.
    expect(run.asked.map((a) => a.segment)).not.toContain(PRESS_TWO);
  });

  it('answers the menu the moment it has been read and asked again, and draws one box per menu', () => {
    // The answers the menu prompt now gives: the closest option, never a wait,
    // on a menu read to its end. Anything else is what the model said on the call.
    const run = play((i) => (i === TRAVEL_MENU ? { kind: 'key', keys: '1' } : i === BOOKING_MENU ? { kind: 'key', keys: '1' } : recorded(i)), BOOKING_MENU);
    const pressed = keys(run);
    // On this recording the line read the travel menu on after its key should
    // have landed, so the key is pressed once more, as that reading stops, and
    // never again for the invalid-entry re-prompt or "Please press two.".
    expect(pressed.map((k) => k.keys)).toEqual(['4', '1', '1', '1']);
    expect(pressed[2]?.atMs).toBe(run.committedAt[TRY_AGAIN]);
    // The travel menu's key went out within 2 s of the menu being heard, before the line gave up.
    const travelKey = pressed[1];
    const travelHeard = run.committedAt[TRAVEL_MENU];
    if (travelKey === undefined || travelHeard === undefined) throw new Error('no travel key');
    expect(travelKey.atMs - travelHeard).toBeLessThan(2_000);
    // The ask told the model the line had read the menu to its end and asked again.
    expect(run.asked.find((a) => a.segment === TRAVEL_MENU)?.ask.repeated).toBe(true);
    // The re-prompts and the tail of the menu are the same menu: never asked about, never a box.
    expect(run.asked.map((a) => a.segment)).not.toEqual(expect.arrayContaining([TRY_AGAIN]));
    expect(run.asked.map((a) => a.segment)).not.toEqual(expect.arrayContaining([INVALID_ENTRY]));
    expect(run.asked.map((a) => a.segment)).not.toEqual(expect.arrayContaining([PRESS_TWO]));
    expect(menusHeard(run)).toEqual([text(MAIN_MENU), TRAVEL_OPTIONS, text(BOOKING_MENU)]);
    expect(steps(run)).toEqual([text(MAIN_MENU), TRAVEL_OPTIONS, text(BOOKING_MENU)]);
    // Every word the line said is still in the transcript.
    const lines = run.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'transcript_line' ? [e.event.text] : []));
    for (const i of [TRY_AGAIN, INVALID_ENTRY, PRESS_TWO]) expect(lines).toContain(text(i));
  });

  it('asks once more when the line goes quiet after a menu the model listened on, and presses before the line gives up', () => {
    // The model listens on the booking menu, as it did on the call, unless told the line is waiting.
    const run = play((i, ask) => (i === TRAVEL_MENU ? { kind: 'key', keys: '1' } : i === BOOKING_MENU ? (ask.quiet === true ? { kind: 'key', keys: '1' } : { kind: 'listen' }) : recorded(i)), BOOKING_MENU);
    const onBooking = run.asked.filter((a) => a.segment === BOOKING_MENU);
    expect(onBooking.map((a) => a.ask.quiet === true)).toEqual([false, true]);
    const pressed = keys(run);
    expect(pressed.map((k) => k.keys)).toEqual(['4', '1', '1', '1']);
    const bookingHeard = run.committedAt[BOOKING_MENU];
    const bookingKey = pressed.at(-1);
    if (bookingHeard === undefined || bookingKey === undefined) throw new Error('no booking key');
    // On the call the line began "As there is no response from your end" about 5 s after the menu was heard.
    expect(bookingKey.atMs - bookingHeard).toBeLessThan(3_000);
    expect(steps(run)).toEqual([text(MAIN_MENU), TRAVEL_OPTIONS, text(BOOKING_MENU)]);
  });

  it('presses the key once more when the line says it got no response after the key had time to land, and only once', () => {
    const repeat = `Sorry, we did not receive any response. Please try again. ${TRAVEL_OPTIONS}`;
    const d = new EngineDriver();
    const id = 'call-1';
    const fx: Effect[] = [];
    const feed = (input: Parameters<EngineDriver['feed']>[0]): void => {
      fx.push(...d.feed(input));
    };
    const later = (ms: number): number => (d.now += ms);
    const segment = (words: string): void => {
      for (let t = 0; t < 3_000; t += 20) feed({ kind: 'frame', nowMs: later(20), callId: id, ulaw: LOUD, silent: false });
      for (let t = 0; t < 700; t += 20) feed({ kind: 'frame', nowMs: later(20), callId: id, ulaw: QUIET, silent: true });
      feed({ kind: 'sttCommitted', nowMs: later(300), callId: id, text: words, confidence: 0.9 });
    };
    feed({ kind: 'start', nowMs: later(0), callId: id, anonId: 'anon-a', companyId: 'company-a', reason: AIR_INDIA.reason, tree: null });
    const goal = d.state.calls[id]?.ask;
    if (goal === null || goal === undefined) throw new Error('no goal ask');
    feed({ kind: 'modelAnswer', nowMs: later(900), callId: id, askId: goal.askId, answer: { purpose: 'goal', goalLabel: 'baggage' }, usage: null });
    feed({ kind: 'created', nowMs: later(300), callId: id });
    feed({ kind: 'callStatus', nowMs: later(2_000), callId: id, status: 'in-progress' });
    feed({ kind: 'streamStart', nowMs: later(100), callId: id });
    segment(TRAVEL_OPTIONS);
    const ask = d.state.calls[id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask');
    feed({ kind: 'modelAnswer', nowMs: later(MODEL_MS), callId: id, askId: ask.askId, answer: { purpose: 'menu', choice: { kind: 'key', keys: '1' }, reason: 'Travel.', prompt: null, goalLabel: null }, usage: null });
    segment(repeat);
    segment(repeat);
    const pressed = fx.flatMap((e) => (e.kind === 'keyUpdate' ? [e.keys] : []));
    expect(pressed).toEqual(['1', '1']);
    expect(d.state.calls[id]?.ask).toBeNull();
    expect(fx.filter((e) => e.kind === 'emit' && e.event.type === 'menu_heard')).toHaveLength(1);
  });
});

// A line of each kind, frame by frame: a menu read in two Segments, the model
// pressing 1 on the first, then what the line does with the key.
function earlyKey(line: 'takes' | 'ignores'): { pressed: { keys: string; atMs: number }[]; boxes: string[]; askedAbout: string[]; menuEnd: number } {
  const FIRST = 'For flight bookings, please press one. For flight status, please press two.';
  const REST = 'For baggage, please press three. For all other inquiries, please press four.';
  const NEXT = 'For a new booking, please press one. To change a booking, please press two.';
  const d = new EngineDriver();
  const id = 'call-1';
  const fx: Effect[] = [];
  const feed = (input: Parameters<EngineDriver['feed']>[0]): void => {
    fx.push(...d.feed(input));
  };
  const later = (ms: number): number => (d.now += ms);
  const frames = (ms: number, loud: boolean): void => {
    for (let t = 0; t < ms; t += 20) feed({ kind: 'frame', nowMs: later(20), callId: id, ulaw: loud ? LOUD : QUIET, silent: !loud });
  };
  const commit = (words: string): void => {
    feed({ kind: 'sttCommitted', nowMs: later(300), callId: id, text: words, confidence: 0.9 });
  };
  const answerWith = (choice: Choice, prompt: string | null): void => {
    const ask = d.state.calls[id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask');
    feed({ kind: 'modelAnswer', nowMs: d.now, callId: id, askId: ask.askId, answer: { purpose: 'menu', choice, reason: 'A turn.', prompt, goalLabel: null }, usage: null });
  };
  feed({ kind: 'start', nowMs: later(0), callId: id, anonId: 'anon-a', companyId: 'company-a', reason: 'I want to book a flight to Delhi.', tree: null });
  const goal = d.state.calls[id]?.ask;
  if (goal === null || goal === undefined) throw new Error('no goal ask');
  feed({ kind: 'modelAnswer', nowMs: later(900), callId: id, askId: goal.askId, answer: { purpose: 'goal', goalLabel: 'bookings' }, usage: null });
  feed({ kind: 'created', nowMs: later(300), callId: id });
  feed({ kind: 'callStatus', nowMs: later(2_000), callId: id, status: 'in-progress' });
  feed({ kind: 'streamStart', nowMs: later(100), callId: id });
  frames(4_000, true);
  frames(700, false);
  commit(FIRST);
  // The line goes on with the rest of the menu while the model answers.
  frames(MODEL_MS - 300, true);
  answerWith({ kind: 'key', keys: '1' }, FIRST);
  let menuEnd: number;
  if (line === 'takes') {
    // The key lands about a second later, and the line stops mid-sentence.
    frames(1_000, true);
    menuEnd = d.now;
    frames(700, false);
    commit('For baggage, please');
  } else {
    // It plays its prompt to the end, then waits for a key.
    frames(3_000, true);
    menuEnd = d.now;
    frames(700, false);
    commit(REST);
  }
  frames(1_500, false);
  frames(3_500, true);
  frames(700, false);
  commit(NEXT);
  answerWith({ kind: 'key', keys: '1' }, NEXT);
  frames(3_000, false);
  const pressed: { keys: string; atMs: number }[] = [];
  for (const step of d.steps) for (const e of step.effects) if (e.kind === 'keyUpdate') pressed.push({ keys: e.keys, atMs: step.input.nowMs });
  const boxes = fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'menu_heard' ? [e.event.text] : []));
  const askedAbout = fx.flatMap((e) => (e.kind === 'askModel' && e.ask.purpose === 'menu' ? [e.ask.pieces?.at(-1) ?? ''] : []));
  return { pressed, boxes, askedAbout, menuEnd };
}

describe('a key pressed before the menu has finished (owner, 2 Dec 2026)', () => {
  it('on a line that takes keys early: one press, and the new menu that follows is never pressed for twice', () => {
    const run = earlyKey('takes');
    expect(run.pressed.map((k) => k.keys)).toEqual(['1', '1']);
    expect(run.boxes).toEqual(['For flight bookings, please press one. For flight status, please press two.', 'For a new booking, please press one. To change a booking, please press two.']);
    // The words the key cut off are only transcript: no box, and no second press.
  });

  it('on a line that takes no key while its prompt plays: the same key once more the moment the menu stops, and nothing lands in the next menu', () => {
    const run = earlyKey('ignores');
    // 1 early, 1 again as the menu stopped, and 1 chosen by the model on the next menu.
    expect(run.pressed.map((k) => k.keys)).toEqual(['1', '1', '1']);
    const again = run.pressed[1];
    if (again === undefined) throw new Error('no second press');
    // Pressed when the menu's last Segment came back, under a second after it stopped (silence, then the text).
    expect(again.atMs - run.menuEnd).toBeLessThanOrEqual(1_000);
    // The rest of the menu was never a box or a question for the model.
    expect(run.boxes).toEqual(['For flight bookings, please press one. For flight status, please press two.', 'For a new booking, please press one. To change a booking, please press two.']);
    expect(run.askedAbout).not.toContain('For baggage, please press three. For all other inquiries, please press four.');
  });
});

describe('the menu prompt never waits on a menu read to its end', () => {
  async function requestFor(ask: MenuAsk): Promise<MessageRequest> {
    const sent: MessageRequest[] = [];
    const create: CreateMessage = (request) => {
      sent.push(request);
      return Promise.resolve({ content: [{ type: 'text', text: '{"reason": "x", "action": "listen"}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
    };
    await anthropicModels('test-key', create).ask('fast', ask);
    const request = sent[0];
    if (request === undefined) throw new Error('nothing sent');
    return request;
  }
  const ask: MenuAsk = { purpose: 'menu', reason: AIR_INDIA.reason, goalLabel: 'baggage', path: null, heard: text(TRAVEL_MENU), pieces: [text(TRAVEL_MENU)] };

  it('tells the model to choose the closest option, and never to wait or listen once a menu has been read', async () => {
    const system = (await requestFor(ask)).system;
    expect(system).toMatch(/closest/);
    expect(system).toMatch(/never "wait" or "listen"/);
    expect(system).toMatch(/only a key the menu offers/i);
  });

  it('says when the line has read the menu and asked again', async () => {
    const plain = await requestFor(ask);
    const repeated = await requestFor({ ...ask, repeated: true });
    const said = (r: MessageRequest): string => JSON.stringify(r.messages);
    expect(said(plain)).not.toMatch(/asked again/);
    expect(said(repeated)).toMatch(/asked again/);
  });
});
