// Regression, from the owner's WestJet call (1 Dec 2026, 0aa…437b0dae9902):
// the engine pressed 1 for English, WestJet's voice assistant asked "How may I
// assist you?", the voice agent took the line and spoke, but the owner heard
// nothing of it in Listen in ("once the voice assistant came in, it was just
// blank"), the who's-talking light never lit and the transcript held none of
// its words: with ElevenLabs' register-call TwiML the agent's audio went
// straight from Twilio to ElevenLabs. Now the call is bridged through this
// server (calls/agent-bridge.ts), so the agent's audio and words pass here.
import { describe, expect, it } from 'vitest';
import { AgentBridges, AGENT_START_TIMEOUT_MS, dtmfUlaw, handleAgentSocket, type BridgeRunner, type BridgeSocket } from '../../src/calls/agent-bridge.ts';
import { TrackMixer } from '../../src/audio/mix.ts';
import { FRAME_BYTES } from '../../src/audio/silence-gate.ts';
import type { EngineContext, Effect, ModelAnswer } from '../../src/calls/state.ts';
import { EngineDriver } from '../support/engine-driver.ts';

class FakeSocket implements BridgeSocket {
  readonly sent: Record<string, unknown>[] = [];
  closedWith: number | null = null;
  private readonly listeners = new Map<string, ((arg?: unknown) => void)[]>();

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code = 1000): void {
    if (this.closedWith !== null) return;
    this.closedWith = code;
    this.emit('close');
  }

  on(event: string, listener: (arg: never) => void): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener as (arg?: unknown) => void]);
    return this;
  }

  emit(event: string, arg?: unknown): void {
    for (const l of this.listeners.get(event) ?? []) l(arg);
  }

  message(body: Record<string, unknown>): void {
    this.emit('message', Buffer.from(JSON.stringify(body)));
  }
}

const SIGNED = 'wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_x&token=t';
const VARIABLES = { company: 'WestJet', reason: 'A question about checked baggage.', bot_said: 'How may I assist you?', first_reply: 'I have a question about checked baggage.', has_account_number: 'no' };
const PHRASE = 'I have a question about checked baggage.';
const AUDIO = Buffer.alloc(800, 0x10).toString('base64');

class Bridge {
  readonly twilio = new FakeSocket();
  readonly agent = new FakeSocket();
  readonly opened: string[] = [];
  readonly calls: { kind: keyof BridgeRunner; args: unknown[] }[] = [];
  readonly bridges = new AgentBridges(() => 1_000);
  private timer: (() => void) | null = null;

  constructor(live = true) {
    const runner: BridgeRunner = {
      agentAudio: (...args) => this.calls.push({ kind: 'agentAudio', args }),
      agentInterrupted: (...args) => this.calls.push({ kind: 'agentInterrupted', args }),
      agentSaid: (...args) => this.calls.push({ kind: 'agentSaid', args }),
      agentBridgeFailed: (...args) => this.calls.push({ kind: 'agentBridgeFailed', args }),
    };
    this.bridges.prepare('call-1', { signedUrl: SIGNED, variables: VARIABLES, phrase: PHRASE });
    handleAgentSocket(
      {
        bridges: this.bridges,
        openAgent: (url) => (this.opened.push(url), this.agent),
        runner,
        hasCall: (id, sid) => live && id === 'call-1' && sid === 'CA1',
        log: { info: () => {}, warn: () => {}, error: () => {} } as never,
        setTimer: (run) => ((this.timer = run), { cancel: () => (this.timer = null) }),
      },
      this.twilio,
    );
  }

  start(): void {
    this.twilio.message({ event: 'start', start: { callSid: 'CA1', streamSid: 'MZ1', customParameters: { callId: 'call-1' } } });
  }

  ready(): void {
    this.start();
    this.agent.emit('open');
    this.agent.message({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: 'c', agent_output_audio_format: 'ulaw_8000', user_input_audio_format: 'ulaw_8000' } });
  }

  fireTimer(): void {
    this.timer?.();
  }

  of(kind: keyof BridgeRunner): unknown[][] {
    return this.calls.filter((c) => c.kind === kind).map((c) => c.args);
  }
}

describe('the agent bridge', () => {
  it("starts the agent's conversation with only the call's variables, and passes the company's audio to it", () => {
    const b = new Bridge();
    b.start();
    b.twilio.message({ event: 'media', media: { payload: 'early', track: 'inbound' } });
    expect(b.opened).toEqual([SIGNED]);
    b.agent.emit('open');
    // The bot has asked, so the agent opens with the engine's reply at once (WestJet call 6d800d55).
    expect(b.agent.sent[0]).toEqual({ type: 'conversation_initiation_client_data', dynamic_variables: VARIABLES, conversation_config_override: { agent: { first_message: PHRASE } } });
    b.agent.message({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: 'c' } });
    b.twilio.message({ event: 'media', media: { payload: 'later', track: 'inbound' } });
    // Audio held while the conversation started goes first, in order.
    expect(b.agent.sent.slice(1)).toEqual([{ user_audio_chunk: 'early' }, { user_audio_chunk: 'later' }]);
  });

  it("plays the agent's audio on the call and gives it to Listen in, and its words to the engine", () => {
    const b = new Bridge();
    b.ready();
    b.agent.message({ type: 'audio', audio_event: { audio_base_64: AUDIO, event_id: 1 } });
    expect(b.twilio.sent).toContainEqual({ event: 'media', streamSid: 'MZ1', media: { payload: AUDIO } });
    expect(b.of('agentAudio')).toEqual([['call-1', AUDIO]]);
    b.agent.message({ type: 'agent_response', agent_response_event: { agent_response: '  I have a question about checked baggage.  ' } });
    expect(b.of('agentSaid')).toEqual([['call-1', 'I have a question about checked baggage.']]);
    // A tone tag shapes the voice only; a reply that is only a tag says nothing.
    b.agent.message({ type: 'agent_response', agent_response_event: { agent_response: "[polite] I'm not sure." } });
    b.agent.message({ type: 'agent_response', agent_response_event: { agent_response: '[sighs]' } });
    expect(b.of('agentSaid').slice(1)).toEqual([['call-1', "I'm not sure."]]);
  });

  it('clears the playback when the company talks over the agent, and answers its pings', () => {
    const b = new Bridge();
    b.ready();
    b.agent.message({ type: 'interruption', interruption_event: { reason: 'user' } });
    expect(b.twilio.sent).toContainEqual({ event: 'clear', streamSid: 'MZ1' });
    expect(b.of('agentInterrupted')).toEqual([['call-1']]);
    b.agent.message({ type: 'ping', ping_event: { event_id: 7, ping_ms: 50 } });
    expect(b.agent.sent).toContainEqual({ type: 'pong', event_id: 7 });
  });

  it('plays a key the agent asks for as touch tones, and refuses anything else', () => {
    const b = new Bridge();
    b.ready();
    b.agent.message({ type: 'client_tool_call', client_tool_call: { tool_name: 'press_keys', tool_call_id: 't1', parameters: { keys: '1' }, event_id: 2, expects_response: true } });
    const tones = b.twilio.sent.filter((m) => m.event === 'media');
    expect(tones.length).toBe(Math.ceil(dtmfUlaw('1').length / 160));
    expect(b.agent.sent).toContainEqual({ type: 'client_tool_result', tool_call_id: 't1', result: 'Pressed 1.', is_error: false });
    // Never a number: a long run of digits (a card, an account, a phone number) is refused.
    for (const keys of ['4111111111111111', '123', '4111 1111']) {
      b.agent.message({ type: 'client_tool_call', client_tool_call: { tool_name: 'press_keys', tool_call_id: `t-${keys}`, parameters: { keys }, event_id: 3, expects_response: true } });
      expect(b.agent.sent).toContainEqual({ type: 'client_tool_result', tool_call_id: `t-${keys}`, result: 'Not available.', is_error: true });
    }
  });

  it("hands the reply back to the engine when ElevenLabs can't start, by closing or by timing out", () => {
    const closed = new Bridge();
    closed.start();
    closed.agent.close(1011);
    expect(closed.of('agentBridgeFailed')).toEqual([['call-1', PHRASE]]);
    expect(closed.twilio.closedWith).toBe(1000);
    const slow = new Bridge();
    slow.start();
    slow.fireTimer();
    expect(slow.of('agentBridgeFailed')).toEqual([['call-1', PHRASE]]);
    expect(AGENT_START_TIMEOUT_MS).toBeLessThanOrEqual(5000);
  });

  it("ends the agent's conversation when the engine takes the line back, and refuses a stream it didn't prepare", () => {
    const b = new Bridge();
    b.ready();
    b.twilio.close(1000);
    expect(b.agent.closedWith).not.toBeNull();
    expect(b.of('agentBridgeFailed')).toEqual([]);
    const stranger = new Bridge(false);
    stranger.start();
    expect(stranger.twilio.closedWith).toBe(1008);
    expect(stranger.opened).toEqual([]);
  });
});

describe("Listen in and the agent's audio", () => {
  it('keeps a burst of agent audio and plays it one frame per call frame, as On Hold speaking', () => {
    const mixer = new TrackMixer();
    const quietCompany = new Uint8Array(FRAME_BYTES).fill(0xff);
    mixer.pushAgent(new Uint8Array(FRAME_BYTES * 150).fill(0x10)); // 3 s arriving at once
    let assistant = 0;
    for (let i = 0; i < 150; i += 1) if (mixer.mix(quietCompany, true).speakers.assistant) assistant += 1;
    expect(assistant).toBe(150);
    mixer.pushAgent(new Uint8Array(FRAME_BYTES * 10).fill(0x10));
    mixer.clearAgent();
    expect(mixer.mix(quietCompany, true).speakers.assistant).toBe(false);
  });
});

// The engine side: WestJet's English key, then its voice assistant, goes to the agent.
const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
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

  said(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'emit' && e.event.type === 'speech_said' ? [e.event.text] : []));
  }
}

describe('WestJet: a key, then the voice assistant', () => {
  it('presses 1 for English itself, hands the voice assistant to the agent, and shows what the agent says', () => {
    const call = new Call();
    call.feed({ kind: 'start', nowMs: call.later(0), callId: call.id, anonId: 'anon-a', companyId: 'company-a', reason: 'A question about checked baggage.', tree: null });
    call.answer({ purpose: 'goal', goalLabel: 'baggage' });
    call.feed({ kind: 'created', nowMs: call.later(300), callId: call.id });
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    call.feed({ kind: 'streamStart', nowMs: call.later(100), callId: call.id });
    call.segment('Thanks for calling WestJet. To continue in English, press 1.', 3_000);
    call.answer(menu({ kind: 'key', keys: '1' }));
    expect(call.of('keyUpdate').map((e) => e.keys)).toEqual(['1']);
    call.segment('I am Ava, WestJet’s virtual assistant. How may I assist you?', 4_000);
    call.answer(menu({ kind: 'speech', phrase: 'I have a question about checked baggage.' }));
    const [connect] = call.of('connectAgent');
    expect(connect?.firstReply).toBe('I have a question about checked baggage.');
    call.feed({ kind: 'agentReady', nowMs: call.later(500), callId: call.id, connectId: connect?.connectId ?? -1, twiml: '<Response><Connect/></Response>' });
    expect(call.of('agentTwiml').length).toBe(1);
    call.feed({ kind: 'agentSaid', nowMs: call.later(2_000), callId: call.id, text: 'I have a question about checked baggage.' });
    expect(call.said()).toEqual(['I have a question about checked baggage.']);
  });

  it("says the reply itself when the bridge can't start the agent", () => {
    const call = new Call();
    call.feed({ kind: 'start', nowMs: call.later(0), callId: call.id, anonId: 'anon-a', companyId: 'company-a', reason: 'A question about checked baggage.', tree: null });
    call.answer({ purpose: 'goal', goalLabel: 'baggage' });
    call.feed({ kind: 'created', nowMs: call.later(300), callId: call.id });
    call.feed({ kind: 'callStatus', nowMs: call.later(2_000), callId: call.id, status: 'in-progress' });
    call.feed({ kind: 'streamStart', nowMs: call.later(100), callId: call.id });
    call.segment('I am Ava, WestJet’s virtual assistant. How may I assist you?', 4_000);
    call.answer(menu({ kind: 'speech', phrase: 'I have a question about checked baggage.' }));
    const [connect] = call.of('connectAgent');
    call.feed({ kind: 'agentReady', nowMs: call.later(500), callId: call.id, connectId: connect?.connectId ?? -1, twiml: '<Response><Connect/></Response>' });
    call.feed({ kind: 'agentBridgeFailed', nowMs: call.later(3_000), callId: call.id, phrase: 'I have a question about checked baggage.' });
    for (let t = 0; t < 1_500; t += 20) call.feed({ kind: 'frame', nowMs: call.later(20), callId: call.id, ulaw: QUIET, silent: true });
    expect(call.of('clipUpdate').length).toBe(1);
    expect(call.d.state.calls[call.id]?.agent.mode).toBe('off');
    expect(call.d.state.calls[call.id]?.agent.allowed).toBe(false);
  });
});
