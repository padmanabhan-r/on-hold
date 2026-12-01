// ReplaySource (Req 2.3, 2.7, 2.8, 6.3): plays a Recording in the browser, with
// no server and no phone call. The clock and the timers are injected, so tests
// run it under fake timers.
import {
  JOIN_WINDOW_SECONDS,
  type CallEvent,
  type CallEventBody,
  type Recording,
  type RecordingEntry,
  type StartRequest,
  type StartResult,
} from '@on-hold/protocol';
import type { ConnectionState, EventSource } from './event-source.ts';

// Method syntax, so the browser's and Node's timer functions both fit.
export interface ReplayTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface ReplaySourceOptions {
  readonly first: Recording;
  readonly returnCall: Recording;
  // Whole milliseconds since the epoch, read when each Call_Event is delivered.
  readonly clock: () => number;
  readonly timers: ReplayTimers;
}

type Ending = 'joined' | 'missed';

// One call being played.
interface Playback {
  readonly callId: string;
  readonly recording: Recording;
  readonly pending: Set<unknown>; // timer handles not yet fired
  nextSeq: number;
  mainDone: boolean; // the last main entry has been delivered
  personDelivered: boolean;
  ending: Ending | null; // chosen ending; it starts once mainDone is true
  endingStarted: boolean;
  ended: boolean; // a call ended Call_Event has been delivered
  finished: boolean; // nothing more will be delivered
}

export class ReplaySource implements EventSource {
  readonly joinsInBrowser = false;
  readonly #options: ReplaySourceOptions;
  readonly #eventListeners = new Set<(event: CallEvent) => void>();
  readonly #connectionListeners = new Set<(state: ConnectionState) => void>();
  #playback: Playback | null = null;
  #useReturn = false;
  #callCount = 0;

  constructor(options: ReplaySourceOptions) {
    this.#options = options;
  }

  // Picks the Return_Recording for the next start only (Req 8.9, 8.10). Called
  // by plan-call.ts just before start; not part of EventSource.
  useReturnRoute(yes: boolean): void {
    this.#useReturn = yes;
  }

  start(request: StartRequest): Promise<StartResult> {
    const recording = this.#useReturn ? this.#options.returnCall : this.#options.first;
    this.#useReturn = false;
    const previous = this.#playback;
    if (previous !== null && !previous.ended) {
      return Promise.reject(new Error('A call is already live; end it before starting another.'));
    }
    if (request.companyId !== recording.companyId) {
      return Promise.reject(new Error('The replay only plays calls to the Demo_Company.'));
    }
    // A summary still due from an ended call is dropped.
    if (previous !== null) this.#cancel(previous);

    this.#callCount += 1;
    const playback: Playback = {
      callId: `replay-${Math.floor(this.#options.clock()).toString(36)}-${this.#callCount}`,
      recording,
      pending: new Set(),
      nextSeq: 0,
      mainDone: false,
      personDelivered: false,
      ending: null,
      endingStarted: false,
      ended: false,
      finished: false,
    };
    this.#playback = playback;
    // Offsets count from the start request. A zero delay still fires after the
    // promise below resolves, so the caller has the callId before call_started.
    this.#schedule(playback, recording.main, (entry, index) => {
      this.#deliverMain(playback, entry, index);
    });
    return Promise.resolve({ ok: true, callId: playback.callId });
  }

  onEvent(listener: (event: CallEvent) => void): () => void {
    this.#eventListeners.add(listener);
    return () => {
      this.#eventListeners.delete(listener);
    };
  }

  // The replay has no connection to lose, so it always reports `connected`.
  onConnection(listener: (state: ConnectionState) => void): () => void {
    this.#connectionListeners.add(listener);
    listener('connected');
    return () => {
      this.#connectionListeners.delete(listener);
    };
  }

  // Counts only once a person has been detected and before an ending is
  // chosen; any other join is ignored (Req 2.7, 6.2).
  join(): void {
    const playback = this.#playback;
    if (playback === null || !playback.personDelivered || playback.ending !== null) return;
    this.#chooseEnding(playback, 'joined');
  }

  // Stops the Recording and delivers one call ended with status `ended` at
  // once (Req 2.8). Does nothing once a call ended has been delivered.
  end(): void {
    const playback = this.#playback;
    if (playback === null || playback.ended) return;
    this.#cancel(playback);
    this.#emit(playback, { type: 'call_ended', status: 'ended' });
  }

  #deliverMain(playback: Playback, entry: RecordingEntry, index: number): void {
    this.#emit(playback, entry.event);
    if (entry.event.type === 'person_detected' && !playback.personDelivered) {
      playback.personDelivered = true;
      // The recording rings the page at once, so its window opens with the
      // person, on the same Call_Event the live server sends when it rings.
      this.#emit(playback, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS });
      // The missed ending if the user hasn't joined within the Join_Window (Req 6.3).
      this.#after(playback, JOIN_WINDOW_SECONDS * 1000, () => {
        if (playback.ending === null) this.#chooseEnding(playback, 'missed');
      });
    }
    if (index === playback.recording.main.length - 1) {
      playback.mainDone = true;
      // An ending waits for the last main entry, so the honesty notice always
      // comes before it (Req 3.6).
      if (playback.ending !== null) this.#startEnding(playback);
    }
  }

  #chooseEnding(playback: Playback, ending: Ending): void {
    playback.ending = ending;
    if (playback.mainDone) this.#startEnding(playback);
  }

  // Ending offsets count from the moment the ending starts. Entries at offset
  // 0 are delivered at once: a timer with no delay can still fire a little late.
  #startEnding(playback: Playback): void {
    if (playback.endingStarted || playback.ending === null) return;
    playback.endingStarted = true;
    const entries = playback.recording[playback.ending];
    const deliver = (entry: RecordingEntry, index: number): void => {
      this.#emit(playback, entry.event);
      if (index === entries.length - 1) playback.finished = true;
    };
    const later = entries.findIndex((entry) => entry.offsetMs > 0);
    const now = later === -1 ? entries.length : later;
    entries.slice(0, now).forEach(deliver);
    this.#schedule(playback, entries.slice(now), (entry, index) => {
      deliver(entry, now + index);
    });
  }

  #schedule(
    playback: Playback,
    entries: readonly RecordingEntry[],
    deliver: (entry: RecordingEntry, index: number) => void,
  ): void {
    entries.forEach((entry, index) => {
      this.#after(playback, entry.offsetMs, () => {
        deliver(entry, index);
      });
    });
  }

  #after(playback: Playback, ms: number, run: () => void): void {
    const { timers } = this.#options;
    const handle = timers.setTimeout(() => {
      playback.pending.delete(handle);
      if (!playback.finished) run();
    }, ms);
    playback.pending.add(handle);
  }

  #cancel(playback: Playback): void {
    for (const handle of playback.pending) this.#options.timers.clearTimeout(handle);
    playback.pending.clear();
    playback.finished = true;
  }

  #emit(playback: Playback, body: CallEventBody): void {
    const event: CallEvent = Object.freeze({
      ...body,
      callId: playback.callId,
      at: Math.floor(this.#options.clock()),
      seq: playback.nextSeq,
    });
    playback.nextSeq += 1;
    if (event.type === 'call_ended') playback.ended = true;
    for (const listener of [...this.#eventListeners]) listener(event);
  }
}
