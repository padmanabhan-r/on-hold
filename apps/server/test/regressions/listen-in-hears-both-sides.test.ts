// Regression, from the first real helpline call (Apple Support, 1 Dec 2026):
// with Listen in on, the owner heard the company's voice assistant ask its
// questions but never heard On Hold answer. The Listen_Stream carried only
// the inbound track, so On Hold's own clips, which Twilio plays on the
// outbound track, never reached the page. Now the stream carries both
// tracks: STT still hears only the company, Listen in hears both, and each
// 100 ms message says who was talking, for the page's "who's talking" light.
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { mixFrames, MAX_WAITING_FRAMES, pcmToUlaw, TrackMixer } from '../../src/audio/mix.ts';
import { decodeUlaw, FRAME_BYTES, isSilentFrame, ulawToPcm } from '../../src/audio/silence-gate.ts';
import { handleAppSocket } from '../../src/calls/app-socket.ts';
import { EventLog } from '../../src/calls/event-log.ts';
import { handleMediaSocket } from '../../src/calls/http.ts';
import { CallRunner } from '../../src/calls/runner.ts';
import { listenTwiml } from '../../src/calls/twiml.ts';
import { createLogger } from '../../src/log.ts';
import type { CallControl } from '../../src/providers/ports.ts';
import { ASSISTANT, DEMO_NUMBER } from '../support/engine-driver.ts';

const SILENT = Buffer.alloc(FRAME_BYTES, 0xff);
const COMPANY = Buffer.alloc(FRAME_BYTES, 0x20); // a loud constant: the company talking
const ON_HOLD = Buffer.alloc(FRAME_BYTES, 0x30); // On Hold's clip on the outbound track

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: string[] = [];
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
}

const control: CallControl = {
  createCall: async () => ({ ok: true, sid: `CA${'1'.repeat(32)}` }),
  pressKeys: async () => undefined,
  playClip: async () => undefined,
  stopStream: async () => undefined,
  dialBrowser: async () => undefined,
  dialPhone: async () => undefined,
  dropUserLeg: async () => true,
  listenAgain: async () => undefined,
  waitAgain: async () => undefined,
  hangUp: async () => undefined,
};

describe('Listen in hears both sides of the call', () => {
  it('streams both tracks', () => {
    const urls = {
      mediaWss: 'wss://engine.example.test/twilio/media',
      streamStatus: () => 'https://x.test/s',
      clipDone: () => 'https://x.test/c',
      dialStatus: () => 'https://x.test/d',
      dialDone: () => 'https://x.test/dd',
      whisper: () => 'https://x.test/w',
      phoneWhisper: () => 'https://x.test/pw',
      joinKey: () => 'https://x.test/j',
    };
    expect(listenTwiml(urls, 'call-1')).toContain('track="both_tracks"');
  });

  it('mixes On Hold into the company, and says who was talking', () => {
    for (const sample of [-30_000, -1_000, -1, 0, 1, 1_000, 30_000]) expect(Math.abs(ulawToPcm(pcmToUlaw(sample)) - sample)).toBeLessThan(Math.max(8, Math.abs(sample) * 0.07));
    const both = mixFrames(SILENT, ON_HOLD);
    expect(isSilentFrame(both)).toBe(false);
    expect(Array.from(decodeUlaw(both))).toEqual(Array.from(decodeUlaw(ON_HOLD)).map((s) => ulawToPcm(pcmToUlaw(s))));

    const mixer = new TrackMixer();
    expect(mixer.mix(COMPANY, false)).toEqual({ ulaw: COMPANY, speakers: { assistant: false, company: true } });
    mixer.pushOutbound(ON_HOLD);
    const mixed = mixer.mix(SILENT, true);
    expect(mixed.speakers).toEqual({ assistant: true, company: false });
    expect(isSilentFrame(mixed.ulaw)).toBe(false);
    // A silent outbound Frame leaves the company's audio as it was.
    mixer.pushOutbound(SILENT);
    expect(mixer.mix(COMPANY, false)).toEqual({ ulaw: COMPANY, speakers: { assistant: false, company: true } });
    // A track running ahead never puts Listen in more than half a second behind.
    for (let i = 0; i < 100; i += 1) mixer.pushOutbound(ON_HOLD);
    let waiting = 0;
    while (mixer.mix(SILENT, true).speakers.assistant) waiting += 1;
    expect(waiting).toBe(MAX_WAITING_FRAMES);
  });

  it('sends the outbound track to Listen in only, never to STT', async () => {
    const sttSent: string[] = [];
    const events = new EventLog({ log: createLogger(() => undefined), now: Date.now });
    const runner = new CallRunner({
      ctx: { assistantNumber: ASSISTANT, allowList: (id) => (id === 'demo-helpline' ? DEMO_NUMBER : null) },
      control: { ...control, hasCall: () => true } as CallControl,
      stt: { open: () => ({ send: (chunk: string) => void sttSent.push(chunk), commit: () => undefined, close: () => undefined }) },
      models: { ask: async (_m, ask) => ({ answer: ask.purpose === 'goal' ? { purpose: 'goal', goalLabel: 'refunds' } : null, usage: null }) },
      store: { get: () => null, merge: () => ({ ok: false, error: { code: 'EMPTY_PATH', stepIndex: 0 } }) as never },
      records: { write: () => undefined },
      events,
      logger: createLogger(() => undefined),
      clock: { now: Date.now },
    });
    const anon = 'b'.repeat(32);
    const page = new FakeSocket();
    handleAppSocket({ events, runner }, page as unknown as WebSocket, anon);
    runner.start({ callId: 'call-9', anonId: anon, companyId: 'demo-helpline', reason: 'refund' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    runner.callStatus('call-9', 'in-progress');

    const twilio = new FakeSocket();
    handleMediaSocket({ runner, control: { hasCall: () => true }, log: createLogger(() => undefined) } as never, twilio as unknown as WebSocket);
    const send = (m: unknown): boolean => twilio.emit('message', Buffer.from(JSON.stringify(m)));
    send({ event: 'start', start: { callSid: `CA${'1'.repeat(32)}`, customParameters: { callId: 'call-9' } } });
    page.emit('message', Buffer.from(JSON.stringify({ type: 'listen', callId: 'call-9', on: true })), false);

    for (let i = 0; i < 5; i += 1) {
      send({ event: 'media', media: { track: 'outbound', payload: ON_HOLD.toString('base64') } });
      send({ event: 'media', media: { track: 'inbound', payload: SILENT.toString('base64') } });
    }
    for (let i = 0; i < 5; i += 1) send({ event: 'media', media: { track: 'inbound', payload: COMPANY.toString('base64') } });

    const audio = page.sent.filter((s) => s.includes('"listen_audio"')).map((s) => JSON.parse(s) as { payload: string; speakers?: unknown });
    expect(audio.map((a) => a.speakers)).toEqual([
      { assistant: true, company: false },
      { assistant: false, company: true },
    ]);
    // Listen in heard On Hold; STT heard only the company's track.
    expect(isSilentFrame(Buffer.from(audio[0]?.payload ?? '', 'base64').subarray(0, FRAME_BYTES))).toBe(false);
    expect(sttSent.some((chunk) => Buffer.from(chunk, 'base64').equals(ON_HOLD))).toBe(false);
  });
});
