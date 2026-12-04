// Once a call has reached the queue, the voice agent is never handed the line
// again (Delta, 4 Dec 2026: the assistant asked for a name from the queue, the
// agent took the line back and stayed connected through 3½ minutes of hold
// adverts). safety.md: the engine takes the line back for the queue. An
// assistant that speaks again from the queue gets the engine's own answer.
import { describe, expect, it } from 'vitest';
import type { EngineContext, Effect, ModelAnswer } from '../../src/calls/state.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
const CONNECT =
  '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://api.elevenlabs.io/v1/convai/conversation/twilio?x=1"/></Connect></Response>';
const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });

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
  of<K extends Effect['kind']>(kind: K): Extract<Effect, { kind: K }>[] {
    return this.fx.filter((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  }
  state() {
    return this.d.state.calls[this.id];
  }
}

describe('the voice agent after the queue', () => {
  it('is not handed the line again when the assistant speaks from the queue', () => {
    const call = new Call();
    call.feed({ kind: 'start', nowMs: call.later(0), callId: call.id, anonId: 'anon-a', companyId: 'company-a', reason: 'A question about checked bag fees on domestic flights.' });
    call.answer({ purpose: 'goal', goalLabel: 'baggage' });
    call.feed({ kind: 'created', nowMs: call.later(300), callId: call.id });
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    call.feed({ kind: 'streamStart', nowMs: call.later(100), callId: call.id });

    // The voice assistant asks; the agent takes the line.
    call.segment("Hi, I'm the virtual assistant. Tell me in a few words what you're calling about.", 2_500);
    call.answer(menu({ kind: 'speech', phrase: 'I have a question about checked bag fees on domestic flights.' }));
    const first = call.of('connectAgent')[0];
    expect(first).toBeDefined();
    call.feed({ kind: 'agentReady', nowMs: call.later(800), callId: call.id, connectId: first?.connectId ?? -1, twiml: CONNECT });
    expect(call.state()?.agent.mode).toBe('on');

    // The transfer: the queue, and the engine takes the line back.
    call.segment('Transfer your call now.', 1_500);
    call.answer(menu({ kind: 'queue' }));
    expect(call.state()?.phase).toBe('hold');
    expect(call.state()?.agent.mode).toBe('off');

    // From the queue, the assistant asks again: back to the menu step.
    call.segment('Before I connect you, can I get the full name on the account?', 2_500);
    call.answer({ purpose: 'hold', label: 'menu', evidence: null, confidence: 0.9 });
    expect(call.state()?.phase).toBe('menu');
    call.answer(menu({ kind: 'speech', phrase: "I'm an automated assistant calling for a customer." }));

    // The engine answers itself; the agent is never connected again.
    expect(call.of('connectAgent')).toHaveLength(1);
    expect(call.state()?.agent.mode).toBe('off');
  });
});
