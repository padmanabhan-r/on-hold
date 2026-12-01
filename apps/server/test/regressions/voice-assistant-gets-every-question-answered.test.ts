// Regression, from the first real helpline call (Apple Support, 1 Dec 2026;
// docs/runs.md; the transcript is test/fixtures/transcripts/
// apple-support-voice-assistant.json). The line was a voice assistant, not a
// keyed menu: "What Apple product can I help you with today?". The engine
// answered only after the third Segment ("Are you still there?"), some 17 s
// late, then never again: every later question ("a new iPhone or one you
// already own?") got "listen", and the assistant kept asking until the owner
// hung up. The owner also heard nothing of what the engine said.
//
// Run against the real Fast_Model on that transcript (hand-run probe, no
// calls; 3 runs each), the old ask listened on the follow-up 3 of 3 times and
// on the first question alone 3 of 3. The ask below answered the first
// question 3 of 3 (0.9 to 1.8 s), the follow-up 3 of 3, kept listening while
// the assistant was still talking 6 of 6, said it is an automated assistant
// when asked 3 of 3, asked for an advisor after two answers 3 of 3, refused a
// card number 3 of 3, and still pressed 2 and 1 on the demo's menus, queued
// on "please hold" and answered the demo's spoken question, 3 of 3 each.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { anthropicModels, firstJsonObject, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const APPLE = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/apple-support-voice-assistant.json'), 'utf8')) as Transcript;
const seg = (i: number): string => APPLE.segments[i]?.text ?? '';

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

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
    this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: { model: 'fast', inputTokens: 200, outputTokens: 20 } });
  }

  segment(text: string, ms = 2_000): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < 700; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }

  menuAsks(): Extract<ModelAsk, { purpose: 'menu' }>[] {
    return this.fx.flatMap((e) => (e.kind === 'askModel' && e.ask.purpose === 'menu' ? [e.ask] : []));
  }

  said(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'speech_said' ? [e.event.text] : []));
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: APPLE.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'applecare support' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  clipDone(): void {
    const clip = [...this.fx].reverse().find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate');
    if (clip !== undefined) this.feed({ kind: 'clipFinished', nowMs: this.later(1_500), callId: this.id, clipId: clip.clipId });
  }
}

const speech = (phrase: string): ModelAnswer => ({ purpose: 'menu', choice: { kind: 'speech', phrase }, reason: 'A spoken question.', prompt: null, goalLabel: null });
const listen: ModelAnswer = { purpose: 'menu', choice: { kind: 'listen' }, reason: 'Still talking.', prompt: null, goalLabel: null };

describe('a voice assistant that asks questions out loud', () => {
  it('keeps asking the model after each answer, and tells it how many answers were given', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(0), 12_000);
    call.answer(listen);
    call.segment(seg(1), 8_000);
    call.answer(speech('A question about AppleCare+ for my iPhone.'));
    call.clipDone();
    for (const i of [3, 4, 5]) {
      call.segment(seg(i), 8_000);
      call.answer(listen);
    }
    call.segment(seg(6), 8_000);
    const asks = call.menuAsks();
    expect(asks).toHaveLength(6);
    expect(asks[1]?.spoken).toBe(0);
    expect(asks.at(-1)?.spoken).toBe(1);
    // The follow-up is asked about with only what was heard after the answer.
    expect(asks.at(-1)?.pieces).toEqual([seg(3), seg(4), seg(5), seg(6)]);
  });

  it('never says the same answer twice (Marriott call 3786dfaf: a repeat is not said at all)', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(1), 8_000);
    call.answer(speech('A question about AppleCare+ for my iPhone.'));
    call.clipDone();
    call.segment(seg(7), 8_000);
    call.answer(speech('A question about AppleCare+ for my iPhone!'));
    expect(call.said()).toEqual(['A question about AppleCare+ for my iPhone.']);
  });

  it('gives the model the rules for spoken questions, and how many answers it has given', async () => {
    const seen: MessageRequest[] = [];
    const capture: CreateMessage = async (request) => {
      seen.push(request);
      return { content: [{ type: 'text', text: '{"reason":"A question.","action":"speech","phrase":"AppleCare+ for my iPhone.","prompt":""}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
    };
    const reply = await anthropicModels('test-key', capture).ask('fast', { purpose: 'menu', reason: APPLE.reason, goalLabel: 'applecare support', path: null, heard: seg(6), pieces: [seg(6)], spoken: 1 });
    expect(reply.answer).toMatchObject({ purpose: 'menu', choice: { kind: 'speech', phrase: 'AppleCare+ for my iPhone.' } });
    const system = String(seen[0]?.system ?? '');
    expect(system).toContain('answer with "speech" only when the newest piece asks the caller a question');
    expect(system).toContain('Never guess');
    expect(system).toContain("I'm an automated assistant calling for a customer.");
    expect(system).toContain('Never say a sentence you have already said on this call');
    expect(String(seen[0]?.messages[0]?.content ?? '')).toContain('Spoken answers given so far on this call: 1');
  });

  it('reads the first JSON object of a reply that adds a second one after it', () => {
    const text = '{"reason":"first","action":"speech","phrase":"one"}\n\nCorrection: {"reason":"second","action":"speech","phrase":"two"}';
    expect(firstJsonObject(text)).toMatchObject({ reason: 'first', phrase: 'one' });
    expect(firstJsonObject('{"a":"a } brace in a string","b":1} trailing')).toEqual({ a: 'a } brace in a string', b: 1 });
  });
});
