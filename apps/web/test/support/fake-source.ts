// A real Event_Source the test drives by hand: it is an implementation of the
// interface, not a mock of the code under test. Events are stamped with the
// call identifier, the next sequence number and the (fake) clock.
import type { CallEvent, CallEventBody, ListedCompany, ListenAudio, StartByNumberRequest, StartRequest } from '@on-hold/protocol';
import type { ConnectionState, EventSource, RingState, SourceStartResult } from '../../src/calls/event-source.ts';

export class FakeEventSource implements EventSource {
  callId = 'fake-call-1';
  joinsInBrowser = false; // true plays the part of a live call
  result: SourceStartResult | null = null; // null: accept with callId
  // Set by offerLive(): the live server's company list and typed-number start.
  companies?: () => Promise<readonly ListedCompany[]>;
  startByNumber?: (request: StartByNumberRequest) => Promise<SourceStartResult>;
  readonly numberRequests: StartByNumberRequest[] = [];
  // Set by offerListen(): Listen in, as the live server offers it.
  listen?: (on: boolean) => void;
  onListenAudio?: (listener: (audio: ListenAudio) => void) => () => void;
  readonly listenRequests: boolean[] = [];
  readonly #audio = new Set<(audio: ListenAudio) => void>();

  offerListen(): void {
    this.listen = (on) => {
      this.listenRequests.push(on);
    };
    this.onListenAudio = (listener) => {
      this.#audio.add(listener);
      return () => this.#audio.delete(listener);
    };
  }

  // Set by offerTakeOver(): Take over, Hand back and the keypad, as a live call offers them.
  takeOver?: () => boolean;
  handBack?: () => void;
  sendDigits?: (digits: string) => void;
  takeOvers = 0;
  handBacks = 0;
  readonly digits: string[] = [];

  offerTakeOver(): void {
    this.takeOver = () => {
      this.takeOvers += 1;
      return true;
    };
    this.handBack = () => {
      this.handBacks += 1;
    };
    this.sendDigits = (digits) => {
      this.digits.push(digits);
    };
  }

  // Delivers 100 ms of the call's audio to whoever listens.
  emitAudio(audio: ListenAudio): void {
    for (const listener of [...this.#audio]) listener(audio);
  }
  failStart = false;
  readonly requests: StartRequest[] = [];
  joins = 0;
  ends = 0;
  #seq = 0;
  readonly #events = new Set<(event: CallEvent) => void>();
  readonly #connection = new Set<(state: ConnectionState) => void>();
  readonly #ring = new Set<(state: RingState) => void>();

  onRingState(listener: (state: RingState) => void): () => void {
    this.#ring.add(listener);
    return () => this.#ring.delete(listener);
  }

  setRing(state: RingState): void {
    for (const listener of [...this.#ring]) listener(state);
  }

  // Plays the part of a live server: its company list, and starts by a typed number.
  offerLive(listed: readonly ListedCompany[]): void {
    this.joinsInBrowser = true;
    this.companies = () => Promise.resolve(listed);
    this.startByNumber = (request) => {
      this.numberRequests.push(request);
      this.#seq = 0;
      return Promise.resolve(this.result ?? { ok: true, callId: this.callId });
    };
  }

  start(request: StartRequest): Promise<SourceStartResult> {
    this.requests.push(request);
    this.#seq = 0;
    if (this.failStart) return Promise.reject(new Error('start failed'));
    return Promise.resolve(this.result ?? { ok: true, callId: this.callId });
  }

  onEvent(listener: (event: CallEvent) => void): () => void {
    this.#events.add(listener);
    return () => this.#events.delete(listener);
  }

  onConnection(listener: (state: ConnectionState) => void): () => void {
    this.#connection.add(listener);
    listener('connected');
    return () => this.#connection.delete(listener);
  }

  join(): void {
    this.joins += 1;
  }

  end(): void {
    this.ends += 1;
  }

  // Stamps and delivers one Call_Event; returns it so a test can repeat it.
  emit(body: CallEventBody, at: number = Date.now()): CallEvent {
    const event = { ...body, callId: this.callId, at, seq: this.#seq } as CallEvent;
    this.#seq += 1;
    this.deliver(event);
    return event;
  }

  // Delivers a Call_Event exactly as given.
  deliver(event: CallEvent): void {
    for (const listener of [...this.#events]) listener(event);
  }

  setConnection(state: ConnectionState): void {
    for (const listener of [...this.#connection]) listener(state);
  }
}
