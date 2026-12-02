// The voice-assistant agent's bridge (1 Dec 2026, from the owner's WestJet
// call 0aa…437b0dae9902: the agent spoke to WestJet's voice assistant, but
// the owner heard nothing of it in Listen in, the who's-talking light never
// lit and the transcript held none of its words). With ElevenLabs'
// register-call TwiML, Twilio streamed the call straight to ElevenLabs, so
// the agent's audio never passed this server. Now the call's own leg is
// connected to this server (<Connect><Stream> to AGENT_STREAM_PATH, signature
// checked like the Listen_Stream), and the server holds the agent's
// conversation itself, over ElevenLabs' agent WebSocket:
// - the company's audio (Twilio's inbound track) goes to the agent;
// - the agent's audio goes back to the call, and into Listen in as On Hold
//   speaking (TrackMixer.pushAgent), so the who's-talking light follows it;
// - each thing the agent says becomes On Hold's line on the page and in the
//   summary (`speech_said`, masked);
// - when the company talks over the agent, ElevenLabs sends an interruption
//   and Twilio's playback and the Listen in queue are cleared;
// - keys the agent asks for (its press_keys client tool) are played as
//   touch tones on the call;
// - the engine stays in charge: any call update of its own (the queue, a
//   person, a key, the hang-up) replaces the <Connect>, Twilio closes this
//   socket and the bridge closes the agent's.
// If ElevenLabs can't start the conversation, the engine says the first reply
// itself (agentBridgeFailed). What the agent is told is the same as before:
// the company, the masked reason, the bot's last words, the chosen reply and
// whether an Account_Number exists (never the number, safety.md).
// https://elevenlabs.io/docs/eleven-agents/libraries/web-sockets
// https://www.twilio.com/docs/voice/media-streams/websocket-messages
import { pcmToUlaw } from '../audio/mix.ts';
import type { Logger } from '../log.ts';
import { VOICE_AGENT_CONNECT_TIMEOUT_MS } from './voice-agent.ts';

export const AGENT_STREAM_PATH = '/twilio/agent-stream';
export const SIGNED_URL_ENDPOINT = 'https://api.elevenlabs.io/v1/convai/conversation/get-signed-url';
// ElevenLabs must start the conversation within this long, or the engine answers itself.
export const AGENT_START_TIMEOUT_MS = 5000;
// A prepared bridge waits this long for Twilio to open the stream.
export const PENDING_BRIDGE_MS = 60_000;
// The company's audio held while the agent's conversation starts: 1 s.
const MAX_HELD_CHUNKS = 50;
export const PRESS_KEYS_TOOL = 'press_keys';
// A menu choice only: at most two keys, after an optional pause. Never a
// number, a code or anything else the caller hasn't asked to key (safety.md).
const KEYS = /^[wW]?[0-9*#]{1,2}$/;

// The bits of a WebSocket the bridge uses: Twilio's side (from `ws`) and
// ElevenLabs' side (a `ws` client), so tests can pass fakes.
export interface BridgeSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: 'message', listener: (data: Buffer | string) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  on(event: 'error', listener: (error: unknown) => void): unknown;
  on(event: 'open', listener: () => void): unknown;
}

export interface PendingBridge {
  readonly signedUrl: string;
  readonly variables: Readonly<Record<string, string>>;
  readonly phrase: string; // the first reply, for the engine to say if the agent can't start
}

// The first message to ElevenLabs. The engine hands over only after the bot
// has asked (WestJet call 6d800d55, where the agent joined silent and spoke
// only after the bot's re-prompt, 65 s later), so the agent opens with the
// engine's reply at once; it still stops if the bot speaks over it. A line
// known to open on a voice assistant hands over before the bot has asked
// (an empty phrase): then the agent waits for its turn.
export function initiationMessage(bridge: PendingBridge): Record<string, unknown> {
  return {
    type: 'conversation_initiation_client_data',
    dynamic_variables: bridge.variables,
    ...(bridge.phrase.trim() === '' ? {} : { conversation_config_override: { agent: { first_message: bridge.phrase } } }),
  };
}

// Bridges prepared by the runner's hand-off, waiting for Twilio's stream.
export class AgentBridges {
  private readonly pending = new Map<string, PendingBridge & { readonly at: number }>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  prepare(callId: string, bridge: PendingBridge): void {
    const now = this.now();
    for (const [id, p] of this.pending) if (p.at < now - PENDING_BRIDGE_MS) this.pending.delete(id);
    this.pending.set(callId, { ...bridge, at: now });
  }

  take(callId: string): PendingBridge | null {
    const p = this.pending.get(callId);
    this.pending.delete(callId);
    return p === undefined || p.at < this.now() - PENDING_BRIDGE_MS ? null : p;
  }
}

// A signed WebSocket URL for one conversation with the agent, or null.
export async function voiceAgentSignedUrl(opts: {
  readonly apiKey: string;
  readonly agentId: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<string | null> {
  const doFetch = opts.fetch ?? fetch;
  try {
    const res = await doFetch(`${SIGNED_URL_ENDPOINT}?agent_id=${encodeURIComponent(opts.agentId)}`, {
      method: 'GET',
      headers: { 'xi-api-key': opts.apiKey },
      signal: AbortSignal.timeout(opts.timeoutMs ?? VOICE_AGENT_CONNECT_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { signed_url?: unknown };
    return typeof body.signed_url === 'string' && body.signed_url.startsWith('wss://') ? body.signed_url : null;
  } catch {
    return null;
  }
}

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// The TwiML that connects the call's own leg to this server's bridge. The
// hand-back <Redirect> after it is added by agentTwiml (twiml.ts).
export function bridgeTwiml(publicBaseUrl: string, callId: string): string {
  const url = `${publicBaseUrl.replace(/^https:/, 'wss:')}${AGENT_STREAM_PATH}`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${attr(url)}"><Parameter name="callId" value="${attr(callId)}"/></Stream></Connect></Response>`;
}

// Touch tones for keys (0-9, *, #; w = 0.5 s pause, W = 1 s), as 8 kHz μ-law:
// each key 160 ms of its two tones, then 100 ms of silence.
const DTMF: Readonly<Record<string, readonly [number, number]>> = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
};

export function dtmfUlaw(keys: string): Uint8Array {
  const out: number[] = [];
  const silence = (ms: number) => {
    for (let i = 0; i < ms * 8; i += 1) out.push(pcmToUlaw(0));
  };
  for (const key of keys) {
    if (key === 'w') silence(500);
    else if (key === 'W') silence(1000);
    else {
      const pair = DTMF[key];
      if (pair === undefined) continue;
      for (let i = 0; i < 160 * 8; i += 1) {
        const t = i / 8000;
        out.push(pcmToUlaw(7000 * (Math.sin(2 * Math.PI * pair[0] * t) + Math.sin(2 * Math.PI * pair[1] * t))));
      }
      silence(100);
    }
  }
  return Uint8Array.from(out);
}

// What the bridge tells the engine.
// The voice model's tone tags ("[polite] I'm not sure.") shape how the reply
// sounds but are never said, so they never reach the transcript (owner, 2 Dec 2026).
const VOICE_TAG = /\[[a-z][a-z' -]{0,30}\]/gi;
export function withoutVoiceTags(text: string): string {
  return text.replace(VOICE_TAG, ' ').replace(/\s+/g, ' ').trim();
}

export interface BridgeRunner {
  agentAudio(callId: string, payloadBase64: string): void;
  agentInterrupted(callId: string): void;
  agentSaid(callId: string, text: string): void;
  agentBridgeFailed(callId: string, phrase: string): void;
}

export interface AgentBridgeDeps {
  readonly bridges: AgentBridges;
  readonly openAgent: (signedUrl: string) => BridgeSocket;
  readonly runner: BridgeRunner;
  readonly hasCall: (callId: string, callSid: string) => boolean;
  readonly log: Logger;
  readonly setTimer?: (run: () => void, ms: number) => { cancel(): void };
}

interface TwilioMessage {
  readonly event?: string;
  readonly start?: { readonly callSid?: string; readonly streamSid?: string; readonly customParameters?: Readonly<Record<string, string>> };
  readonly streamSid?: string;
  readonly media?: { readonly payload?: string; readonly track?: string };
}

interface AgentMessage {
  readonly type?: string;
  readonly audio_event?: { readonly audio_base_64?: string };
  readonly agent_response_event?: { readonly agent_response?: string };
  readonly ping_event?: { readonly event_id?: number };
  readonly client_tool_call?: { readonly tool_name?: string; readonly tool_call_id?: string; readonly parameters?: Readonly<Record<string, unknown>> };
}

const CALL_ID = /^[a-z0-9-]{1,64}$/;

function parse<T>(data: Buffer | string): T | null {
  try {
    return JSON.parse(typeof data === 'string' ? data : data.toString('utf8')) as T;
  } catch {
    return null;
  }
}

// One <Connect><Stream> from Twilio, bridged to one conversation with the agent.
export function handleAgentSocket(deps: AgentBridgeDeps, twilio: BridgeSocket): void {
  const setTimer =
    deps.setTimer ??
    ((run: () => void, ms: number) => {
      const t = setTimeout(run, ms);
      t.unref();
      return { cancel: () => clearTimeout(t) };
    });
  let callId: string | null = null;
  let streamSid = '';
  let agent: BridgeSocket | null = null;
  let started = false; // ElevenLabs sent its conversation metadata
  let closed = false;
  let pending: PendingBridge | null = null;
  const held: string[] = [];
  let startTimer: { cancel(): void } | null = null;

  const toTwilio = (message: Record<string, unknown>): void => {
    if (!closed) twilio.send(JSON.stringify(message));
  };
  const toAgent = (message: Record<string, unknown>): void => {
    if (agent !== null && !closed) agent.send(JSON.stringify(message));
  };
  const finish = (failed: boolean): void => {
    if (closed) return;
    const id = callId;
    startTimer?.cancel();
    if (failed && id !== null && pending !== null) {
      deps.log.warn('voice agent bridge could not start; On Hold answers itself', { callId: id });
      deps.runner.agentBridgeFailed(id, pending.phrase);
    }
    closed = true;
    try {
      agent?.close();
    } catch {
      // already closing
    }
    try {
      // Ends the <Connect>: the call goes on to its hand-back <Redirect>.
      twilio.close(1000, 'agent bridge closed');
    } catch {
      // already closed
    }
    if (id !== null) deps.log.info('voice agent bridge closed', { callId: id });
  };

  const playToCall = (payload: string): void => {
    if (callId === null) return;
    toTwilio({ event: 'media', streamSid, media: { payload } });
    deps.runner.agentAudio(callId, payload);
  };

  const onAgentMessage = (data: Buffer | string): void => {
    const m = parse<AgentMessage>(data);
    if (m === null || callId === null || closed) return;
    switch (m.type) {
      case 'conversation_initiation_metadata':
        started = true;
        startTimer?.cancel();
        for (const chunk of held.splice(0)) toAgent({ user_audio_chunk: chunk });
        return;
      case 'audio': {
        const payload = m.audio_event?.audio_base_64;
        if (typeof payload === 'string' && payload.length > 0) playToCall(payload);
        return;
      }
      case 'agent_response': {
        const raw = m.agent_response_event?.agent_response;
        const text = typeof raw === 'string' ? withoutVoiceTags(raw) : '';
        if (text !== '') deps.runner.agentSaid(callId, text);
        return;
      }
      case 'interruption':
        // The company spoke over the agent: what was queued to play is dropped.
        toTwilio({ event: 'clear', streamSid });
        deps.runner.agentInterrupted(callId);
        return;
      case 'ping':
        if (typeof m.ping_event?.event_id === 'number') toAgent({ type: 'pong', event_id: m.ping_event.event_id });
        return;
      case 'client_tool_call': {
        const call = m.client_tool_call;
        if (call?.tool_call_id === undefined) return;
        const keys = call.parameters?.keys;
        if (call.tool_name === PRESS_KEYS_TOOL && typeof keys === 'string' && KEYS.test(keys)) {
          const tones = Buffer.from(dtmfUlaw(keys));
          for (let at = 0; at < tones.length; at += 160) playToCall(tones.subarray(at, at + 160).toString('base64'));
          deps.log.info('voice agent pressed keys', { callId, keys: keys.length });
          toAgent({ type: 'client_tool_result', tool_call_id: call.tool_call_id, result: `Pressed ${keys}.`, is_error: false });
        } else {
          toAgent({ type: 'client_tool_result', tool_call_id: call.tool_call_id, result: 'Not available.', is_error: true });
        }
        return;
      }
      default:
        return;
    }
  };

  twilio.on('message', (data) => {
    const m = parse<TwilioMessage>(data);
    if (m === null || closed) return;
    if (m.event === 'start') {
      const id = m.start?.customParameters?.callId ?? '';
      if (callId !== null || !CALL_ID.test(id) || !deps.hasCall(id, m.start?.callSid ?? '')) {
        deps.log.warn('closed an agent stream that is not a live call of this server');
        closed = true;
        twilio.close(1008, 'not a live call');
        return;
      }
      callId = id;
      streamSid = m.start?.streamSid ?? m.streamSid ?? '';
      pending = deps.bridges.take(id);
      if (pending === null) {
        deps.log.warn('closed an agent stream with no bridge prepared', { callId: id });
        closed = true;
        twilio.close(1008, 'no bridge');
        return;
      }
      const bridge = pending;
      deps.log.info('voice agent bridge open', { callId: id });
      startTimer = setTimer(() => {
        if (!started) finish(true);
      }, AGENT_START_TIMEOUT_MS);
      try {
        agent = deps.openAgent(bridge.signedUrl);
      } catch {
        finish(true);
        return;
      }
      agent.on('open', () => toAgent(initiationMessage(bridge)));
      agent.on('message', onAgentMessage);
      agent.on('error', () => finish(!started));
      agent.on('close', () => finish(!started));
    } else if (m.event === 'media' && callId !== null) {
      const payload = m.media?.payload;
      if (payload === undefined || (m.media?.track !== undefined && m.media.track !== 'inbound')) return;
      if (started) toAgent({ user_audio_chunk: payload });
      else if (held.length < MAX_HELD_CHUNKS) held.push(payload);
    } else if (m.event === 'stop') {
      finish(false);
    }
  });
  twilio.on('close', () => finish(false));
  twilio.on('error', () => finish(false));
}
