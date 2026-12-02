// Take over and hand back (owner's request, 1 Dec 2026): the user can put
// themselves on the line during the menu or the hold, before a person
// answers, and hand the call back so On Hold waits again.
//
// - Take over stops the Listen_Stream and STT before the user's leg is rung,
//   presses no more keys, plays no Notice, and has no Join_Window.
// - While the user is on the line nothing is transcribed, and a person who
//   answers is theirs: no Notice, no ring.
// - Hand back drops the user's leg; once its Dial is over the call listens
//   again from the hold, and a person who answers later gets the whole
//   person-answered flow: the Notice, the ring, the Join_Window, the apology.
// - Their own keys are never sent to the engine, so the call's map gets no
//   step while they have the line.
import { DEMO_AGENT_GREETING, DEMO_BILLING_MENU, DEMO_MAIN_MENU, DEMO_QUEUE_INTRO, parseCallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { fallbackSummary } from '../../src/calls/reduce.ts';
import { JOIN_WINDOW_MS, TAKE_OVER_LIMIT, type Effect, type EngineInput, type ModelAnswer } from '../../src/calls/state.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  feed(input: EngineInput): Effect[] {
    const out = [...this.d.feed(input)];
    this.fx.push(...out);
    return out;
  }

  later(ms: number): number {
    this.d.now += ms;
    return this.d.now;
  }

  get call() {
    const c = this.d.state.calls[this.id];
    if (c === undefined) throw new Error('no call');
    return c;
  }

  answer(answer: ModelAnswer): Effect[] {
    const ask = this.d.state.calls[this.id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask out');
    return this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: null });
  }

  segment(text: string, ms = 2_000, silenceMs = 700): Effect[] {
    const out: Effect[] = [];
    for (let t = 0; t < ms; t += 20) out.push(...this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false }));
    for (let t = 0; t < silenceMs; t += 20) out.push(...this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true }));
    out.push(...this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 }));
    return out;
  }

  message(message: 'take_over' | 'hand_back' | 'end', anonId = 'anon-a'): Effect[] {
    return this.feed({ kind: 'appMessage', nowMs: this.later(50), callId: this.id, anonId, message });
  }

  leg(status: 'ringing' | 'in-progress' | 'completed' | 'no-answer' | 'canceled', via: 'status' | 'action' = 'status', dialId = this.call.dialId ?? -1): Effect[] {
    return this.feed({ kind: 'browserLeg', nowMs: this.later(500), callId: this.id, dialId, status, via });
  }

  // Started, answered, the main menu worked with 2, the billing menu heard.
  toMenu(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: 'I need a refund' });
    this.answer({ purpose: 'goal', goalLabel: 'refunds' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
    this.segment(DEMO_MAIN_MENU.prompt, 10_000);
    this.answer({ purpose: 'menu', choice: { kind: 'key', keys: '2' }, reason: '2 is billing.', prompt: null, goalLabel: null });
    this.segment(DEMO_BILLING_MENU.prompt, 8_000);
  }

  toHold(): void {
    this.toMenu();
    this.answer({ purpose: 'menu', choice: { kind: 'key', keys: '1' }, reason: '1 is a refund.', prompt: null, goalLabel: null });
    this.segment(DEMO_QUEUE_INTRO);
    this.answer({ purpose: 'menu', choice: { kind: 'queue' }, reason: 'A queue.', prompt: null, goalLabel: null });
    expect(this.call.phase).toBe('hold');
  }

  // Take over, and the user's browser answers the ring.
  takeOver(): void {
    this.message('take_over');
    this.leg('ringing');
    this.leg('in-progress');
  }

  events(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' ? [e.event.type] : []));
  }

  of<K extends Effect['kind']>(kind: K, fx: readonly Effect[] = this.fx): Extract<Effect, { kind: K }>[] {
    return fx.filter((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  }
}

const kinds = (fx: readonly Effect[]): string[] => fx.map((e) => (e.kind === 'emit' ? e.event.type : e.kind)).filter((k) => k !== 'log');

describe('Take over', () => {
  it('stops listening before the user is rung, with no Notice and no Join_Window', () => {
    const call = new Call();
    call.toHold();
    const fx = call.message('take_over');
    expect(kinds(fx)).toEqual(['stopStream', 'sttClose', 'dialBrowser']);
    expect(call.of('clipUpdate', fx)).toEqual([]);
    expect(call.call.phase).toBe('taking_over');

    call.leg('ringing');
    expect(call.call.joinDeadlineMs).toBeNull();
    // Past the Join_Window, nothing is apologised for: no person is waiting.
    call.feed({ kind: 'tick', nowMs: call.later(JOIN_WINDOW_MS + 5_000) });
    expect(call.of('clipUpdate').filter((c) => c.clip.name === 'apology')).toEqual([]);

    const joined = call.leg('in-progress');
    expect(kinds(joined)).toEqual(['user_took_over']);
    expect(call.call.phase).toBe('taken_over');
  });

  it('presses no key and asks no model once the user has the line, even for an answer already on its way', () => {
    const call = new Call();
    call.toMenu();
    const ask = call.call.ask;
    expect(ask?.purpose).toBe('menu');
    call.takeOver();
    // The menu answer that was out comes back now.
    call.feed({
      kind: 'modelAnswer',
      nowMs: call.later(100),
      callId: call.id,
      askId: ask?.askId ?? -1,
      answer: { purpose: 'menu', choice: { kind: 'key', keys: '1' }, reason: '1 is a refund.', prompt: null, goalLabel: null },
      usage: null,
    });
    const sentBefore = call.of('sttSend').length;
    const asksBefore = call.of('askModel').length;
    call.segment(DEMO_QUEUE_INTRO);
    call.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    expect(call.of('keyUpdate').map((k) => k.keys)).toEqual(['2']);
    expect(call.of('sttSend').length).toBe(sentBefore);
    expect(call.of('askModel').length).toBe(asksBefore);
    // A person who answers is the user's own: no Notice, no ring.
    expect(call.of('clipUpdate').filter((c) => c.clip.name === 'notice')).toEqual([]);
    expect(call.of('dialBrowser')).toHaveLength(1);
  });

  it('is taken once for a double tap, and never before the call is answered or once a person has answered', () => {
    const early = new Call();
    early.feed({ kind: 'start', nowMs: early.later(0), callId: early.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: 'refund' });
    early.answer({ purpose: 'goal', goalLabel: 'refunds' });
    expect(kinds(early.message('take_over'))).toEqual([]);

    const twice = new Call();
    twice.toHold();
    twice.message('take_over');
    expect(kinds(twice.message('take_over'))).toEqual([]);
    expect(twice.of('dialBrowser')).toHaveLength(1);

    const answered = new Call();
    answered.toHold();
    answered.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    answered.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.92 });
    expect(answered.call.phase).toBe('notice');
    expect(kinds(answered.message('take_over'))).toEqual([]);

    const stranger = new Call();
    stranger.toHold();
    expect(kinds(stranger.message('take_over', 'anon-z'))).toEqual([]);
  });

  it('ends the call when the user leaves the line without handing it back', () => {
    const call = new Call();
    call.toHold();
    call.takeOver();
    // Their own leg's status callback comes first; the Dial's end decides.
    expect(kinds(call.leg('completed', 'status'))).toEqual([]);
    const fx = call.leg('completed', 'action');
    expect(kinds(fx)).toContain('call_ended');
    call.answer({ purpose: 'summary', text: 'You took over the call.' });
    const [record] = call.of('writeRecord');
    expect(record?.record.status).toBe('ended');
  });

  it('listens again from where it was when the take-over never reached the user', () => {
    const call = new Call();
    call.toMenu();
    call.message('take_over');
    call.leg('ringing');
    const fx = call.leg('no-answer', 'action');
    expect(kinds(fx)).toEqual(['listenAgain', 'handed_back']);
    expect(call.call.phase).toBe('menu');
    expect(call.call.listening).toBe(true);
    call.feed({ kind: 'streamStart', nowMs: call.later(300), callId: call.id });
    const sent = call.of('sttSend').length;
    call.segment(DEMO_BILLING_MENU.prompt, 4_000);
    expect(call.of('sttSend').length).toBeGreaterThan(sent);
  });
});

describe('Hand back', () => {
  it('drops the user’s leg, listens again on hold, and gives a later person the whole hand-over', () => {
    const call = new Call();
    call.toHold();
    call.takeOver();
    const dialId = call.call.dialId ?? -1;
    const fx = call.message('hand_back');
    expect(kinds(fx)).toEqual(['dropUserLeg']);
    expect(call.of('dropUserLeg', fx)[0]?.dialId).toBe(dialId);
    expect(call.call.phase).toBe('handing_back');

    // Their leg's own callback, then the Dial's end, which the call's next TwiML answers.
    expect(kinds(call.leg('completed', 'status', dialId))).toEqual([]);
    const back = call.leg('completed', 'action', dialId);
    expect(kinds(back)).toEqual(['listenAgain', 'handed_back', 'on_hold']);
    expect(call.call.phase).toBe('hold');
    expect(call.call.listening).toBe(true);
    call.feed({ kind: 'streamStart', nowMs: call.later(300), callId: call.id });

    // A person answers: the Notice first, then the ring, then the Join_Window.
    call.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.92 });
    const notice = call.of('clipUpdate').find((c) => c.clip.name === 'notice');
    expect(notice).toBeDefined();
    expect(call.of('dialBrowser')).toHaveLength(1); // only the take-over's, before the Notice ends
    call.feed({ kind: 'clipFinished', nowMs: call.later(9_000), callId: call.id, clipId: notice?.clipId ?? -1 });
    expect(call.of('dialBrowser')).toHaveLength(2);
    call.leg('ringing');
    call.feed({ kind: 'tick', nowMs: call.later(JOIN_WINDOW_MS + 1_000) });
    const apology = call.of('clipUpdate').filter((c) => c.clip.name === 'apology');
    expect(apology).toHaveLength(1);
    // The call ends once the Apology has been said (its clip's end).
    call.feed({ kind: 'clipFinished', nowMs: call.later(7_400), callId: call.id, clipId: apology[0]?.clipId ?? -1 });
    expect(call.events()).toContain('call_ended');
  });

  it('cancels a take-over still ringing the user, then listens again', () => {
    const call = new Call();
    call.toHold();
    call.message('take_over');
    call.leg('ringing');
    expect(kinds(call.message('hand_back'))).toEqual(['dropUserLeg']);
    // The user's browser answers just as the hand-back goes out: it isn't bridged as a take-over.
    expect(kinds(call.leg('in-progress'))).toEqual([]);
    expect(kinds(call.leg('canceled', 'action'))).toEqual(['listenAgain', 'handed_back']);
    expect(call.call.phase).toBe('hold');
  });

  it('is refused unless the user has taken over, and after a person-answered join', () => {
    const call = new Call();
    call.toHold();
    expect(kinds(call.message('hand_back'))).toEqual([]);
    call.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.92 });
    const notice = call.of('clipUpdate').find((c) => c.clip.name === 'notice');
    call.feed({ kind: 'clipFinished', nowMs: call.later(9_000), callId: call.id, clipId: notice?.clipId ?? -1 });
    call.leg('ringing');
    call.leg('in-progress');
    expect(call.call.phase).toBe('joined');
    expect(kinds(call.message('hand_back'))).toEqual([]);
    expect(kinds(call.message('take_over'))).toEqual([]);
  });

  it('allows at most a few take-overs a call', () => {
    const call = new Call();
    call.toHold();
    for (let i = 0; i < TAKE_OVER_LIMIT; i += 1) {
      call.takeOver();
      call.message('hand_back');
      call.leg('completed', 'action');
      call.feed({ kind: 'streamStart', nowMs: call.later(300), callId: call.id });
    }
    expect(call.of('dialBrowser')).toHaveLength(TAKE_OVER_LIMIT);
    expect(kinds(call.message('take_over'))).toEqual([]);
    expect(call.call.phase).toBe('hold');
  });

  it('answers a stale Dial end with a wait, so a late callback never hangs the call up', () => {
    const call = new Call();
    call.toHold();
    call.takeOver();
    const dialId = call.call.dialId ?? -1;
    call.message('hand_back');
    call.leg('completed', 'action', dialId);
    const late = call.leg('completed', 'action', dialId);
    expect(kinds(late)).toEqual(['waitAgain']);
    expect(call.call.phase).toBe('hold');
  });
});

describe("the call's map and the summary", () => {
  it('adds no step while the user has the line, and only what it hears after they hand it back', () => {
    const call = new Call();
    call.toMenu();
    const before = call.call.steps.length;
    call.takeOver();
    call.message('hand_back');
    expect(call.call.steps.length).toBe(before);
    call.leg('completed', 'action');
    call.feed({ kind: 'streamStart', nowMs: call.later(300), callId: call.id });
    call.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.92 });
    expect(call.call.steps.at(-1)?.heard).toMatchObject({ kind: 'outcome', outcome: 'person' });
  });

  it('tells the summary the user took over, and every new Call_Event passes the Event_Parser', () => {
    const call = new Call();
    call.toHold();
    call.takeOver();
    call.message('end');
    const summaryAsk = call.of('askModel').find((a) => a.ask.purpose === 'summary');
    expect(summaryAsk?.ask).toMatchObject({ purpose: 'summary', tookOver: true });
    expect(fallbackSummary(call.call)).toContain('You took over the call');
    for (const e of call.of('emit')) expect(parseCallEvent(JSON.parse(JSON.stringify(e.event))).ok).toBe(true);
  });

  it('counts the hold the app shows: it stops when the user takes the line and starts again when handed back', () => {
    const call = new Call();
    call.toHold();
    call.feed({ kind: 'tick', nowMs: call.later(20_000) });
    call.takeOver();
    const held = call.call.heldSeconds;
    call.feed({ kind: 'tick', nowMs: call.later(60_000) });
    call.message('hand_back');
    call.leg('completed', 'action');
    expect(call.call.heldSeconds).toBe(held); // the minute on the line isn't hold
    expect(call.call.holdOpenAtMs).not.toBeNull();
  });
});
