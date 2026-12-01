// Regression, from the third real helpline call (Marriott Reservations,
// 1 Dec 2026, call 3786dfaf; the transcript is test/fixtures/transcripts/
// marriott-voice-assistant.json). The voice assistant mixed questions with
// announcements. The engine answered almost every Segment, statements
// included ("Okay.", "Just so you know..."), said "Can I speak to an advisor,
// please?" again and again, and when a person finally picked up ("Thank you
// for calling Marriott Reservations. My name is James. May I have your first
// and last name, please?") it answered him with speech instead of finding a
// person. The owner: "the bot kept sounding very rude to the other bot ...
// even after that it said, 'Can I speak to an advisor please?'".
//
// The rules now: the model answers only questions or requests put to the
// caller, the engine never says the same sentence twice and asks for an agent
// at most twice a call, and the menu step can find a person.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { anthropicModels, parseMenu, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const MARRIOTT = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/marriott-voice-assistant.json'), 'utf8')) as Transcript;
const seg = (i: number): string => MARRIOTT.segments[i]?.text ?? '';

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

  quiet(ms: number): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
  }

  clipDone(): void {
    const clip = [...this.fx].reverse().find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate');
    if (clip !== undefined) this.feed({ kind: 'clipFinished', nowMs: this.later(1_500), callId: this.id, clipId: clip.clipId });
  }

  menuAsks(): Extract<ModelAsk, { purpose: 'menu' }>[] {
    return this.fx.flatMap((e) => (e.kind === 'askModel' && e.ask.purpose === 'menu' ? [e.ask] : []));
  }

  said(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'speech_said' ? [e.event.text] : []));
  }

  events(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' ? [e.event.type] : []));
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: MARRIOTT.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'reservations' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  // One turn: the line speaks, the model answers, a spoken answer is played.
  turn(text: string, answer: ModelAnswer): void {
    this.segment(text, 2_500);
    this.answer(answer);
    this.quiet(100);
    this.clipDone();
  }
}

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });
const say = (phrase: string): ModelAnswer => menu({ kind: 'speech', phrase });
const AGENT = "I'd like to speak with a reservations agent, please.";

describe('a voice assistant that mixes questions and announcements, then a person', () => {
  it('never says the same sentence twice', () => {
    const call = new Call();
    call.answered();
    call.turn(seg(4), say('A question about booking a room in Chicago.'));
    call.turn(seg(5), say('A question about booking a room in Chicago.'));
    expect(call.said()).toEqual(['A question about booking a room in Chicago.']);
  });

  it('explains the problem first, asks for a person once, and never in two answers in a row', () => {
    const call = new Call();
    call.answered();
    // The owner's rule (1 Dec 2026): a first answer that only asks for a person says the problem instead.
    call.turn(seg(7), say(AGENT));
    // "...what are you calling about?": the problem was explained, so a request now is fine.
    call.turn(seg(8), say('Booking a room. Could I speak with an agent, please?'));
    // A new question straight after the request: answered, the request taken out.
    call.turn(seg(11), say('No, thank you. May I speak to a representative?'));
    expect(call.said()).toEqual([`${MARRIOTT.reason.charAt(0).toUpperCase()}${MARRIOTT.reason.slice(1)}.`, 'Booking a room. Could I speak with an agent, please?', 'No, thank you.']);
  });

  it("answers a new question without asking for a person again, once it has asked", () => {
    const call = new Call();
    call.answered();
    call.turn(seg(4), say(`Booking a room in Chicago next month. ${AGENT}`));
    call.turn(seg(11), say(`No, thank you. ${AGENT}`));
    call.turn(seg(14), say(AGENT));
    // The first answer explains only; the request comes with the next answer, and not again.
    expect(call.said()).toEqual(['Booking a room in Chicago next month.', `No, thank you. ${AGENT}`]);
  });

  it('tells the model every sentence it has already said', () => {
    const call = new Call();
    call.answered();
    call.turn(seg(4), say('A question about booking a room in Chicago.'));
    call.segment(seg(11), 2_500);
    expect(call.menuAsks().at(-1)?.said).toEqual(['A question about booking a room in Chicago.']);
  });

  it('finds a person on the menu step after the hold and a survey key, and never answers him with speech', () => {
    const call = new Call();
    call.answered();
    call.turn(seg(15), menu({ kind: 'queue' }));
    // On hold, the survey offer is taken for a menu, and the model declines it.
    call.segment(seg(17), 4_000);
    const hold = call.d.state.calls[call.id]?.ask;
    expect(hold?.purpose).toBe('hold');
    call.feed({ kind: 'modelAnswer', nowMs: call.later(400), callId: call.id, askId: hold?.askId ?? -1, answer: { purpose: 'hold', label: 'menu', evidence: null, confidence: 0.8 }, usage: null });
    call.answer(menu({ kind: 'wait' }));
    // Then James picks up.
    call.segment(seg(18), 4_000);
    call.answer(menu({ kind: 'person' }));
    call.quiet(1_200);
    expect(call.events()).toContain('person_detected');
    expect(call.said()).toEqual([]);
    expect(call.d.state.calls[call.id]?.phase).toBe('notice');
  });
});

describe('the menu ask', () => {
  it('reads "person" as a live person on the line', () => {
    expect(parseMenu('{"reason":"An agent gave his name.","action":"person"}')).toMatchObject({ purpose: 'menu', choice: { kind: 'person' } });
  });

  it('tells the model to answer only questions, to find a person, and what it already said', async () => {
    const seen: MessageRequest[] = [];
    const capture: CreateMessage = async (request) => {
      seen.push(request);
      return { content: [{ type: 'text', text: '{"reason":"An announcement.","action":"wait"}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
    };
    await anthropicModels('test-key', capture).ask('fast', {
      purpose: 'menu',
      reason: MARRIOTT.reason,
      goalLabel: 'reservations',
      path: null,
      heard: seg(13),
      pieces: [seg(13)],
      spoken: 2,
      said: ['Booking a room in Chicago next month.', AGENT],
    });
    const system = String(seen[0]?.system ?? '');
    const user = String((seen[0]?.messages[0] as { content?: unknown } | undefined)?.content ?? '');
    expect(system).toContain('Never answer a statement');
    expect(system).toContain('"person"');
    expect(system).not.toContain('Can I speak to an advisor, please?');
    expect(user).toContain(AGENT);
  });
});
