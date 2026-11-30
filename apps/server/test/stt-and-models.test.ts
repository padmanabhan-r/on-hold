// The STT session (call-engine Req 6.2) and the Fast_Model's replies
// (Req 6.4, 7.8, 8.3), with a fake socket and fixed reply texts. No keys, no
// network.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/log.ts';
import { parseHandover, parseHold, parseMenu, parseSummary } from '../src/providers/anthropic.ts';
import { confidenceOf, elevenLabsStt, sttUrl, type SttSocket } from '../src/providers/elevenlabs-stt.ts';

class FakeSocket implements SttSocket {
  readonly sent: Record<string, unknown>[] = [];
  private readonly handlers: Record<string, ((arg?: unknown) => void)[]> = {};
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.emit('close');
  }
  // One fake for every event: each listener takes the argument its event sends.
  on(event: string, listener: (arg: any) => void): void {
    (this.handlers[event] ??= []).push(listener as (arg?: unknown) => void);
  }
  emit(event: string, arg?: unknown): void {
    for (const h of this.handlers[event] ?? []) h(arg);
  }
  reply(message: object): void {
    this.emit('message', Buffer.from(JSON.stringify(message)));
  }
}

describe('ElevenLabs realtime STT session', () => {
  let sockets: FakeSocket[];
  let urls: string[];
  const stt = () =>
    elevenLabsStt({
      apiKey: 'k'.repeat(24),
      log: createLogger(() => undefined),
      connect: (url) => {
        urls.push(url);
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    });
  beforeEach(() => {
    sockets = [];
    urls = [];
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('asks for scribe_v3_live, μ-law at 8 kHz, manual commits and zero retention', () => {
    const url = new URL(sttUrl());
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ model_id: 'scribe_v3_live', audio_format: 'ulaw_8000', commit_strategy: 'manual', enable_logging: 'false' });
  });

  it('opens on the first Frame, holds Frames until the session starts, and commits at the end of the Segment', () => {
    const results: [string, number][] = [];
    const session = stt().open('call-1', (text, confidence) => results.push([text, confidence]));
    expect(sockets).toHaveLength(0);
    session.send('AAAA');
    session.send('BBBB');
    session.commit();
    const [socket] = sockets;
    expect(socket?.sent).toEqual([]);
    socket?.reply({ message_type: 'session_started', session_id: 's', config: {} });
    expect(socket?.sent.map((m) => [m.audio_base_64, m.commit, m.sample_rate])).toEqual([
      ['AAAA', false, 8000],
      ['BBBB', false, 8000],
      ['', true, 8000],
    ]);
    socket?.reply({ message_type: 'committed_transcript', text: 'Press one.' });
    socket?.reply({ message_type: 'committed_transcript_with_timestamps', text: ' Press one. ', words: [{ text: 'Press', type: 'word', logprob: -0.1 }, { text: ' ', type: 'spacing', logprob: -5 }, { text: 'one.', type: 'word', logprob: -0.3 }] });
    expect(results).toHaveLength(1);
    expect(results[0]?.[0]).toBe('Press one.');
    expect(results[0]?.[1]).toBeCloseTo(Math.exp(-0.2), 6);
  });

  it('answers every commit once: empty when no result comes in time, or the socket closes', () => {
    const results: string[] = [];
    const session = stt().open('call-1', (text) => results.push(text));
    session.send('AAAA');
    session.commit();
    sockets[0]?.reply({ message_type: 'session_started' });
    vi.advanceTimersByTime(4_000);
    expect(results).toEqual(['']);
    session.send('CCCC');
    session.commit();
    sockets[0]?.emit('close');
    expect(results).toEqual(['', '']);
    // A new Segment opens a new socket.
    session.send('DDDD');
    expect(sockets).toHaveLength(2);
  });

  it('turns word logprobs into a confidence between 0 and 1', () => {
    expect(confidenceOf([])).toBe(0);
    expect(confidenceOf([{ type: 'word', logprob: 0 }])).toBe(1);
    expect(confidenceOf([{ type: 'word', logprob: -Infinity }])).toBe(0);
  });
});

describe("the Fast_Model's replies", () => {
  it('reads a menu Action, and refuses anything malformed', () => {
    expect(parseMenu('{"action":"key","keys":"2","reason":"2 is refunds.","prompt":"For refunds, press 2.","goalLabel":"refunds"}')).toEqual({
      purpose: 'menu',
      choice: { kind: 'key', keys: '2' },
      reason: '2 is refunds.',
      prompt: 'For refunds, press 2.',
      goalLabel: 'refunds',
    });
    expect(parseMenu('{"action":"listen","reason":"Still reading options."}')?.purpose).toBe('menu');
    expect(parseMenu('{"action":"key","keys":"two"}')).toBeNull();
    expect(parseMenu('{"action":"dial","keys":"2"}')).toBeNull();
    expect(parseMenu('press 2')).toBeNull();
  });

  it('reads a hold label with its evidence, and refuses an unknown label', () => {
    expect(parseHold('{"label":"recording","evidence":"please stay on the line","confidence":0.9}')).toEqual({
      purpose: 'hold',
      label: 'recording',
      evidence: 'please stay on the line',
      confidence: 0.9,
    });
    expect(parseHold('{"label":"human"}')).toBeNull();
  });

  it('reads a reply to the Notice', () => {
    expect(parseHandover('{"kind":"objection"}')).toEqual({ purpose: 'handover', kind: 'objection' });
    expect(parseHandover('{"kind":"maybe"}')).toBeNull();
  });

  it("reads the Planning_Model's summary, and treats an empty one as no answer (Req 4.11, 4.12)", () => {
    expect(parseSummary('Here: {"summary": " Pressed 2 for billing, then 1 for refunds, and reached a person. "}')).toEqual({
      purpose: 'summary',
      text: 'Pressed 2 for billing, then 1 for refunds, and reached a person.',
    });
    expect(parseSummary('{"summary": "  "}')).toBeNull();
    expect(parseSummary('no json')).toBeNull();
  });
});
