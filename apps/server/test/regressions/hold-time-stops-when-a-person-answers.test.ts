// Regression, from the phone checkpoint call of 1 Dec 2026 (docs/runs.md): the
// Call_Record kept 109 s of hold for a call whose hold ran 36 s, on hold to the
// agent's greeting, because it counted from on hold to the end of the call,
// the minute the caller talked with the agent included. The app's own hold
// timer (pwa Req 5.3) stops at the next Call_Event that changes the status, so
// the record and the screen disagreed. The summary ask had no hold length
// either, and the summary said "The lines show no hold length".
import { DEMO_AGENT_GREETING, DEMO_BILLING_MENU, DEMO_HOLD_MESSAGES, DEMO_MAIN_MENU, DEMO_QUEUE_INTRO } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import type { CallEvent } from '@on-hold/protocol';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  feed(input: Parameters<EngineDriver['feed']>[0]): Effect[] {
    const out = [...this.d.feed(input)];
    this.fx.push(...out);
    return out;
  }

  later(ms: number): number {
    this.d.now += ms;
    return this.d.now;
  }

  answer(answer: ModelAnswer): void {
    const ask = this.d.state.calls[this.id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask out');
    this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: { model: 'fast', inputTokens: 200, outputTokens: 20 } });
  }

  segment(text: string, ms = 2_000, silenceMs = 700): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < silenceMs; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }

  events(): CallEvent[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' ? [e.event] : []));
  }

  // The hold time the app shows (pwa Req 5.3): from each on hold Call_Event
  // to the next Call_Event that changes the status, in whole seconds.
  screenHoldSeconds(): number {
    const changes = new Set(['call_started', 'menu_heard', 'key_pressed', 'on_hold', 'person_detected', 'user_joined', 'call_ended']);
    let total = 0;
    let from: number | null = null;
    for (const e of this.events()) {
      if (!changes.has(e.type)) continue;
      if (from !== null && e.type !== 'on_hold') {
        total += Math.floor((e.at - from) / 1000);
        from = null;
      }
      if (e.type === 'on_hold' && from === null) from = e.at;
    }
    return total;
  }

  summaryAsk(): Extract<ModelAsk, { purpose: 'summary' }> | undefined {
    for (const e of this.fx) if (e.kind === 'askModel' && e.ask.purpose === 'summary') return e.ask;
    return undefined;
  }

  record() {
    return this.fx.find((e): e is Extract<Effect, { kind: 'writeRecord' }> => e.kind === 'writeRecord')?.record;
  }

  // Through the menu to the queue, as the demo helpline plays it.
  toHold(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: 'I need a refund', tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'Refunds' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
    this.segment(DEMO_MAIN_MENU.prompt, 10_000);
    this.answer({ purpose: 'menu', choice: { kind: 'key', keys: '2' }, reason: '2 is billing and refunds.', prompt: null, goalLabel: null });
    this.segment(DEMO_BILLING_MENU.prompt, 10_000);
    this.answer({ purpose: 'menu', choice: { kind: 'key', keys: '1' }, reason: '1 is a refund.', prompt: null, goalLabel: null });
    this.segment(DEMO_QUEUE_INTRO);
    this.answer({ purpose: 'menu', choice: { kind: 'queue' }, reason: 'A queue for the refunds team.', prompt: null, goalLabel: null });
  }
}

describe('the hold time a call keeps', () => {
  it('stops when a person answers, not when the call ends after the join', () => {
    const call = new Call();
    call.toHold();
    // Some 25 s on hold, then the agent's greeting.
    call.segment('[music]', 14_000);
    call.segment(DEMO_HOLD_MESSAGES[0] ?? '', 4_000);
    call.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.95 });
    const notice = call.fx.find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate' && e.clip.name === 'notice');
    call.feed({ kind: 'clipFinished', nowMs: call.later(12_000), callId: call.id, clipId: notice?.clipId ?? -1 });
    const dial = call.fx.find((e): e is Extract<Effect, { kind: 'dialBrowser' }> => e.kind === 'dialBrowser');
    call.feed({ kind: 'browserLeg', nowMs: call.later(1_000), callId: call.id, dialId: dial?.dialId ?? -1, status: 'ringing' });
    call.feed({ kind: 'browserLeg', nowMs: call.later(1_000), callId: call.id, dialId: dial?.dialId ?? -1, status: 'in-progress' });
    // The caller talks with the agent for a minute, then hangs up.
    call.feed({ kind: 'callStatus', nowMs: call.later(60_000), callId: call.id, status: 'completed' });

    const held = call.screenHoldSeconds();
    expect(call.events().map((e) => e.type)).toContain('person_detected');
    expect(held).toBeGreaterThan(15);
    expect(held).toBeLessThan(40);
    expect(call.summaryAsk()?.holdSeconds).toBe(held);
    call.answer({ purpose: 'summary', text: 'Pressed 2 then 1, waited on hold and reached Morgan. You joined.' });
    expect(call.record()?.holdSeconds).toBe(held);
  });

  it('runs to the end for a call cut off while still on hold', () => {
    const call = new Call();
    call.toHold();
    call.segment('[music]', 14_000);
    call.feed({ kind: 'callStatus', nowMs: call.later(5_000), callId: call.id, status: 'completed' });
    const held = call.screenHoldSeconds();
    expect(held).toBeGreaterThanOrEqual(19);
    expect(call.summaryAsk()?.holdSeconds).toBe(held);
    call.answer({ purpose: 'summary', text: 'Pressed 2 then 1 and waited on hold. The call was cut off.' });
    expect(call.record()?.holdSeconds).toBe(held);
  });
});

describe('the summary ask', () => {
  const ask = (holdSeconds: number): Extract<ModelAsk, { purpose: 'summary' }> => ({
    purpose: 'summary',
    transcript: [{ speaker: 'agent', text: 'Hello, Refunds team. This is Morgan.' }],
    path: null,
    status: 'ended',
    holdSeconds,
  });

  async function sent(holdSeconds: number): Promise<MessageRequest> {
    const seen: MessageRequest[] = [];
    const create: CreateMessage = async (request) => {
      seen.push(request);
      return { content: [{ type: 'text', text: '{"summary":"Waited on hold, then reached Morgan."}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
    };
    await anthropicModels('test-key', create).ask('planning', ask(holdSeconds));
    const request = seen[0];
    if (request === undefined) throw new Error('nothing sent');
    return request;
  }

  const userText = (request: MessageRequest): string => {
    const content = request.messages[0]?.content;
    return typeof content === 'string' ? content : JSON.stringify(content);
  };

  it('gives the Planning_Model the hold length, so the summary never says it is missing', async () => {
    const request = await sent(36);
    expect(userText(request)).toContain('Time on hold: 0:36');
    expect(JSON.stringify(request.system)).not.toMatch(/if the lines show it/);
  });

  it('says there was no hold when the call had none', async () => {
    expect(userText(await sent(0))).toContain('Time on hold: none');
  });
});
