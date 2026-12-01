// Regression, from the first real helpline call (Apple Support, 1 Dec 2026;
// the transcript is test/fixtures/transcripts/apple-support-voice-assistant.json).
// Its summary read "The assistant asked whether the iPhone was new or
// existing, and the call ended normally." Both were wrong: Apple's voice
// assistant asked that, and the owner ended the call himself before a person
// answered. The summary ask labelled every line with a bare speaker id
// ("menu: ..."), left out what On Hold's assistant said, and told the
// Planning_Model only "ended normally" for any call with the status `ended`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const APPLE = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/apple-support-voice-assistant.json'), 'utf8')) as Transcript;
const seg = (i: number): string => APPLE.segments[i]?.text ?? '';
const ANSWER = 'A question about AppleCare+ for my iPhone.';

type SummaryAsk = Extract<ModelAsk, { purpose: 'summary' }>;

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

  summaryAsk(): SummaryAsk {
    const ask = this.fx.flatMap((e) => (e.kind === 'askModel' && e.ask.purpose === 'summary' ? [e.ask] : []))[0];
    if (ask === undefined) throw new Error('no summary ask');
    return ask;
  }
}

const speech = (phrase: string): ModelAnswer => ({ purpose: 'menu', choice: { kind: 'speech', phrase }, reason: 'A spoken question.', prompt: null, goalLabel: null });
const listen: ModelAnswer = { purpose: 'menu', choice: { kind: 'listen' }, reason: 'Still talking.', prompt: null, goalLabel: null };

// The Apple call as it went: one spoken answer, Apple's follow-up, then the owner hung up.
function appleCall(): Call {
  const call = new Call();
  call.answered();
  call.segment(seg(1), 8_000);
  call.answer(speech(ANSWER));
  call.clipDone();
  call.segment(seg(6), 8_000);
  call.answer(listen);
  call.feed({ kind: 'appMessage', nowMs: call.later(5_000), callId: call.id, anonId: 'anon-a', message: 'end' });
  return call;
}

describe('the summary says who said what, and how the call really ended', () => {
  it("gives the summary ask On Hold's own words in order, and a customer who hung up before a person answered", () => {
    const ask = appleCall().summaryAsk();
    expect(ask.ending).toBe('The customer ended the call before a person answered.');
    const said = (ask.timeline ?? []).map((l) => `${l.who}: ${l.text}`);
    const ours = said.findIndex((l) => l === `on_hold_said: ${ANSWER}`);
    const followUp = said.findIndex((l) => l.startsWith('company_system:') && l.includes('a new iPhone or one you already own'));
    expect(ours).toBeGreaterThanOrEqual(0);
    expect(followUp).toBeGreaterThan(ours);
  });

  it('labels each line in plain words, gives the precise ending, and forbids giving the company\'s questions to the assistant', async () => {
    const ask = appleCall().summaryAsk();
    const seen: MessageRequest[] = [];
    const capture: CreateMessage = async (request) => {
      seen.push(request);
      return { content: [{ type: 'text', text: '{"summary":"On Hold answered Apple\'s automated assistant; you hung up before a person answered."}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
    };
    await anthropicModels('test-key', capture).ask('planning', ask);
    const user = String(seen[0]?.messages[0]?.content ?? '');
    expect(user).toContain('How the call ended: The customer ended the call before a person answered.');
    expect(user).toContain(`On Hold's assistant said: "${ANSWER}"`);
    expect(user).toContain("The company's automated system: ");
    expect(user).not.toMatch(/^menu: /m);
    const system = String(seen[0]?.system ?? '');
    expect(system).toContain("Never say On Hold's assistant asked or said something the company's system or person said");
    expect(system).toContain('Use the ending exactly as given');
  });

  it('says so when the company hung up before a person answered', () => {
    const hungUp = new Call();
    hungUp.answered();
    hungUp.segment(seg(1), 8_000);
    hungUp.answer(listen);
    hungUp.feed({ kind: 'callStatus', nowMs: hungUp.later(1_000), callId: hungUp.id, status: 'completed' });
    expect(hungUp.summaryAsk().ending).toBe("The company's line hung up before a person answered.");
  });
});
