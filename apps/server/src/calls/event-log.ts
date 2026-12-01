// Every Call_Event the engine sends, kept per call in memory so the App_Socket
// can send them to the Anonymous_Id that started the call and resend from a
// sequence number after a reconnect. A call's events are dropped an hour
// after it ends. Logs carry each event's type and sequence number only.
import type { Speakers } from '../audio/mix.ts';
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { CallEvent } from '@on-hold/protocol';
import type { Logger } from '../log.ts';
import type { EventSink } from '../providers/ports.ts';
import { RETENTION_MS } from './state.ts';

const KEEP_AFTER_END_MS = 60 * 60 * 1000;

interface CallLog {
  readonly anonId: string;
  readonly events: CallEvent[];
  endedAtMs: number | null;
}

export type EventListener = (event: CallEvent) => void;
export type AudioListener = (callId: string, ulawBase64: string, speakers?: Speakers) => void;

export class EventLog implements EventSink {
  private readonly calls = new Map<string, CallLog>();
  private readonly listeners = new Map<string, Set<EventListener>>(); // by Anonymous_Id
  private readonly audioListeners = new Map<string, Set<AudioListener>>(); // by Anonymous_Id
  private readonly log: Logger;
  private readonly now: () => number;
  private readonly runDir: string | null;

  // `runDir`: during the Real_Call_Run, each demo call's events are also
  // written there (git-ignored) so the run can be logged; null otherwise.
  // Those files hold transcript lines, so each is deleted when the
  // Retention_Period has passed since it was last written (sweepRunFiles).
  constructor(opts: { log: Logger; now: () => number; runDir?: string | null }) {
    this.log = opts.log;
    this.now = opts.now;
    this.runDir = opts.runDir ?? null;
  }

  deliver(anonId: string, event: CallEvent): void {
    this.sweep();
    let call = this.calls.get(event.callId);
    if (call === undefined) {
      call = { anonId, events: [], endedAtMs: null };
      this.calls.set(event.callId, call);
    }
    if (call.anonId !== anonId) return;
    call.events.push(event);
    if (event.type === 'summary') call.endedAtMs = this.now();
    this.log.info('call event', { callId: event.callId, seq: event.seq, type: event.type });
    if (this.runDir !== null) {
      mkdirSync(this.runDir, { recursive: true });
      appendFileSync(join(this.runDir, `events-${event.callId}.jsonl`), `${JSON.stringify(event)}\n`);
    }
    for (const listener of this.listeners.get(anonId) ?? []) listener(event);
  }

  // Deletes run event files last written more than the Retention_Period ago.
  sweepRunFiles(): number {
    if (this.runDir === null || !existsSync(this.runDir)) return 0;
    let removed = 0;
    for (const name of readdirSync(this.runDir)) {
      if (!/^events-[a-z0-9-]+\.jsonl$/.test(name)) continue;
      const path = join(this.runDir, name);
      if (this.now() - statSync(path).mtimeMs > RETENTION_MS) {
        rmSync(path);
        removed += 1;
      }
    }
    return removed;
  }

  // The call's events after `afterSeq`, in order, for its own Anonymous_Id only.
  since(anonId: string, callId: string, afterSeq: number): CallEvent[] {
    const call = this.calls.get(callId);
    if (call === undefined || call.anonId !== anonId) return [];
    return call.events.filter((e) => e.seq > afterSeq);
  }

  // Listen in: audio is passed on as it comes and never kept.
  audio(anonId: string, callId: string, ulawBase64: string, speakers?: Speakers): void {
    for (const listener of this.audioListeners.get(anonId) ?? []) listener(callId, ulawBase64, speakers);
  }

  subscribeAudio(anonId: string, listener: AudioListener): () => void {
    const set = this.audioListeners.get(anonId) ?? new Set<AudioListener>();
    set.add(listener);
    this.audioListeners.set(anonId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.audioListeners.delete(anonId);
    };
  }

  subscribe(anonId: string, listener: EventListener): () => void {
    const set = this.listeners.get(anonId) ?? new Set<EventListener>();
    set.add(listener);
    this.listeners.set(anonId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(anonId);
    };
  }

  private sweep(): void {
    const now = this.now();
    for (const [callId, call] of this.calls) {
      if (call.endedAtMs !== null && now - call.endedAtMs > KEEP_AFTER_END_MS) this.calls.delete(callId);
    }
  }
}
