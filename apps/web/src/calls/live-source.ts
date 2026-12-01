// LiveSource (call-engine Req 4.6 to 4.9, 8.6 to 8.8): the Event_Source for
// real calls. It starts a call with the server's start request, receives the
// call's Call_Events over the App_Socket, and joins the Browser_Leg when the
// user taps Join. The screens see only the EventSource interface, as with the
// replay.
//
// - The App_Socket carries this browser's calls only: the server sends a
//   call's events to the Anonymous_Id (a cookie) that started it.
// - After a lost connection it reconnects and asks for the current call's
//   events after the last sequence number it delivered (Req 4.8).
// - Each event is checked with the Event_Parser before it is delivered, and
//   one already delivered is dropped.
// - Joining: the browser registers for the Browser_Leg when the call starts,
//   so it can ring while the page is open. Join accepts it, at once if it is
//   ringing, or the moment it starts ringing.
import {
  DIAL_RULES,
  LIVE_START_CAPS,
  parseCallEvent,
  START_CAPS,
  type CallEvent,
  type ListedCompany,
  type ListenAudio,
  type StartByNumberRequest,
  type StartRefusal,
  type StartRequest,
} from '@on-hold/protocol';
import type { ConnectionState, EventSource, RingState, SourceStartResult, StartProblem } from './event-source.ts';

// The optional Account_Number goes to the server only when one was typed: the
// server uses it on this call only and never stores it (safety.md).
function accountField(accountNumber: string | undefined): { accountNumber?: string } {
  const typed = accountNumber?.trim() ?? '';
  return typed === '' ? {} : { accountNumber: typed };
}

// The part of a WebSocket the source uses, so tests can pass a fake.
export interface SocketLike {
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((message: { data: unknown }) => void) | null;
  send(data: string): void;
  close(): void;
  readonly readyState: number;
}

// The Browser_Leg (voice-join.ts wraps Twilio's Voice JavaScript SDK).
export interface VoiceJoin {
  // Gets this browser's Access_Token. On a first visit its request is the one
  // that gives the browser its Anonymous_Id, so a call starts after it.
  identify(): Promise<void>;
  // Registers with that token (or a new one), so the Browser_Leg can ring here.
  prepare(): Promise<void>;
  // Calls `ringing` once the Browser_Leg rings.
  onRinging(ringing: () => void): void;
  // Answers the ringing Browser_Leg; false when nothing is ringing.
  accept(): boolean;
  // Hangs up this browser's leg, if it joined.
  leave(): void;
  // Plays key tones down this browser's leg, once it has the line (take over):
  // straight to the company, never through the server.
  sendDigits(digits: string): void;
}

export interface LiveTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface LiveSourceOptions {
  readonly baseUrl: string; // '' for the page's own origin
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly openSocket: (url: string) => SocketLike;
  readonly voice: VoiceJoin;
  readonly timers: LiveTimers;
}

const OPEN = 1;
const RETRY_MS = [500, 1_000, 2_000, 4_000, 8_000];

// A refusal the server named that only real calls have, or a reason a typed
// number or a real helpline can't be called.
function problemOf(body: unknown): StartProblem | null {
  const value = body as { refusal?: { cap?: unknown; resetsAt?: unknown }; dialRule?: unknown; error?: unknown } | null;
  const cap = LIVE_START_CAPS.find((c) => c === value?.refusal?.cap);
  if (cap !== undefined) {
    const at = value?.refusal?.resetsAt;
    return { kind: 'cap', cap, resetsAt: typeof at === 'number' && Number.isFinite(at) ? at : null };
  }
  const rule = DIAL_RULES.find((r) => r === value?.dialRule);
  if (rule !== undefined) return { kind: 'dial_rule', rule };
  switch (value?.error) {
    case 'sign_in_required':
      return { kind: 'sign_in_required' };
    case 'demo_only':
      return { kind: 'demo_only' };
    case 'not_on_allow_list':
      return { kind: 'not_listed' };
    default:
      return null;
  }
}

function isListedCompany(value: unknown): value is ListedCompany {
  const c = value as Partial<ListedCompany> | null;
  return (
    typeof c?.id === 'string' &&
    /^[a-z0-9-]{1,200}$/.test(c.id) &&
    typeof c.name === 'string' &&
    c.name.length > 0 &&
    c.name.length <= 120 &&
    typeof c.fictional === 'boolean' &&
    typeof c.signInRequired === 'boolean'
  );
}

// One message of Listen in: 100 ms of the call's audio, for this call only.
function listenAudioOf(value: unknown, callId: string | null): ListenAudio | null {
  const m = value as Partial<ListenAudio> | null;
  if (m?.type !== 'listen_audio' || m.callId !== callId || callId === null) return null;
  if (m.format !== 'mulaw_8000' || typeof m.payload !== 'string' || typeof m.seq !== 'number') return null;
  // Who was talking in it, both sides (1 Dec 2026): kept only when well formed.
  const s = m.speakers;
  const speakers = s !== undefined && typeof s.assistant === 'boolean' && typeof s.company === 'boolean' ? { assistant: s.assistant, company: s.company } : undefined;
  return { type: 'listen_audio', callId, seq: m.seq, format: 'mulaw_8000', payload: m.payload, ...(speakers === undefined ? {} : { speakers }) };
}

function refusalOf(body: unknown): StartRefusal | null {
  const refusal = (body as { refusal?: { cap?: unknown; resetsAt?: unknown } } | null)?.refusal;
  const cap = START_CAPS.find((c) => c === refusal?.cap);
  if (cap === undefined) return null;
  const resetsAt = typeof refusal?.resetsAt === 'number' && Number.isFinite(refusal.resetsAt) ? refusal.resetsAt : null;
  return { cap, resetsAt };
}

export function socketUrl(baseUrl: string, pageOrigin: string): string {
  const origin = baseUrl === '' ? pageOrigin : baseUrl;
  return `${origin.replace(/^http/, 'ws')}/api/socket`;
}

export class LiveSource implements EventSource {
  readonly joinsInBrowser = true;
  readonly #options: LiveSourceOptions;
  readonly #socketUrl: string;
  readonly #eventListeners = new Set<(event: CallEvent) => void>();
  readonly #connectionListeners = new Set<(state: ConnectionState) => void>();
  readonly #ringListeners = new Set<(state: RingState) => void>();
  readonly #audioListeners = new Set<(audio: ListenAudio) => void>();
  #ring: RingState | null = null;
  #socket: SocketLike | null = null;
  #connection: ConnectionState = 'lost';
  #retries = 0;
  #retryTimer: unknown = null;
  #callId: string | null = null;
  #lastSeq = -1;
  #ended = false;
  #wantJoin = false;

  constructor(options: LiveSourceOptions, pageOrigin: string) {
    this.#options = options;
    this.#socketUrl = socketUrl(options.baseUrl, pageOrigin);
    options.voice.onRinging(() => {
      if (this.#wantJoin) this.#accept();
    });
  }

  start(request: StartRequest): Promise<SourceStartResult> {
    return this.#start({ companyId: request.companyId, reason: request.reason, ...accountField(request.accountNumber) });
  }

  // A typed number goes to the server as typed; the server checks it and
  // dials its own list's number for that company, never this text.
  startByNumber(request: StartByNumberRequest): Promise<SourceStartResult> {
    return this.#start({ number: request.number, reason: request.reason, ...accountField(request.accountNumber) });
  }

  // The companies the server may call: names and ids, never a number.
  async companies(): Promise<readonly ListedCompany[]> {
    const res = await this.#options.fetch(`${this.#options.baseUrl}/api/companies`, { method: 'GET', credentials: 'include' });
    if (!res.ok) throw new Error(`The company list could not be read (HTTP ${res.status}).`);
    const body: unknown = await res.json();
    const list = (body as { companies?: unknown } | null)?.companies;
    if (!Array.isArray(list)) throw new Error('The company list was not a list.');
    return list.filter(isListedCompany);
  }

  // Listen in, on or off, for the call under way. Receive-only: the page
  // sends this one request and nothing else; the microphone is never opened.
  listen(on: boolean): void {
    if (this.#callId === null || this.#ended) return;
    this.#send({ type: 'listen', callId: this.#callId, on });
  }

  onListenAudio(listener: (audio: ListenAudio) => void): () => void {
    this.#audioListeners.add(listener);
    return () => {
      this.#audioListeners.delete(listener);
    };
  }

  async #start(payload: Record<string, string>): Promise<SourceStartResult> {
    if (this.#callId !== null && !this.#ended) throw new Error('A call is already live; end it before starting another.');
    // One Anonymous_Id for the call, the Browser_Leg and the App_Socket. A
    // first visit has none yet, and the server gives each request that comes
    // without one a new id: sent together, the call would belong to one id and
    // ring another. So the token request goes first and the rest carry its id.
    // If it fails, the start request gives the id, and the rest follow it.
    const identified = await this.#options.voice.identify().then(
      () => true,
      () => false,
    );
    if (identified) this.#follow();
    const res = await this.#options.fetch(`${this.#options.baseUrl}/api/calls`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!identified) this.#follow();
    const body: unknown = await res.json().catch(() => null);
    if (res.status === 201) {
      const callId = (body as { callId?: unknown } | null)?.callId;
      if (typeof callId !== 'string') throw new Error('The server gave no call id.');
      this.#callId = callId;
      this.#lastSeq = -1;
      this.#ended = false;
      this.#wantJoin = false;
      this.#resume();
      return { ok: true, callId };
    }
    const refusal = refusalOf(body);
    if (refusal !== null) return { ok: false, refusal };
    const problem = problemOf(body);
    if (problem !== null) return { ok: false, problem };
    throw new Error(`The call could not be started (HTTP ${res.status}).`);
  }

  onEvent(listener: (event: CallEvent) => void): () => void {
    this.#eventListeners.add(listener);
    return () => {
      this.#eventListeners.delete(listener);
    };
  }

  onConnection(listener: (state: ConnectionState) => void): () => void {
    this.#connectionListeners.add(listener);
    listener(this.#socket === null ? 'connected' : this.#connection);
    return () => {
      this.#connectionListeners.delete(listener);
    };
  }

  onRingState(listener: (state: RingState) => void): () => void {
    this.#ringListeners.add(listener);
    if (this.#ring !== null) listener(this.#ring);
    return () => {
      this.#ringListeners.delete(listener);
    };
  }

  join(): void {
    if (this.#callId === null || this.#ended) return;
    this.#wantJoin = true;
    // Registering failed earlier: try again now, and answer once it rings.
    if (this.#ring === 'failed') this.#prepare();
    this.#accept();
  }

  // Take over (1 Dec 2026): asks the server to put this page on the line now,
  // before a person answers, and answers the ring that follows. False when the
  // request couldn't be sent (the App_Socket is down), so nothing changed.
  takeOver(): boolean {
    if (this.#callId === null || this.#ended || this.#socket?.readyState !== OPEN) return false;
    this.#wantJoin = true;
    if (this.#ring === 'failed') this.#prepare();
    this.#send({ type: 'take_over', callId: this.#callId });
    return true;
  }

  // Hand back: the server drops this page's leg and the call listens again.
  // The page never hangs up first: a leg that ends without a hand-back ends the call.
  handBack(): void {
    if (this.#callId === null || this.#ended) return;
    this.#wantJoin = false;
    this.#send({ type: 'hand_back', callId: this.#callId });
  }

  // The user's own key presses, after taking over: their tones go down the
  // line from this page, and nothing about them reaches the server.
  sendDigits(digits: string): void {
    if (/^[0-9*#]$/.test(digits)) this.#options.voice.sendDigits(digits);
  }

  // The App_Socket, and the registration for the Browser_Leg: registering
  // takes a moment, and the person answers a minute or more later.
  #follow(): void {
    this.#connect();
    this.#prepare();
  }

  #prepare(): void {
    this.#setRing('preparing');
    this.#options.voice
      .prepare()
      .then(() => this.#setRing('ready'))
      .catch(() => this.#setRing('failed'));
  }

  #setRing(state: RingState): void {
    if (state === this.#ring) return;
    this.#ring = state;
    for (const listener of [...this.#ringListeners]) listener(state);
  }

  end(): void {
    if (this.#callId === null || this.#ended) return;
    this.#options.voice.leave();
    this.#send({ type: 'end', callId: this.#callId });
  }

  #accept(): void {
    if (this.#options.voice.accept()) this.#wantJoin = false;
  }

  #send(message: Record<string, unknown>): void {
    if (this.#socket?.readyState === OPEN) this.#socket.send(JSON.stringify(message));
  }

  #resume(): void {
    if (this.#callId !== null) this.#send({ type: 'resume', callId: this.#callId, afterSeq: this.#lastSeq });
  }

  #setConnection(state: ConnectionState): void {
    if (state === this.#connection) return;
    this.#connection = state;
    for (const listener of [...this.#connectionListeners]) listener(state);
  }

  #connect(): void {
    if (this.#socket !== null) return;
    const socket = this.#options.openSocket(this.#socketUrl);
    this.#socket = socket;
    socket.onopen = () => {
      this.#retries = 0;
      this.#setConnection('connected');
      this.#resume();
    };
    socket.onmessage = (message) => {
      this.#receive(message.data);
    };
    socket.onclose = () => {
      if (this.#socket !== socket) return;
      this.#socket = null;
      this.#setConnection('lost');
      const delay = RETRY_MS[Math.min(this.#retries, RETRY_MS.length - 1)] ?? 8_000;
      this.#retries += 1;
      this.#retryTimer = this.#options.timers.setTimeout(() => {
        this.#retryTimer = null;
        this.#connect();
      }, delay);
    };
  }

  #receive(data: unknown): void {
    if (typeof data !== 'string') return;
    let value: unknown;
    try {
      value = JSON.parse(data);
    } catch {
      return;
    }
    const audio = listenAudioOf(value, this.#callId);
    if (audio !== null) {
      for (const listener of [...this.#audioListeners]) listener(audio);
      return;
    }
    const parsed = parseCallEvent(value);
    if (!parsed.ok) return;
    const event = parsed.value;
    if (event.callId !== this.#callId || event.seq <= this.#lastSeq) return;
    if (event.seq > this.#lastSeq + 1) {
      // One or more were missed: ask again from the last one delivered, in order.
      this.#resume();
      return;
    }
    this.#lastSeq = event.seq;
    if (event.type === 'call_ended') this.#ended = true;
    if (event.type === 'call_ended' || event.type === 'user_joined' || event.type === 'user_took_over' || event.type === 'handed_back') this.#wantJoin = false;
    for (const listener of [...this.#eventListeners]) listener(event);
  }

  // For tests and page unload.
  close(): void {
    if (this.#retryTimer !== null) this.#options.timers.clearTimeout(this.#retryTimer);
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }
}

// The browser's own WebSocket behind SocketLike.
export function browserSocket(url: string): SocketLike {
  const ws = new WebSocket(url);
  const like: SocketLike = {
    onopen: null,
    onclose: null,
    onmessage: null,
    send: (data) => {
      ws.send(data);
    },
    close: () => {
      ws.close();
    },
    get readyState() {
      return ws.readyState;
    },
  };
  ws.onopen = () => like.onopen?.();
  ws.onclose = () => like.onclose?.();
  ws.onmessage = (event: MessageEvent) => like.onmessage?.({ data: event.data });
  return like;
}
