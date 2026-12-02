// Regression, from the owner's Marriott call (1 Dec 2026, f4c75157; the
// transcript is test/fixtures/transcripts/marriott-reservations-map.json).
// The owner: "The boxes drawn in map was random ... The boxes drawn on map must
// be perfect and accurate and not random." and "Our agent repeated a same line
// twice."
// 1. Each prompt the engine waited through (the greeting, the French option,
//    the recording and privacy notices) drew a box on the map, named from its
//    first words. Only a real menu is a step now; the rest is transcript.
// 2. A menu step's name comes from the Planning_Model, off the critical path,
//    as a step_labelled event; it never changes the step's identity.
// 3. What the voice agent says counts as said on the call, so the engine's own
//    fallback never says it again.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { EngineContext, Effect, ModelAnswer } from '../../src/calls/state.ts';
import { parseLabel } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
const CONNECT = '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://call.example.test/twilio/agent-stream"/></Connect></Response>';

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const MARRIOTT = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/marriott-reservations-map.json'), 'utf8')) as Transcript;
const seg = (i: number): string => MARRIOTT.segments[i]?.text ?? '';
const FIRST = 'I have a question about booking a room in Chicago next month.';
const MAIN_MENU = 'For reservations, press 1. For an existing booking, press 2. For rewards, press 3.';
const BOOKING_MENU = 'To change a booking, press 1. To cancel a booking, press 2.';

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  constructor(voiceAgent = true) {
    const ctx: EngineContext = { ...this.d.ctx, voiceAgent };
    Object.defineProperty(this.d, 'ctx', { value: ctx });
  }

  feed(input: Parameters<EngineDriver['feed']>[0]): void {
    this.fx.push(...this.d.feed(input));
  }

  later(ms: number): number {
    this.d.now += ms;
    return this.d.now;
  }

  answer(answer: ModelAnswer): void {
    const ask = this.d.state.calls[this.id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask out');
    this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: null });
  }

  segment(text: string, ms = 2_000): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < 700; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'company-a', reason: MARRIOTT.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'reservations' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  of<K extends Effect['kind']>(kind: K): Extract<Effect, { kind: K }>[] {
    return this.fx.filter((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  }

  emitted(type: string): Record<string, unknown>[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === type ? [e.event as unknown as Record<string, unknown>] : []));
  }

  steps(): string[] {
    return (this.d.state.calls[this.id]?.steps ?? []).map((s) => (s.heard.kind === 'prompt' ? s.heard.text : `(${s.heard.outcome})`));
  }
}

describe('the map draws only real menus (Marriott call f4c75157)', () => {
  it('draws no box for the greeting, the French option or the recording notices the engine waited through', () => {
    const call = new Call();
    call.answered();
    for (const i of [0, 1, 2, 3]) {
      call.segment(seg(i), 2_000);
      call.answer(menu({ kind: 'wait' }));
    }
    expect(call.emitted('menu_heard')).toEqual([]);
    expect(call.steps()).toEqual([]);
    // Every one of them is still in the transcript.
    const lines = call.emitted('transcript_line').map((e) => e['text']);
    for (const i of [0, 1, 2, 3]) expect(lines).toContain(seg(i));
    // The voice assistant's question is the first step, and the transfer the queue after it.
    call.segment(seg(4), 1_500);
    call.answer(menu({ kind: 'speech', phrase: FIRST }));
    const connect = call.of('connectAgent').at(-1);
    if (connect === undefined) throw new Error('no hand-off');
    call.feed({ kind: 'agentReady', nowMs: call.later(300), callId: call.id, connectId: connect.connectId, twiml: CONNECT });
    call.segment(seg(18), 2_000);
    call.answer(menu({ kind: 'queue' }));
    expect(call.steps()).toEqual(['Voice assistant', '(queue)']);
  });

  it('still draws a real menu the engine waited through, and keeps the key pressed before it pending', () => {
    const call = new Call(false);
    call.answered();
    call.segment(MAIN_MENU, 3_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    call.segment(BOOKING_MENU, 3_000);
    call.answer(menu({ kind: 'wait' }));
    expect(call.steps()).toEqual([MAIN_MENU, BOOKING_MENU]);
    const step = call.d.state.calls[call.id]?.steps[1];
    expect(step?.action).toEqual({ kind: 'key', keys: '2' });
  });

  it('asks the Planning_Model for each menu step\'s name, with the option that led to it, and never waits on it', () => {
    const call = new Call(false);
    call.answered();
    call.segment(MAIN_MENU, 3_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    call.segment(BOOKING_MENU, 3_000);
    call.answer(menu({ kind: 'key', keys: '1' }));
    expect(call.of('labelStep').map((e) => [e.text, e.via])).toEqual([
      [MAIN_MENU, null],
      [BOOKING_MENU, 'An existing booking'],
    ]);
    // The key went out in the same step: nothing waited for a name.
    expect(call.of('keyUpdate').map((k) => k.keys)).toEqual(['2', '1']);
    expect(call.d.state.calls[call.id]?.ask).toBeNull();
  });

  it('sends the name as a step_labelled event, and drops one that is not a short line', () => {
    const call = new Call(false);
    call.answered();
    call.segment(MAIN_MENU, 3_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    call.feed({ kind: 'stepLabelled', nowMs: call.later(800), callId: call.id, text: MAIN_MENU, label: 'Main menu', usage: { model: 'planning', inputTokens: 90, outputTokens: 8 } });
    call.feed({ kind: 'stepLabelled', nowMs: call.later(10), callId: call.id, text: MAIN_MENU, label: 'x'.repeat(41), usage: null });
    expect(call.emitted('step_labelled')).toEqual([expect.objectContaining({ text: MAIN_MENU, label: 'Main menu' })]);
    expect(call.d.state.calls[call.id]?.usage.planningOut).toBe(8);
  });

  it('reads a name from the Planning_Model reply, and refuses anything else', () => {
    expect(parseLabel('{"label": "Billing and refunds."}')).toEqual({ purpose: 'label', label: 'Billing and refunds' });
    expect(parseLabel('{"label": "   "}')).toBeNull();
    expect(parseLabel('no json')).toBeNull();
  });
});

describe('never the same sentence twice (Marriott call f4c75157)', () => {
  it("counts the voice agent's words as said, so the engine's fallback never says them again", () => {
    const call = new Call();
    call.answered();
    call.segment(seg(4), 1_500);
    call.answer(menu({ kind: 'speech', phrase: FIRST }));
    const connect = call.of('connectAgent').at(-1);
    if (connect === undefined) throw new Error('no hand-off');
    call.feed({ kind: 'agentReady', nowMs: call.later(300), callId: call.id, connectId: connect.connectId, twiml: CONNECT });
    const said = 'Make a reservation.';
    call.feed({ kind: 'agentSaid', nowMs: call.later(500), callId: call.id, text: said });
    const state = call.d.state.calls[call.id];
    expect(state?.saidTexts).toContain(said);
    expect(state?.saidPhrases.length).toBeGreaterThan(0);
  });
});
