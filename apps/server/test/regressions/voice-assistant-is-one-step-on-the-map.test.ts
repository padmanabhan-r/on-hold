// Regression, from the second real Apple Support call (1 Dec 2026, call
// 2a76eb21). The owner: "Right now it is showing two flows... two main menus...
// It is kind of confusing." Each question Apple's voice assistant asked was
// merged as its own Prompt_Node, reached by a Speech_Action whose phrase
// changed from call to call, so the second call drew a second branch beside
// the first call's. Now the engine records the whole exchange as one
// Prompt_Node (VOICE_ASSISTANT_PROMPT), and the next stage hangs off it by a
// Wait_Action, so the second call merges into the same node.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emptyTree, merge, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { VOICE_ASSISTANT_PROMPT } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { Effect, ModelAnswer } from '../../src/calls/state.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
const fixture = (name: string): { reason: string; segments: { text: string }[] } =>
  JSON.parse(readFileSync(join(SERVER_ROOT, `test/fixtures/transcripts/${name}.json`), 'utf8')) as { reason: string; segments: { text: string }[] };
const APPLE_1 = fixture('apple-support-voice-assistant');
const APPLE_2 = fixture('apple-support-talk-over');
const MARRIOTT = fixture('marriott-voice-assistant');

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

  turn(text: string, answer: ModelAnswer): void {
    for (let t = 0; t < 2_500; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < 700; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
    this.answer(answer);
    for (let t = 0; t < 100; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    const clip = [...this.fx].reverse().find((e): e is Extract<Effect, { kind: 'clipUpdate' }> => e.kind === 'clipUpdate');
    if (clip !== undefined) this.feed({ kind: 'clipFinished', nowMs: this.later(1_500), callId: this.id, clipId: clip.clipId });
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: this.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'support' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  lastPath(): CallPath {
    const m = [...this.fx].reverse().find((e): e is Extract<Effect, { kind: 'merge' }> => e.kind === 'merge');
    if (m === undefined) throw new Error('no merge');
    return m.path;
  }

  heardTexts(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'menu_heard' ? [e.event.text] : []));
  }
}

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });
const say = (phrase: string): ModelAnswer => menu({ kind: 'speech', phrase });
const steps = (p: CallPath): [string, string][] =>
  p.steps.map((s) => [s.action.kind, s.heard.kind === 'prompt' ? s.heard.text : s.heard.outcome]);

function tree(...paths: CallPath[]): MenuTree {
  const empty = emptyTree('demo-helpline');
  if (!empty.ok) throw new Error('bad id');
  return paths.reduce((t, p) => {
    const merged = merge(t, p);
    if (!merged.ok) throw new Error(merged.error.code);
    return merged.value.tree;
  }, empty.value);
}

describe('a voice assistant is one step on the map', () => {
  it('records every spoken turn of one assistant as one Prompt_Node, and the queue after it by a wait', () => {
    const call = new Call(APPLE_1.reason);
    call.answered();
    call.turn(APPLE_1.segments[1]?.text ?? '', say('A question about AppleCare+ for my iPhone.'));
    call.turn(APPLE_1.segments[6]?.text ?? '', say("I'm not sure."));
    call.turn('Please hold while I connect you to an advisor.', menu({ kind: 'queue' }));
    expect(steps(call.lastPath())).toEqual([
      ['connect', VOICE_ASSISTANT_PROMPT],
      ['wait', 'queue'],
    ]);
    expect(call.heardTexts()).toEqual([VOICE_ASSISTANT_PROMPT]);
  });

  it('absorbs announcements the assistant makes between its questions', () => {
    const call = new Call(MARRIOTT.reason);
    call.answered();
    call.turn(MARRIOTT.segments[4]?.text ?? '', say('Booking a room in Chicago next month.'));
    call.turn(MARRIOTT.segments[12]?.text ?? '', menu({ kind: 'wait' }));
    call.turn(MARRIOTT.segments[14]?.text ?? '', say("I'm not sure."));
    call.turn(MARRIOTT.segments[15]?.text ?? '', menu({ kind: 'queue' }));
    expect(steps(call.lastPath())).toEqual([
      ['connect', VOICE_ASSISTANT_PROMPT],
      ['wait', 'queue'],
    ]);
  });

  it('merges the second Apple call into the first call’s node, not beside it', () => {
    const first = new Call(APPLE_1.reason);
    first.answered();
    first.turn(APPLE_1.segments[1]?.text ?? '', say('A question about AppleCare+ for my iPhone.'));
    first.turn(APPLE_1.segments[6]?.text ?? '', say("I'm not sure."));
    const second = new Call(APPLE_2.reason);
    second.answered();
    second.turn(APPLE_2.segments[2]?.text ?? '', say('AppleCare+ coverage for my iPhone.'));
    second.turn(APPLE_2.segments[4]?.text ?? '', say("I'd like to speak with an advisor, please."));
    const t = tree(first.lastPath(), second.lastPath());
    expect(t.nodes.filter((n) => n.kind === 'prompt')).toEqual([expect.objectContaining({ text: VOICE_ASSISTANT_PROMPT })]);
  });

  it('still draws a keyed menu as its own prompts', () => {
    const call = new Call('I was charged twice and need a refund');
    call.answered();
    call.turn('For billing and refunds, press two. For a power cut, press one.', menu({ kind: 'key', keys: '2' }));
    call.turn('For a refund, press one. To pay a bill, press two.', menu({ kind: 'key', keys: '1' }));
    call.turn('In a few words, tell us what the refund is for.', say('I was charged twice.'));
    call.turn('Thank you. Please hold.', menu({ kind: 'queue' }));
    expect(steps(call.lastPath())).toEqual([
      ['connect', 'For billing and refunds, press two. For a power cut, press one.'],
      ['key', 'For a refund, press one. To pay a bill, press two.'],
      ['key', VOICE_ASSISTANT_PROMPT],
      ['wait', 'queue'],
    ]);
  });
});
