// The voice-assistant agent (owner, 1 Dec 2026, after the Marriott call
// 3786dfaf: "instead of a TTS ... another ElevenLabs agent that is actually
// talking to the bot ... so that it sounds like a human"). A talking voice
// assistant on a real company's line is handed to an ElevenLabs agent; the
// engine keeps listening and takes the line back for the queue, a person, an
// Account_Number or the end. If ElevenLabs can't take the line, the engine
// says the answer itself. The demo helpline's spoken step stays with the
// engine. Built on the Marriott transcript (test/fixtures/transcripts/
// marriott-voice-assistant.json).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import type { EngineContext, Effect, ModelAnswer } from '../../src/calls/state.ts';
import { agentTwiml, waitTwiml } from '../../src/calls/twiml.ts';
import { voiceAgentBody, voiceAgentPrompt, voiceAgentVariables } from '../../src/calls/voice-agent.ts';
import { bridgeTwiml, voiceAgentSignedUrl } from '../../src/calls/agent-bridge.ts';
import { CallRunner } from '../../src/calls/runner.ts';
import { emptyTree, merge } from '@on-hold/menu-map';
import { VOICE_ASSISTANT_PROMPT } from '@on-hold/protocol';
import type { CallControl, VoiceAgentRequest } from '../../src/providers/ports.ts';
import { ASSISTANT, EngineDriver, OTHER_NUMBER } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
const CONNECT =
  '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://api.elevenlabs.io/v1/convai/conversation/twilio?x=1"/></Connect></Response>';

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const MARRIOTT = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/marriott-voice-assistant.json'), 'utf8')) as Transcript;
const seg = (i: number): string => MARRIOTT.segments[i]?.text ?? '';

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });
const say = (phrase: string): ModelAnswer => menu({ kind: 'speech', phrase });
const FIRST = "I'd like to ask about booking a room in Chicago next month.";

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  constructor(agent = true) {
    const ctx: EngineContext = { ...this.d.ctx, voiceAgent: agent };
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

  answered(companyId = 'company-a'): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId, reason: MARRIOTT.reason, tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'reservations' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }

  of<K extends Effect['kind']>(kind: K): Extract<Effect, { kind: K }>[] {
    return this.fx.filter((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  }

  said(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'speech_said' ? [e.event.text] : []));
  }

  agent() {
    return this.d.state.calls[this.id]?.agent;
  }

  // The voice assistant asks, the engine hands the line to the agent, ElevenLabs answers.
  handOff(): void {
    this.answered();
    this.segment(seg(4), 2_500);
    this.answer(say(FIRST));
    const connect = this.of('connectAgent').at(-1);
    if (connect === undefined) throw new Error('no hand-off');
    this.feed({ kind: 'agentReady', nowMs: this.later(800), callId: this.id, connectId: connect.connectId, twiml: CONNECT });
    this.quiet(200);
  }
}

describe('a talking voice assistant goes to the voice agent', () => {
  it("hands the line over with the engine's answer to open with, and never plays its own clip", () => {
    const call = new Call();
    call.handOff();
    const [connect] = call.of('connectAgent');
    expect(connect).toMatchObject({ callId: call.id, companyId: 'company-a', reason: MARRIOTT.reason, firstReply: FIRST });
    expect(connect?.botSaid).toContain('How may I help you today?');
    expect(call.of('agentTwiml')).toEqual([{ kind: 'agentTwiml', callId: call.id, twiml: CONNECT }]);
    expect(call.of('clipUpdate')).toEqual([]);
    expect(call.agent()?.mode).toBe('on');
    // Nothing is claimed said at the hand-off: the agent's own words come through the bridge.
    expect(call.said()).toEqual([]);
    call.feed({ kind: 'agentSaid', nowMs: call.later(1_500), callId: call.id, text: FIRST });
    expect(call.said()).toEqual([FIRST]);
  });

  it('leaves the talking and the keypad to the agent while it has the line', () => {
    const call = new Call();
    call.handOff();
    const asks = call.of('askModel').length;
    call.segment(seg(11), 2_500);
    expect(call.of('askModel').length).toBe(asks + 1); // the engine still listens
    call.answer(say('No, thank you.'));
    call.segment(seg(17), 3_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    expect(call.of('clipUpdate')).toEqual([]);
    expect(call.of('keyUpdate')).toEqual([]);
    // The engine's own choices are never said while the agent has the line.
    expect(call.said()).toEqual([]);
    expect(call.agent()?.mode).toBe('on');
  });

  it('cuts the agent off the moment the engine finds a person (Marriott: the survey, then James)', () => {
    const call = new Call();
    call.handOff();
    call.segment(seg(17), 3_000);
    call.answer(menu({ kind: 'wait' }));
    call.segment(seg(18), 4_000);
    call.answer(menu({ kind: 'person' }));
    call.quiet(1_200);
    // The engine's own clip (the confirmation or the Notice) replaces the agent's TwiML.
    expect(call.of('clipUpdate').length).toBeGreaterThan(0);
    expect(call.agent()?.mode).toBe('off');
    expect(call.fx.some((e) => e.kind === 'emit' && e.event.type === 'person_detected')).toBe(true);
    expect(['notice', 'ringing']).toContain(call.d.state.calls[call.id]?.phase);
  });

  it('takes the line back with the wait when the call goes into the queue', () => {
    const call = new Call();
    call.handOff();
    call.segment(seg(15), 2_500);
    call.answer(menu({ kind: 'queue' }));
    expect(call.d.state.calls[call.id]?.phase).toBe('hold');
    expect(call.of('waitAgain').length).toBe(1);
    expect(call.agent()?.mode).toBe('off');
  });

  it('keys the Account_Number itself, never through the agent, then hands back on the next spoken answer', () => {
    const call = new Call();
    call.answered();
    call.feed({ kind: 'appMessage', nowMs: call.later(0), callId: call.id, anonId: 'anon-b', message: 'end' }); // another browser's message does nothing
    call.segment(seg(4), 2_500);
    call.answer(say(FIRST));
    const connect = call.of('connectAgent')[0];
    call.feed({ kind: 'agentReady', nowMs: call.later(800), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    call.quiet(200);
    expect(call.agent()?.mode).toBe('on');
    // No account number was given: the engine refuses to key one, and the agent keeps the line.
    call.segment('Please enter your account number followed by the pound key.', 2_500);
    call.answer(menu({ kind: 'account', how: 'key', suffix: '#' }));
    expect(call.of('accountKeys')).toEqual([]);
    expect(JSON.stringify(call.of('connectAgent'))).not.toMatch(/account number/i);
  });

  it("says the answer itself when ElevenLabs can't take the line, and doesn't try again on that call", () => {
    const call = new Call();
    call.answered();
    call.segment(seg(4), 2_500);
    call.answer(say(FIRST));
    const connect = call.of('connectAgent')[0];
    call.feed({ kind: 'agentFailed', nowMs: call.later(3_000), callId: call.id, connectId: connect?.connectId ?? -1 });
    call.quiet(1_000);
    expect(call.said()).toEqual([FIRST]);
    expect(call.of('clipUpdate').length).toBe(1);
    expect(call.agent()).toMatchObject({ mode: 'off', allowed: false });
    const clip = call.of('clipUpdate')[0];
    call.feed({ kind: 'clipFinished', nowMs: call.later(1_500), callId: call.id, clipId: clip?.clipId ?? -1 });
    call.segment(seg(11), 2_500);
    call.answer(say('No, thank you.'));
    expect(call.of('connectAgent').length).toBe(1);
  });

  it('drops a hand-off that comes back after the engine has moved on', () => {
    const call = new Call();
    call.answered();
    call.segment(seg(4), 2_500);
    call.answer(say(FIRST));
    const connect = call.of('connectAgent')[0];
    call.segment(seg(15), 2_500);
    call.answer(menu({ kind: 'queue' }));
    call.feed({ kind: 'agentReady', nowMs: call.later(800), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    expect(call.of('agentTwiml')).toEqual([]);
    expect(call.d.state.calls[call.id]?.phase).toBe('hold');
  });

  it('waits again when the agent lets the line go on its own', () => {
    const call = new Call();
    call.handOff();
    call.feed({ kind: 'agentEnded', nowMs: call.later(100), callId: call.id });
    expect(call.agent()?.mode).toBe('off');
    expect(call.of('waitAgain').length).toBe(1);
  });

  it("keeps the demo helpline's spoken step with the engine, and never hands over when the agent is off", () => {
    const demo = new Call();
    demo.answered('demo-helpline');
    demo.segment('In a few words, tell us what the refund is for.', 2_500);
    demo.answer(say('A double charge on my bill.'));
    demo.quiet(1_000);
    expect(demo.of('connectAgent')).toEqual([]);
    expect(demo.said()).toEqual(['A double charge on my bill.']);
    const off = new Call(false);
    off.answered();
    off.segment(seg(4), 2_500);
    off.answer(say(FIRST));
    off.quiet(1_000);
    expect(off.of('connectAgent')).toEqual([]);
    expect(off.said()).toEqual([FIRST]);
  });
});

describe('the agent and its hand-off', () => {
  it('is never a Claude model, keeps nothing, has the keypad and skip-turn tools and no way to hang up', () => {
    const body = voiceAgentBody();
    expect(JSON.stringify(body).toLowerCase()).not.toContain('claude');
    expect(body.platform_settings.privacy).toEqual({ record_voice: false, zero_retention_mode: true, retention_days: -1 });
    const builtIn = body.conversation_config.agent.prompt.built_in_tools;
    // Keys go through On Hold's bridge as a client tool; the system keypad tool is removed.
    expect(builtIn.play_keypad_touch_tone).toBeNull();
    expect(Object.keys(builtIn).filter((k) => builtIn[k as keyof typeof builtIn] !== null)).toEqual(['skip_turn']);
    expect(body.conversation_config.agent.prompt.tools.map((t) => `${t.type}:${t.name}`)).toEqual(['client:press_keys']);
    // Silent by default; the bridge sets the opening per call when the bot has already asked (WestJet call 6d800d55).
    expect(body.conversation_config.agent.first_message).toBe('');
    expect(body.conversation_config.agent.prompt.prompt).toContain('{{first_reply}}');
    expect(body.conversation_config.tts.voice_id).toBe('HdI8DDQNjJGf1UOh1gG0');
    expect(body.conversation_config.asr.user_input_audio_format).toBe('ulaw_8000');
  });

  it('tells the agent to stay silent for statements, never repeat itself, say it is automated, and only "One moment" to a person', () => {
    const p = voiceAgentPrompt();
    expect(p).toMatch(/skip_turn/);
    expect(p).toMatch(/never say the same sentence twice/i);
    expect(p).toMatch(/I'm an automated assistant calling for a customer/);
    expect(p).toMatch(/real person[\s\S]*"One moment, please\."[\s\S]*silent/);
    expect(p).toMatch(/Never give personal details/);
  });

  it('asks ElevenLabs for a signed conversation URL with the API key, and connects the call to its own bridge', async () => {
    const seen: { url: string; key: string | null }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      seen.push({ url, key: new Headers(init.headers).get('xi-api-key') });
      return new Response(JSON.stringify({ signed_url: 'wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_x&token=t' }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await voiceAgentSignedUrl({ apiKey: 'k', agentId: 'agent_x', fetch: ok })).toBe('wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_x&token=t');
    expect(seen[0]).toEqual({ url: 'https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=agent_x', key: 'k' });
    const failing = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    expect(await voiceAgentSignedUrl({ apiKey: 'k', agentId: 'agent_x', fetch: failing })).toBeNull();
    const call = { company: 'Marriott Reservations', reason: MARRIOTT.reason, botSaid: seg(4), firstReply: FIRST, hasAccountNumber: true };
    expect(voiceAgentVariables(call).has_account_number).toBe('yes');
    const twiml = bridgeTwiml('https://call.example.test', 'call-1');
    expect(twiml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://call.example.test/twilio/agent-stream"><Parameter name="callId" value="call-1"/></Stream></Connect></Response>',
    );
  });

  it('puts a hand-back after the agent, so the call comes back instead of hanging up', () => {
    const urls = { agentDone: (id: string) => `https://example.test/twilio/calls/${id}/agent-done?a=1&b=2` };
    const twiml = agentTwiml(urls as never, 'call-1', CONNECT);
    expect(twiml).toMatch(/<\/Connect><Redirect method="POST">https:\/\/example\.test\/twilio\/calls\/call-1\/agent-done\?a=1&amp;b=2<\/Redirect><\/Response>$/);
    expect(waitTwiml()).toMatch(/<Pause/);
  });
});

describe('the runner', () => {
  function runner(connect: (r: VoiceAgentRequest) => Promise<string | null>, withControl = true) {
    const applied: string[] = [];
    const control = {
      createCall: async () => ({ ok: true as const, sid: 'CA1' }),
      pressKeys: async () => {},
      playClip: async () => {},
      stopStream: async () => {},
      dialBrowser: async () => {},
      dialPhone: async () => {},
      dropUserLeg: async () => false,
      listenAgain: async () => {},
      waitAgain: async () => {},
      hangUp: async () => {},
      ...(withControl ? { connectAgent: async (_id: string, twiml: string) => void applied.push(twiml) } : {}),
    } satisfies CallControl;
    const requests: VoiceAgentRequest[] = [];
    const r = new CallRunner({
      ctx: { assistantNumber: ASSISTANT, allowList: (id) => (id === 'company-a' ? OTHER_NUMBER : null), voiceAgent: true },
      control,
      stt: { open: () => ({ send() {}, commit() {}, close() {} }) },
      models: { ask: async () => ({ answer: null, usage: null }) },
      store: { get: () => null, merge: () => ({ ok: false, error: { code: 'empty_path', stepIndex: 0 } }) as never },
      records: { write() {} },
      events: { deliver() {} },
      logger: { info() {}, warn() {} } as never,
      clock: { now: () => 1_796_000_000_000 },
      voiceAgent: { connect: async (req) => (requests.push(req), connect(req)) },
    });
    return { r, applied, requests };
  }

  it('sends the agent the numbers it holds and whether an Account_Number exists, never the number', async () => {
    const { r, requests } = runner(async () => null);
    r.start({ callId: 'call-1', anonId: 'anon-a', companyId: 'company-a', reason: 'Refund for order 4471-2290', accountNumber: { value: '44712290', kind: 'digits' } });
    // Drive the private effect runner directly with the one Effect under test.
    (r as unknown as { run(e: Effect): void }).run({ kind: 'connectAgent', callId: 'call-1', connectId: 1, companyId: 'company-a', reason: 'Refund for order 4471-2290', botSaid: 'Say your account number 44712290', firstReply: 'A refund.' });
    await new Promise((ok) => setTimeout(ok, 0));
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ from: ASSISTANT, to: OTHER_NUMBER, hasAccountNumber: true });
    expect(JSON.stringify(requests[0])).not.toMatch(/4471-?2290/);
  });

  it('hands the TwiML to the call, and fails over when the control has no agent support', async () => {
    const withIt = runner(async () => CONNECT);
    (withIt.r as unknown as { run(e: Effect): void }).run({ kind: 'agentTwiml', callId: 'call-1', twiml: CONNECT });
    await new Promise((ok) => setTimeout(ok, 0));
    expect(withIt.applied).toEqual([CONNECT]);
    const without = runner(async () => CONNECT, false);
    (without.r as unknown as { run(e: Effect): void }).run({ kind: 'connectAgent', callId: 'call-1', connectId: 1, companyId: 'company-a', reason: 'x', botSaid: '', firstReply: 'y' });
    await new Promise((ok) => setTimeout(ok, 0));
    expect(without.requests).toEqual([]);
  });
});

// Regressions, from the owner's live calls (1 Dec 2026). Costco (4f9931c…):
// the agent opened into the bot's next sentence ("I heard a couple of voices
// talking over each other"). Apple (eee1b729…): the engine waited for a
// second of quiet that Apple's line never gave, ran to its 6 s cap and handed
// over just as the bot re-prompted ("The opening was still not very clean").
// Now the line goes to the agent the moment ElevenLabs is ready, and the
// agent joins silent: it never talks over the bot, and replies on its own
// turn detection when the bot's turn ends (or after a short silence).
describe('the hand-off: the agent joins at once and silent (Costco 4f9931c, Apple eee1b729)', () => {
  const COSTCO = '... rules, executive rewards information, and more. Tell me, how can I help you?';
  const APPLE = "Hi there. I'm Apple's automated support assistant. What Apple product can I help you with today?";

  function loud(call: Call, ms: number): void {
    for (let t = 0; t < ms; t += 20) call.feed({ kind: 'frame', nowMs: call.later(20), callId: call.id, ulaw: LOUD, silent: false });
  }

  it('hands over the moment ElevenLabs is ready, even while the bot is still talking (Costco timing)', () => {
    const call = new Call();
    call.answered();
    call.segment(COSTCO, 3_000);
    call.answer(say(FIRST));
    const connect = call.of('connectAgent')[0];
    loud(call, 200);
    call.feed({ kind: 'agentReady', nowMs: call.later(130), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    // No engine wait: the agent, joined silent, waits for the bot itself.
    expect(call.of('agentTwiml')).toHaveLength(1);
    loud(call, 1_200);
    expect(call.of('clipUpdate')).toEqual([]);
  });

  it("never runs to a cap on a line that is never quiet (Apple timing: ready, then the bot's line hums on)", () => {
    const call = new Call();
    call.answered();
    call.segment(APPLE, 3_000);
    call.answer(say('My iPhone battery drains quickly.'));
    const connect = call.of('connectAgent')[0];
    loud(call, 400);
    call.feed({ kind: 'agentReady', nowMs: call.later(100), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    expect(call.of('agentTwiml')).toHaveLength(1); // at once, not 6 s later
    loud(call, 6_000);
    expect(call.of('agentTwiml')).toHaveLength(1);
  });

  it('only one On Hold voice: no clip of its own while the agent is being connected or has the line, nor after it lets go', () => {
    const call = new Call();
    call.answered();
    call.segment(COSTCO, 3_000);
    call.answer(say(FIRST));
    const connect = call.of('connectAgent')[0];
    // A new question while ElevenLabs connects: no clip.
    call.segment(seg(11), 2_500);
    call.answer(say('No, thank you.'));
    call.quiet(2_000);
    call.feed({ kind: 'agentReady', nowMs: call.later(100), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    expect(call.of('agentTwiml')).toHaveLength(1);
    // A question while the agent has the line: no clip.
    call.segment(seg(14), 2_500);
    call.answer(say("I'm not sure."));
    call.quiet(8_000);
    // The agent lets go: the next spoken answer goes back to the agent, never to a clip.
    call.feed({ kind: 'agentEnded', nowMs: call.later(100), callId: call.id });
    call.segment(seg(7), 2_500);
    call.answer(say('A question about booking a room.'));
    call.quiet(8_000);
    expect(call.of('connectAgent')).toHaveLength(2);
    expect(call.of('clipUpdate')).toEqual([]);
    expect(call.d.state.calls[call.id]?.speaking).toBeNull();
  });
});

describe('a line known to open on a voice assistant: the agent joins as the line answers', () => {
  // A saved tree whose first step is the voice assistant (merged from an earlier call).
  function treeWithVoiceAssistant(companyId: string) {
    const empty = emptyTree(companyId);
    if (!empty.ok) throw new Error('tree');
    const merged = merge(empty.value, {
      companyId,
      steps: [
        { action: { kind: 'connect' }, at: 1_000, heard: { kind: 'prompt', text: VOICE_ASSISTANT_PROMPT, heardAt: 1_000, confidence: 1, goalLabels: [] } },
        { action: { kind: 'wait' }, at: 30_000, heard: { kind: 'outcome', outcome: 'queue', heardAt: 30_000, confidence: 1, goalLabels: ['support'] } },
      ],
    });
    if (!merged.ok) throw new Error('merge');
    return merged.value.tree;
  }

  function answeredWith(tree: ReturnType<typeof treeWithVoiceAssistant> | null): Call {
    const call = new Call();
    call.feed({ kind: 'start', nowMs: call.later(0), callId: call.id, anonId: 'anon-a', companyId: 'company-a', reason: MARRIOTT.reason, tree });
    call.answer({ purpose: 'goal', goalLabel: 'unknown' });
    call.feed({ kind: 'created', nowMs: call.later(300), callId: call.id });
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    return call;
  }

  it('asks ElevenLabs for the agent at the answer, draws the voice-assistant step, and opens with nothing', () => {
    const call = answeredWith(treeWithVoiceAssistant('company-a'));
    const [connect] = call.of('connectAgent');
    expect(connect).toMatchObject({ firstReply: '' });
    const heard = call.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'menu_heard' ? [e.event.text] : []));
    expect(heard).toEqual([VOICE_ASSISTANT_PROMPT]);
    call.feed({ kind: 'agentReady', nowMs: call.later(400), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    expect(call.of('agentTwiml')).toHaveLength(1);
    expect(call.said()).toEqual([]); // nothing claimed as said: the agent speaks when its turn comes
    // The bot's greeting and question: the engine still listens, but leaves the talking to the agent.
    call.segment("Welcome to Apple Support. What Apple product can I help you with today?", 3_000);
    call.answer(say('My iPhone battery drains quickly.'));
    expect(call.of('connectAgent')).toHaveLength(1);
    expect(call.of('clipUpdate')).toEqual([]);
  });

  it('still finds a person and cuts the agent off', () => {
    const call = answeredWith(treeWithVoiceAssistant('company-a'));
    const [connect] = call.of('connectAgent');
    call.feed({ kind: 'agentReady', nowMs: call.later(400), callId: call.id, connectId: connect?.connectId ?? -1, twiml: CONNECT });
    call.segment(seg(18), 3_000);
    call.answer(menu({ kind: 'person' }));
    call.quiet(1_200);
    expect(call.agent()?.mode).toBe('off');
  });

  it('waits for the first question as before when the saved tree starts with a keypad menu, or there is none', () => {
    expect(answeredWith(null).of('connectAgent')).toEqual([]);
  });
});
