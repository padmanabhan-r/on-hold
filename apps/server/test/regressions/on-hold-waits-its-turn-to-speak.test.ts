// Regression, from the second real helpline call (Apple Support, 1 Dec 2026,
// call 2a76eb21; the transcript is test/fixtures/transcripts/
// apple-support-talk-over.json). Apple's voice assistant asked "What Apple
// product can I help you with today?" and the engine decided to answer 0.7 s
// after the question (35.2 s). While that answer was still being made and
// played, the assistant re-prompted ("Just checking in. Whenever you're..."),
// and the engine answered that too, 3 s after the first (38.4 s), so On Hold
// spoke over Apple's reply to its first answer. The owner: "The agent spoke and
// then our agent also spoke. Before that that agent was asking something and
// then it just interrupted."
//
// The rules now: a spoken answer waits for the line to fall quiet before it is
// played (with a cap); what the line said before On Hold's answer finished
// playing is kept in the transcript but never answered again; and if the line
// says something new after the answer was chosen but before it was played,
// the answer is dropped and the model is asked again with all of it. Keys
// are pressed at once, as before.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const APPLE = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/apple-support-talk-over.json'), 'utf8')) as Transcript;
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

  answer(answer: ModelAnswer, afterMs = 400): void {
    const ask = this.d.state.calls[this.id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask out');
    this.feed({ kind: 'modelAnswer', nowMs: this.later(afterMs), callId: this.id, askId: ask.askId, answer, usage: { model: 'fast', inputTokens: 200, outputTokens: 20 } });
  }

  loud(ms: number): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
  }

  quiet(ms: number): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
  }

  commit(text: string): void {
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }

  segment(text: string, ms = 2_000): void {
    this.loud(ms);
    this.quiet(700);
    this.commit(text);
  }

  menuAsks(): Extract<ModelAsk, { purpose: 'menu' }>[] {
    return this.fx.flatMap((e) => (e.kind === 'askModel' && e.ask.purpose === 'menu' ? [e.ask] : []));
  }

  said(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'speech_said' ? [e.event.text] : []));
  }

  phraseClips(): Extract<Effect, { kind: 'clipUpdate' }>[] {
    return this.fx.filter((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate' && e.clip.name === 'phrase');
  }

  lines(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'transcript_line' && e.event.speaker === 'menu' ? [e.event.text] : []));
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: APPLE.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'applecare support' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  clipDone(): void {
    const clip = this.phraseClips().at(-1);
    if (clip !== undefined) this.feed({ kind: 'clipFinished', nowMs: this.later(1_500), callId: this.id, clipId: clip.clipId });
  }

  // Up to the question, with the engine choosing to answer it.
  toTheQuestion(answer: ModelAnswer): void {
    this.answered();
    this.segment(seg(0), 4_000);
    this.answer(listen);
    this.segment(seg(1), 12_000);
    this.answer(listen);
    this.segment(seg(2), 5_000);
    this.answer(answer, 700);
  }
}

const speech = (phrase: string): ModelAnswer => ({ purpose: 'menu', choice: { kind: 'speech', phrase }, reason: 'A spoken question.', prompt: null, goalLabel: null });
const listen: ModelAnswer = { purpose: 'menu', choice: { kind: 'listen' }, reason: 'Still talking.', prompt: null, goalLabel: null };
const key = (keys: string): ModelAnswer => ({ purpose: 'menu', choice: { kind: 'key', keys }, reason: 'The option.', prompt: null, goalLabel: null });
const ANSWER = 'A question about AppleCare+ for my iPhone.';

describe('On Hold waits its turn to speak', () => {
  it("never answers the line's re-prompt that began while its own answer was still being made or played", () => {
    const call = new Call();
    call.toTheQuestion(speech(ANSWER));
    expect(call.said()).toEqual([ANSWER]);
    const asksBefore = call.menuAsks().length;
    // Apple re-prompts at once, before On Hold's answer has finished playing.
    call.segment(seg(3), 1_500);
    expect(call.menuAsks()).toHaveLength(asksBefore);
    expect(call.said()).toEqual([ANSWER]);
    expect(call.lines()).toContain(seg(3));
    // Once the answer has played, what the line says next is a new turn.
    call.clipDone();
    call.segment(seg(4), 8_000);
    expect(call.menuAsks()).toHaveLength(asksBefore + 1);
    expect(call.menuAsks().at(-1)?.pieces).toEqual([seg(4)]);
  });

  it('holds a spoken answer until the line falls quiet', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(0), 4_000);
    call.answer(listen);
    call.segment(seg(2), 5_000);
    // The line starts talking again while the model is still choosing.
    call.loud(200);
    call.answer(speech(ANSWER), 300);
    call.loud(1_200);
    expect(call.phraseClips()).toHaveLength(0);
    expect(call.said()).toEqual([]);
    call.quiet(700);
    // Its words are still being transcribed: not yet.
    expect(call.phraseClips()).toHaveLength(0);
    // They began before the answer was chosen, so they don't change it.
    call.commit(seg(3));
    call.quiet(200);
    expect(call.phraseClips()).toHaveLength(1);
    expect(call.said()).toEqual([ANSWER]);
  });

  it('drops an answer the line has moved past, and asks again with everything heard', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(0), 4_000);
    call.answer(listen);
    call.segment(seg(2), 5_000);
    // The line goes on talking while the model chooses; its words are still
    // being transcribed when the answer comes back, so the answer waits.
    call.loud(1_500);
    call.quiet(700);
    call.answer(speech(ANSWER), 100);
    const asksBefore = call.menuAsks().length;
    // A new question, begun after the answer was chosen and before it played.
    call.quiet(100);
    call.loud(2_000);
    call.quiet(700);
    call.commit(seg(3));
    expect(call.said()).toEqual([]);
    call.commit('Is this for a new iPhone or one you already own?');
    expect(call.said()).toEqual([]);
    expect(call.phraseClips()).toHaveLength(0);
    expect(call.menuAsks()).toHaveLength(asksBefore + 1);
    expect(call.menuAsks().at(-1)?.pieces?.at(-1)).toBe('Is this for a new iPhone or one you already own?');
    expect(call.menuAsks().at(-1)?.pieces).toContain(seg(2));
  });

  it('speaks anyway once it has waited long enough for a line that never stops', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(2), 5_000);
    call.loud(100);
    call.answer(speech(ANSWER), 200);
    call.loud(2_000);
    expect(call.said()).toEqual([]);
    call.loud(6_000);
    expect(call.said()).toEqual([ANSWER]);
  });

  it('still presses a key at once, even while the line is talking', () => {
    const call = new Call();
    call.answered();
    call.segment('For billing, press two.', 3_000);
    call.loud(200);
    call.answer(key('2'), 300);
    expect(call.fx.some((e) => e.kind === 'keyUpdate' && e.keys === '2')).toBe(true);
  });
});
