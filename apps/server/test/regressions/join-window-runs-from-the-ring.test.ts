// Regression, from the Costco Member Services call (1 Dec 2026, 15:15 UTC):
// Joseph answered at 15:17:33, the Notice played, and the server rang the
// browser at 15:17:46, opening its 30 s Join_Window then. The page counted its
// 30 s from the person instead, so it disabled Join about 13 s before the
// server's window closed, and the owner couldn't join. The server now says
// when its window opens and how long it is, in a `join_window_opened`
// Call_Event sent when the user's leg rings, so the page and the server keep
// one clock. The window's length is one constant shared with the page. When
// the window passes, the Apology says the customer isn't available.
import { DEMO_AGENT_GREETING, DEMO_APOLOGY, DEMO_BILLING_MENU, DEMO_MAIN_MENU, DEMO_QUEUE_INTRO, JOIN_WINDOW_SECONDS, parseCallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { APOLOGY_CAP_MS, JOIN_WINDOW_MS, type Effect, type EngineInput, type ModelAnswer } from '../../src/calls/state.ts';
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

  leg(status: 'ringing' | 'in-progress', ms = 500): Effect[] {
    return this.feed({ kind: 'browserLeg', nowMs: this.later(ms), callId: this.id, dialId: this.call.dialId ?? -1, status, via: 'status' });
  }

  emitted(type: string, fx: readonly Effect[] = this.fx) {
    return fx.flatMap((e) => (e.kind === 'emit' && e.event.type === type ? [e.event] : []));
  }

  apologies(): number {
    return this.fx.filter((e) => e.kind === 'clipUpdate' && e.clip.name === 'apology').length;
  }

  // Through the menu to the hold, then a person answers and the Notice plays to its end.
  toNoticeDone(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: 'I need a refund', tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'refunds' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
    this.segment(DEMO_MAIN_MENU.prompt, 10_000);
    this.answer({ purpose: 'menu', choice: { kind: 'key', keys: '2' }, reason: '2 is billing.', prompt: null, goalLabel: null });
    this.segment(DEMO_BILLING_MENU.prompt, 8_000);
    this.answer({ purpose: 'menu', choice: { kind: 'key', keys: '1' }, reason: '1 is a refund.', prompt: null, goalLabel: null });
    this.segment(DEMO_QUEUE_INTRO);
    this.answer({ purpose: 'menu', choice: { kind: 'queue' }, reason: 'A queue.', prompt: null, goalLabel: null });
    expect(this.call.phase).toBe('hold');
    this.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    this.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.95 });
    const notice = this.fx.find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate' && e.clip.name === 'notice');
    expect(notice).toBeDefined();
    // The Notice took 13 s on the Costco call before the browser was rung.
    this.feed({ kind: 'clipFinished', nowMs: this.later(13_000), callId: this.id, clipId: notice?.clipId ?? -1 });
  }
}

describe('the Join_Window runs from the ring, on one clock', () => {
  it('is one constant, shared with the page', () => {
    expect(JOIN_WINDOW_MS).toBe(JOIN_WINDOW_SECONDS * 1000);
    expect(JOIN_WINDOW_SECONDS).toBe(30);
  });

  it('says nothing about the window while the Notice plays, and opens it when the user is rung', () => {
    const call = new Call();
    call.toNoticeDone();
    expect(call.emitted('person_detected')).toHaveLength(1);
    expect(call.emitted('join_window_opened')).toEqual([]);

    const rung = call.leg('ringing');
    const opened = call.emitted('join_window_opened', rung);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS });
    expect(parseCallEvent(opened[0]).ok).toBe(true);
    expect(call.call.joinDeadlineMs).toBe(call.d.now + JOIN_WINDOW_MS);

    // A second ringing callback for the same leg opens nothing more.
    expect(call.emitted('join_window_opened', call.leg('ringing', 200))).toEqual([]);
  });

  it('keeps the window open for its whole length after the ring, though more than 30 s have passed since the person answered', () => {
    const call = new Call();
    call.toNoticeDone();
    call.leg('ringing');
    const ringAt = call.d.now;
    // 30 s after the person answered, 17 s after the ring: the Costco page had disabled Join here.
    call.feed({ kind: 'tick', nowMs: call.later(17_000) });
    expect(call.apologies()).toBe(0);
    call.feed({ kind: 'tick', nowMs: ringAt + JOIN_WINDOW_MS - 500 });
    call.d.now = ringAt + JOIN_WINDOW_MS - 500;
    expect(call.apologies()).toBe(0);
    // The user joins with half a second left: bridged.
    const joined = call.leg('in-progress', 100);
    expect(call.emitted('user_joined', joined)).toHaveLength(1);
  });

  it('apologises once the window has passed, saying the customer is not available, and ends the call only when it has been said', () => {
    const call = new Call();
    call.toNoticeDone();
    call.leg('ringing');
    call.feed({ kind: 'tick', nowMs: call.later(JOIN_WINDOW_MS + 1_000) });
    expect(call.apologies()).toBe(1);
    expect(DEMO_APOLOGY).toBe("I'm sorry, the customer isn't available right now, so I'll end the call here. Thank you for your time, and goodbye.");
    // The Apology is shown as it plays, and the call is still up.
    const said = call.emitted('transcript_line').map((e) => ('text' in e ? e.text : ''));
    expect(said).toContain(DEMO_APOLOGY);
    expect(call.call.phase).toBe('apologising');
    expect(call.emitted('call_ended')).toEqual([]);
    expect(call.fx.filter((e) => e.kind === 'stopStream')).toEqual([]);
    // Nothing more is sent to speech-to-text.
    expect(call.call.listening).toBe(false);

    const clip = call.fx.find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate' && e.clip.name === 'apology');
    const done = call.feed({ kind: 'clipFinished', nowMs: call.later(7_400), callId: call.id, clipId: clip?.clipId ?? -1 });
    expect(call.emitted('call_ended', done)[0]).toMatchObject({ status: 'missed' });
    expect(done.filter((e) => e.kind === 'hangUp')).toEqual([]); // its TwiML hangs up
  });

  it('plays the Apology to a page listening in, until the line hangs up', () => {
    const call = new Call();
    call.toNoticeDone();
    call.feed({ kind: 'appMessage', nowMs: call.later(10), callId: call.id, anonId: 'anon-a', message: 'listen' });
    call.leg('ringing');
    call.feed({ kind: 'tick', nowMs: call.later(JOIN_WINDOW_MS + 1_000) });
    const heard = call.feed({ kind: 'frame', nowMs: call.later(20), callId: call.id, ulaw: LOUD, silent: false });
    expect(heard.filter((e) => e.kind === 'listenAudio')).toHaveLength(1);
    expect(heard.filter((e) => e.kind === 'sttSend')).toEqual([]);
    // The line hangs up after the Apology: the call ends, missed.
    const over = call.feed({ kind: 'callStatus', nowMs: call.later(7_000), callId: call.id, status: 'completed' });
    expect(call.emitted('call_ended', over)[0]).toMatchObject({ status: 'missed' });
    expect(call.feed({ kind: 'frame', nowMs: call.later(20), callId: call.id, ulaw: LOUD, silent: false }).filter((e) => e.kind === 'listenAudio')).toEqual([]);
  });

  it('hangs up itself if the Apology has not ended the call within its cap', () => {
    const call = new Call();
    call.toNoticeDone();
    call.leg('ringing');
    call.feed({ kind: 'tick', nowMs: call.later(JOIN_WINDOW_MS + 1_000) });
    const capped = call.feed({ kind: 'tick', nowMs: call.later(APOLOGY_CAP_MS + 100) });
    expect(call.emitted('call_ended', capped)[0]).toMatchObject({ status: 'missed' });
    expect(capped.filter((e) => e.kind === 'hangUp')).toHaveLength(1);
  });
});
