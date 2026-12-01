// Regression, from the owner after the Marriott call (1 Dec 2026): "our agent
// shouldn't immediately ask to start talking to customer care. It should not
// just keep repeating that immediately. It has to explain the problem and
// then at the right time it should ask if it can talk to an agent, not just
// keep saying it wants to talk to an agent." The first spoken answer
// explains the problem; a person is asked for only later, once, never in two
// answers in a row. The same rule is in the voice agent's prompt and the
// menu prompt. Built on the Apple and Marriott transcripts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer } from '../../src/calls/state.ts';
import { voiceAgentPrompt } from '../../src/calls/voice-agent.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const load = (name: string): Transcript => JSON.parse(readFileSync(join(SERVER_ROOT, `test/fixtures/transcripts/${name}.json`), 'utf8')) as Transcript;
const MARRIOTT = load('marriott-voice-assistant');
const APPLE = load('apple-support-voice-assistant');

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });
const say = (phrase: string): ModelAnswer => menu({ kind: 'speech', phrase });

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  readonly reason: string;

  constructor(reason: string) {
    this.reason = reason;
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

  segment(text: string, ms = 2_500): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < 700; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'company-a', reason: this.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'support' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  // The line asks, the model answers, the answer plays to its end.
  turn(text: string, answer: ModelAnswer): void {
    this.segment(text);
    this.answer(answer);
    for (let t = 0; t < 1_000; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    const clip = [...this.fx].reverse().find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate');
    if (clip !== undefined) this.feed({ kind: 'clipFinished', nowMs: this.later(1_500), callId: this.id, clipId: clip.clipId });
  }

  said(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'speech_said' ? [e.event.text] : []));
  }
}

const seg = (t: Transcript, i: number): string => t.segments[i]?.text ?? '';

describe('the problem is explained before a person is asked for', () => {
  it("never opens by asking for a person: a first answer that only asks is replaced by the caller's problem", () => {
    const call = new Call(APPLE.reason);
    call.answered();
    call.turn(seg(APPLE, 1), say('Can I speak to an advisor, please?'));
    expect(call.said()).toEqual([`${APPLE.reason.charAt(0).toUpperCase()}${APPLE.reason.slice(1)}.`]);
  });

  it('keeps the explanation and drops a request for a person joined to the first answer', () => {
    const call = new Call(MARRIOTT.reason);
    call.answered();
    call.turn(seg(MARRIOTT, 4), say("I'd like to ask about booking a room in Chicago next month. Could I speak with an agent, please?"));
    expect(call.said()).toEqual(["I'd like to ask about booking a room in Chicago next month."]);
  });

  it('asks for a person at the right time, once the problem is explained, and never in two answers in a row', () => {
    const call = new Call(MARRIOTT.reason);
    call.answered();
    call.turn(seg(MARRIOTT, 4), say("I'd like to ask about booking a room in Chicago next month."));
    // Self-service offered after the problem was explained: the right time to ask.
    call.turn(seg(MARRIOTT, 11), say('No, thank you. Could I speak with someone in reservations about this, please?'));
    // The line asks again what is needed, straight after the request: answered, not asked again.
    call.turn(seg(MARRIOTT, 8), say("Could I speak with a reservations agent, please? It's about booking a room."));
    expect(call.said()).toEqual([
      "I'd like to ask about booking a room in Chicago next month.",
      'No, thank you. Could I speak with someone in reservations about this, please?',
      "It's about booking a room.",
    ]);
  });

  it('says nothing rather than reading out a reason with digits or words the engine never says', () => {
    const call = new Call('Refund for order 4471-2290 on my card');
    call.answered();
    call.turn(seg(MARRIOTT, 4), say('Can I speak to an agent?'));
    expect(call.said()).toEqual([]);
  });
});

describe('both prompts carry the rule', () => {
  it("the voice agent explains first and asks for an agent only at the right time, never twice in a row", () => {
    const p = voiceAgentPrompt();
    expect(p).toMatch(/Explain the problem first/);
    expect(p).toMatch(/Never open by asking for an agent/);
    expect(p).toMatch(/once in the whole call, at the right time only[\s\S]*offers a transfer[\s\S]*cannot help[\s\S]*self-service[\s\S]*two exchanges/);
    expect(p).toMatch(/once you have asked, do not mention an agent/);
    expect(p).toMatch(/Never ask in two replies in a row/);
  });

  it('the menu prompt explains first and asks at the right time', async () => {
    const seen: MessageRequest[] = [];
    const capture: CreateMessage = async (request) => {
      seen.push(request);
      return { content: [{ type: 'text', text: '{"reason":"A question.","action":"speech","phrase":"A question about AppleCare+."}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
    };
    await anthropicModels('test-key', capture).ask('fast', { purpose: 'menu', reason: APPLE.reason, goalLabel: 'support', path: null, heard: seg(APPLE, 1), pieces: [seg(APPLE, 1)] } as never);
    const system = JSON.stringify(seen[0]?.system ?? '');
    expect(system).toMatch(/Explain the problem first/);
    expect(system).toMatch(/never asks for a person/);
    expect(system).toMatch(/only at the right time/);
    expect(system).toMatch(/Never ask for a person in two answers in a row/);
  });
});
