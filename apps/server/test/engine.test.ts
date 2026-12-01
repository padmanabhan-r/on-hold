// Example runs of the Call_Engine reducer: a first demo call that works the
// menu to a person and the join, a later one on the Saved_Route, and a
// create-call Twilio refuses. The properties cover the rules; these pin the
// order of what a call does.
import { DEMO_AGENT_GREETING, DEMO_BILLING_MENU, DEMO_HOLD_MESSAGES, DEMO_MAIN_MENU, DEMO_NOTICE, DEMO_QUEUE_INTRO } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import type { Effect, ModelAnswer } from '../src/calls/state.ts';
import { ASSISTANT, DEMO_NUMBER, EngineDriver, savedDemoTree } from './support/engine-driver.ts';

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

  start(tree = null as ReturnType<typeof savedDemoTree> | null): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: 'I need a refund', tree });
  }

  answer(answer: ModelAnswer): Effect[] {
    const ask = this.d.state.calls[this.id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask out');
    return this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: { model: 'fast', inputTokens: 200, outputTokens: 20 } });
  }

  // A Segment of `ms` of sound, the silence that ends it, then STT's text.
  segment(text: string, ms = 2_000, silenceMs = 700): Effect[] {
    const out: Effect[] = [];
    for (let t = 0; t < ms; t += 20) out.push(...this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false }));
    for (let t = 0; t < silenceMs; t += 20) out.push(...this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true }));
    out.push(...this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 }));
    return out;
  }

  events(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' ? [e.event.type] : []));
  }

  of<K extends Effect['kind']>(kind: K): Extract<Effect, { kind: K }>[] {
    return this.fx.filter((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  }
}

describe('Call_Engine reducer', () => {
  it('works the demo menu, waits on hold, hears the agent and hands over to the browser', () => {
    const call = new Call();
    call.start();
    call.answer({ purpose: 'goal', goalLabel: 'Refunds' });
    const [create] = call.of('createCall');
    expect(create).toEqual({ kind: 'createCall', callId: 'call-1', to: DEMO_NUMBER, from: ASSISTANT, timeLimit: 240, sendDigits: null });

    call.feed({ kind: 'created', nowMs: call.later(300), callId: call.id });
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    call.feed({ kind: 'streamStart', nowMs: call.later(100), callId: call.id });

    call.segment(DEMO_MAIN_MENU.prompt, 10_000);
    call.answer({ purpose: 'menu', choice: { kind: 'key', keys: '2' }, reason: '2 is billing and refunds.', prompt: null, goalLabel: null });
    call.segment(DEMO_BILLING_MENU.prompt, 10_000);
    call.answer({ purpose: 'menu', choice: { kind: 'key', keys: '1' }, reason: '1 is a refund.', prompt: null, goalLabel: null });
    expect(call.of('keyUpdate').map((k) => k.keys)).toEqual(['2', '1']);

    call.segment(DEMO_QUEUE_INTRO);
    call.answer({ purpose: 'menu', choice: { kind: 'queue' }, reason: 'A queue for the refunds team.', prompt: null, goalLabel: null });
    expect(call.d.state.calls[call.id]?.phase).toBe('hold');

    // Music STT hears no words: no model is asked. The announcement holds a
    // Recording_Phrase: no model is asked either.
    const asksBefore = call.of('askModel').length;
    call.segment('[music]', 12_000);
    call.segment(DEMO_HOLD_MESSAGES[0] ?? '', 4_000);
    expect(call.of('askModel').length).toBe(asksBefore);

    // The agent's greeting ends in a question, then a second of silence.
    call.segment(DEMO_AGENT_GREETING, 3_000, 1_100);
    call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.92 });
    const notice = call.of('clipUpdate').find((c) => c.clip.name === 'notice');
    expect(notice).toBeDefined();
    expect(call.of('dialBrowser')).toEqual([]); // not before the Notice has played

    call.feed({ kind: 'clipFinished', nowMs: call.later(9_000), callId: call.id, clipId: notice?.clipId ?? -1 });
    const [dial] = call.of('dialBrowser');
    expect(dial?.identity).toBe('user_anona');
    call.feed({ kind: 'browserLeg', nowMs: call.later(500), callId: call.id, dialId: dial?.dialId ?? -1, status: 'ringing' });
    const joinFx = call.feed({ kind: 'browserLeg', nowMs: call.later(4_000), callId: call.id, dialId: dial?.dialId ?? -1, status: 'in-progress' });
    // The Listen_Stream is stopped before the user's audio is bridged.
    expect(joinFx.map((e) => (e.kind === 'emit' ? e.event.type : e.kind)).slice(0, 3)).toEqual(['stopStream', 'sttClose', 'user_joined']);

    // Frames after the join reach no one.
    const sent = call.of('sttSend').length;
    call.segment('anything at all');
    expect(call.of('sttSend').length).toBe(sent);

    call.feed({ kind: 'callStatus', nowMs: call.later(60_000), callId: call.id, status: 'completed' });
    call.answer({ purpose: 'summary', text: 'Pressed 2 then 1, waited on hold and reached Morgan. You joined.' });

    expect(call.events()).toEqual([
      'call_started',
      'call_answered',
      'transcript_line',
      'menu_heard',
      'key_pressed',
      'transcript_line',
      'menu_heard',
      'key_pressed',
      'transcript_line',
      'on_hold',
      'transcript_line',
      'transcript_line',
      'person_detected',
      'transcript_line',
      'join_window_opened',
      'user_joined',
      'call_ended',
      'summary',
    ]);
    const seqs = call.of('emit').map((e) => e.event.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i));
    expect(call.of('emit').find((e) => e.event.type === 'transcript_line' && e.event.speaker === 'assistant')?.event).toMatchObject({ text: DEMO_NOTICE });

    // The tree gets the whole path: two prompts, then a person with the goal label.
    const lastMerge = call.of('merge').at(-1);
    expect(lastMerge?.storeKey).toBe('demo-helpline#anon-a');
    expect(lastMerge?.path.steps.map((s) => s.action)).toEqual([{ kind: 'connect' }, { kind: 'key', keys: '2' }, { kind: 'key', keys: '1' }]);
    expect(lastMerge?.path.steps.at(-1)?.heard).toMatchObject({ kind: 'outcome', outcome: 'person', goalLabels: ['refunds'] });

    const [record] = call.of('writeRecord');
    expect(record?.record).toMatchObject({ companyId: 'demo-helpline', goalLabel: 'refunds', status: 'ended' });
    expect(record?.record.holdSeconds).toBeGreaterThan(20);
    expect(call.d.state.calls[call.id]).toBeUndefined();
  });

  it('dials a later demo call with Send_Digits from the saved route', () => {
    const call = new Call();
    call.start(savedDemoTree(call.d.now - 3_600_000));
    call.answer({ purpose: 'goal', goalLabel: 'refunds' });
    // Each prompt was first heard 1.1 s after the Action before it: 2 s, plus 1 s of margin.
    expect(call.of('createCall')[0]?.sendDigits).toBe('WWW2WWW1');
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    expect(call.events()).toEqual(['call_started', 'call_answered', 'menu_heard', 'key_pressed', 'menu_heard', 'key_pressed']);
    expect(call.of('keyUpdate')).toEqual([]); // the keys went with the create-call request

    call.segment(DEMO_QUEUE_INTRO);
    call.answer({ purpose: 'menu', choice: { kind: 'queue' }, reason: 'The refunds queue.', prompt: null, goalLabel: null });
    const merged = call.of('merge').at(-1)?.path;
    expect(merged?.steps.map((s) => s.action)).toEqual([{ kind: 'connect' }, { kind: 'key', keys: '2' }, { kind: 'key', keys: '1' }]);
    expect(merged?.steps.at(-1)?.heard).toMatchObject({ kind: 'outcome', outcome: 'queue' });
  });

  function onHold(): Call {
    const call = new Call();
    call.start();
    call.answer({ purpose: 'goal', goalLabel: 'refunds' });
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    call.segment(DEMO_QUEUE_INTRO);
    call.answer({ purpose: 'menu', choice: { kind: 'queue' }, reason: 'A queue.', prompt: null, goalLabel: null });
    return call;
  }

  it('confirms a person who asked no question by the Confirmation_Clip and a new Segment within 3 s', () => {
    const call = onHold();
    call.segment('Hello, refunds team, this is Morgan.', 2_000);
    call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.8 });
    const clip = call.of('clipUpdate').find((c) => c.clip.name === 'confirmation');
    expect(clip?.then).toEqual({ kind: 'listen' });
    expect(call.events()).not.toContain('person_detected');
    call.feed({ kind: 'clipFinished', nowMs: call.later(1_600), callId: call.id, clipId: clip?.clipId ?? -1 });
    call.later(1_500);
    call.segment('Yes, hello?', 600); // starts 1.5 s after the clip ended
    expect(call.events()).toContain('person_detected');
  });

  it('keeps holding when nobody speaks within 3 s of the Confirmation_Clip, and plays it at most twice a hold', () => {
    const call = onHold();
    for (const name of ['Morgan', 'Sam', 'Alex']) {
      call.segment(`Hello, refunds team, this is ${name}.`, 2_000);
      call.answer({ purpose: 'hold', label: 'person', evidence: null, confidence: 0.8 });
      const clips = call.of('clipUpdate').filter((c) => c.clip.name === 'confirmation');
      const last = clips.at(-1);
      if (last !== undefined) call.feed({ kind: 'clipFinished', nowMs: call.later(1_600), callId: call.id, clipId: last.clipId });
      call.feed({ kind: 'tick', nowMs: call.later(3_100) });
    }
    expect(call.of('clipUpdate').filter((c) => c.clip.name === 'confirmation')).toHaveLength(2);
    expect(call.events()).not.toContain('person_detected');
    expect(call.d.state.calls[call.id]?.phase).toBe('hold');
  });

  it('takes a recording answer only with evidence the Segment holds', () => {
    const call = onHold();
    call.segment('We are open from nine until five.', 2_000);
    call.answer({ purpose: 'hold', label: 'recording', evidence: 'we close at midnight', confidence: 0.9 });
    // No evidence in the text: unsure, so still on hold, with the line shown as the menu's.
    expect(call.d.state.calls[call.id]?.announcements).toEqual([]);
    call.segment('Thanks for waiting, we are open from nine until five, seven days a week.', 2_000);
    call.answer({ purpose: 'hold', label: 'recording', evidence: 'open from nine until five', confidence: 0.9 });
    expect(call.d.state.calls[call.id]?.announcements).toHaveLength(1);
  });

  it('ends a call Twilio refuses as cut off, and places no other', () => {
    const call = new Call();
    call.start();
    call.answer({ purpose: 'goal', goalLabel: 'refunds' });
    call.feed({ kind: 'createFailed', nowMs: call.later(300), callId: call.id, code: 21_216 });
    expect(call.events()).toEqual(['call_started', 'call_ended']);
    expect(call.of('emit').at(-1)?.event).toMatchObject({ type: 'call_ended', status: 'cut_off' });
    expect(call.of('log').some((l) => l.fields.code === 21_216)).toBe(true);
    expect(call.of('createCall')).toHaveLength(1);
  });
});
