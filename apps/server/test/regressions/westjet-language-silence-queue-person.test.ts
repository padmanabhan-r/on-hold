// Regression, from the owner's WestJet call (1 Dec 2026, 6d800d55; the
// transcript is test/fixtures/transcripts/westjet-voice-assistant.json). The
// owner: "It was a total mess."
// 1. A lone "To continue in English, press 1." got a wait; 1 was pressed only
//    after "I didn't catch that", and then pressed again on the French option.
// 2. The voice agent joined silent after Ava had already asked "How may I
//    assist you?", and spoke only after her re-prompt, 65 s later.
// 3. Ava's "Please hold on while I get that sorted for you." was taken for the
//    queue: the agent was taken off the line and the hold began.
// 4. Ava's "Are you satisfied with the information I provided?" was taken for
//    a person: the Notice was read to a bot and the owner was rung.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { EngineContext, Effect, ModelAnswer } from '../../src/calls/state.ts';
import { initiationMessage } from '../../src/calls/agent-bridge.ts';
import { voiceAgentBody } from '../../src/calls/voice-agent.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
const CONNECT = '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://call.example.test/twilio/agent-stream"/></Connect></Response>';

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const WESTJET = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/westjet-voice-assistant.json'), 'utf8')) as Transcript;
const seg = (i: number): string => WESTJET.segments[i]?.text ?? '';
const TRANSFER_COSTCO = 'Please hold while I transfer you to a customer service representative.';
const JOSEPH = 'Thank you for calling Costco Membership Services. My name is Joseph. How can I assist?';

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });
const FIRST = 'I have a question about the checked baggage allowance and fees for an economy flight.';

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  constructor() {
    const ctx: EngineContext = { ...this.d.ctx, voiceAgent: true };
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

  quiet(ms: number): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'company-a', reason: WESTJET.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'baggage' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  of<K extends Effect['kind']>(kind: K): Extract<Effect, { kind: K }>[] {
    return this.fx.filter((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  }

  events(type: string): number {
    return this.fx.filter((e) => e.kind === 'emit' && e.event.type === type).length;
  }

  state() {
    return this.d.state.calls[this.id];
  }

  // English pressed, then Ava asks and the line goes to the agent.
  toAgent(): void {
    this.answered();
    this.segment(seg(1), 2_000);
    this.answer(menu({ kind: 'key', keys: '1' }));
    this.segment(seg(6), 3_000);
    this.answer(menu({ kind: 'speech', phrase: FIRST }));
    const connect = this.of('connectAgent').at(-1);
    if (connect === undefined) throw new Error('no hand-off');
    this.feed({ kind: 'agentReady', nowMs: this.later(300), callId: this.id, connectId: connect.connectId, twiml: CONNECT });
    this.quiet(200);
  }
}

describe('the WestJet call, turn by turn', () => {
  it('never presses a key for an option in another language (the second "1" on the French line)', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(3), 2_000);
    call.answer(menu({ kind: 'key', keys: '1' }));
    expect(call.of('keyUpdate').map((k) => k.keys)).toEqual(['1']);
    call.segment(seg(4), 6_000);
    call.answer(menu({ kind: 'key', keys: '1' }));
    call.segment(seg(4), 6_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    expect(call.of('keyUpdate').map((k) => k.keys)).toEqual(['1']);
  });

  it('has the agent open with its reply as soon as it joins, when the bot has already asked', () => {
    const asked = initiationMessage({ signedUrl: 'wss://x', variables: { reason: 'r' }, phrase: FIRST });
    expect(asked).toMatchObject({ type: 'conversation_initiation_client_data', dynamic_variables: { reason: 'r' }, conversation_config_override: { agent: { first_message: FIRST } } });
    // Joining before the bot has asked (a line known to open on a voice assistant): silent until its turn.
    const early = initiationMessage({ signedUrl: 'wss://x', variables: { reason: 'r' }, phrase: '' });
    expect(early).not.toHaveProperty('conversation_config_override');
    expect(voiceAgentBody().platform_settings.overrides).toEqual({ conversation_config_override: { agent: { first_message: true } } });
  });

  it('keeps the agent on the line when the voice assistant says "please hold on while I get that sorted"', () => {
    const call = new Call();
    call.toAgent();
    call.segment(seg(8), 2_500);
    call.answer(menu({ kind: 'queue' }));
    expect(call.state()?.phase).toBe('menu');
    expect(call.state()?.agent.mode).toBe('on');
    expect(call.events('on_hold')).toBe(0);
  });

  it('still goes on hold when the voice assistant really transfers the call', () => {
    const call = new Call();
    call.toAgent();
    call.segment(TRANSFER_COSTCO, 3_000);
    call.answer(menu({ kind: 'queue' }));
    expect(call.state()?.phase).toBe('hold');
    expect(call.events('on_hold')).toBe(1);
  });

  it("never takes the voice assistant's own question for a person", () => {
    const call = new Call();
    call.toAgent();
    call.segment(seg(9), 6_000);
    call.answer(menu({ kind: 'wait' }));
    call.segment(seg(11), 2_500);
    call.answer(menu({ kind: 'person' }));
    call.quiet(1_500);
    expect(call.events('person_detected')).toBe(0);
    expect(call.of('clipUpdate')).toEqual([]);
    expect(call.state()?.agent.mode).toBe('on');
  });

  it('finds the person who picks up after a real transfer (Costco: Joseph)', () => {
    const call = new Call();
    call.toAgent();
    call.segment(TRANSFER_COSTCO, 3_000);
    call.answer(menu({ kind: 'queue' }));
    call.segment(JOSEPH, 4_000);
    call.answer({ purpose: 'hold', label: 'person', evidence: '', confidence: 0.95 });
    call.quiet(1_500);
    expect(call.events('person_detected')).toBe(1);
  });
});
