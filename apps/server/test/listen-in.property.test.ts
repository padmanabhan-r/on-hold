// Listen in (call-engine task 16), as Property 8:
// - the call's audio goes only to the page of the Anonymous_Id that started
//   it, only while the Listen_Stream runs, and never after the user joins;
// - no audio from the user reaches the call before the user joins: whatever
//   a page sends on the App_Socket (binary audio, JSON with audio in it, any
//   text), the call gets nothing of it, and nothing the engine would not
//   have done anyway.
// The real reducer, runner and App_Socket handler; Twilio, STT and the
// models are fakes at the providers/ boundary. Each property runs at least
// 100 times.
import { EventEmitter } from 'node:events';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { handleAppSocket } from '../src/calls/app-socket.ts';
import { EventLog } from '../src/calls/event-log.ts';
import { CallRunner } from '../src/calls/runner.ts';
import { createLogger } from '../src/log.ts';
import type { CallControl } from '../src/providers/ports.ts';
import { commandsArb, EngineDriver, ASSISTANT, DEMO_NUMBER, type Command } from './support/engine-driver.ts';
import { NUM_RUNS, replayParameters } from './support/fast-check.ts';
import { listenInOnlyToCallerBeforeJoin } from './support/safety-checks.ts';

// A marker no part of the engine ever makes, carried in everything the page sends.
const MARKER = 'ZZUSERAUDIOZZ';
const MARKER_BYTES = Buffer.from(MARKER, 'utf8');

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: string[] = [];
  send(data: string): void {
    this.sent.push(data);
  }
}

// Everything the call's Twilio side is asked to do, in order.
function recordingControl(log: string[]): CallControl {
  const note = (kind: string, args: unknown[]): Promise<void> => {
    log.push(`${kind} ${JSON.stringify(args)}`);
    return Promise.resolve();
  };
  return {
    createCall: async (request) => {
      log.push(`createCall ${JSON.stringify(request)}`);
      return { ok: true, sid: `CA${'1'.repeat(32)}` };
    },
    pressKeys: (...args) => note('pressKeys', args),
    playClip: (...args) => note('playClip', args),
    stopStream: (...args) => note('stopStream', args),
    dialBrowser: (...args) => note('dialBrowser', args),
    dialPhone: (...args) => note('dialPhone', args),
    dropUserLeg: (...args) => note('dropUserLeg', args).then(() => true),
    listenAgain: (...args) => note('listenAgain', args),
    waitAgain: (...args) => note('waitAgain', args),
    hangUp: (...args) => note('hangUp', args),
  };
}

type PageMessage =
  | { readonly kind: 'binary'; readonly bytes: number }
  | { readonly kind: 'json'; readonly type: string; readonly own: boolean; readonly extra: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'media'; readonly n: number };

const pageMessageArb: fc.Arbitrary<PageMessage> = fc.oneof(
  fc.record({ kind: fc.constant('binary' as const), bytes: fc.integer({ min: 1, max: 4_000 }) }),
  fc.record({
    kind: fc.constant('json' as const),
    type: fc.constantFrom('listen', 'resume', 'audio', 'media', 'say', 'speak', 'join', 'unmute', 'end'),
    own: fc.boolean(),
    extra: fc.constantFrom('payload', 'audio', 'digits', 'text', 'on'),
  }),
  fc.record({ kind: fc.constant('text' as const), text: fc.string({ maxLength: 50 }) }),
  fc.record({ kind: fc.constant('media' as const), n: fc.integer({ min: 1, max: 20 }) }),
);

describe('Listen in', () => {
  it('Feature: call-engine, Property 8: Listen in reaches only the caller, and only before the join', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        listenInOnlyToCallerBeforeJoin(new EngineDriver().run(commands));
      }),
      { numRuns: NUM_RUNS, ...replayParameters() },
    );
  });

  it('Feature: call-engine, Property 8 example: a call listened in on from the start sends no audio once the user joins', () => {
    // The kept run of property-4-joined-call-is-off-hold, which reaches the join, listened in on throughout.
    const join: Command[] = [{"k":"start","anon":0,"company":1,"reason":0,"saved":false},{"k":"listen","call":0,"on":true,"own":true},{"k":"advance","ms":181000},{"k":"auto","call":0,"variant":1},{"k":"auto","call":0,"variant":1},{"k":"auto","call":0,"variant":428},{"k":"frames","call":0,"n":1,"silent":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"frames","call":0,"n":1,"silent":false},{"k":"clip","call":0,"which":0},{"k":"auto","call":0,"variant":181},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"allow","company":0,"on":false},{"k":"auto","call":0,"variant":0},{"k":"frames","call":0,"n":1,"silent":false},{"k":"frames","call":0,"n":1,"silent":false},{"k":"auto","call":0,"variant":0},{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":3},{"k":"auto","call":0,"variant":297},{"k":"listen","call":0,"on":true,"own":true},{"k":"frames","call":0,"n":10,"silent":false}];
    const driver = new EngineDriver().run(join);
    const effects = driver.steps.flatMap((s) => s.effects);
    expect(effects.some((e) => e.kind === 'emit' && e.event.type === 'user_joined')).toBe(true);
    expect(effects.some((e) => e.kind === 'listenAudio')).toBe(true);
    listenInOnlyToCallerBeforeJoin(driver);
  });

  it('Feature: call-engine, Property 8: No audio from the user reaches the call before the user joins', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(pageMessageArb, { minLength: 1, maxLength: 40 }), async (messages) => {
        const control: string[] = [];
        const log = createLogger(() => undefined);
        const events = new EventLog({ log, now: Date.now });
        const runner = new CallRunner({
          ctx: { assistantNumber: ASSISTANT, allowList: (id) => (id === 'demo-helpline' ? DEMO_NUMBER : null) },
          control: recordingControl(control),
          stt: { open: () => ({ send: () => undefined, commit: () => undefined, close: () => undefined }) },
          models: { ask: async (_m, ask) => ({ answer: ask.purpose === 'goal' ? { purpose: 'goal', goalLabel: 'refunds' } : null, usage: null }) },
          store: { get: () => null, merge: () => ({ ok: false, error: { code: 'EMPTY_PATH', stepIndex: 0 } }) as never },
          records: { write: () => undefined },
          events,
          logger: log,
          clock: { now: Date.now },
        });
        const anon = 'a'.repeat(32);
        const ws = new FakeSocket();
        handleAppSocket({ events, runner }, ws as unknown as WebSocket, anon);
        expect(runner.start({ callId: 'call-1', anonId: anon, companyId: 'demo-helpline', reason: 'refund' }).ok).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 0));
        runner.callStatus('call-1', 'in-progress');
        runner.streamStarted('call-1');
        let ended = false;
        for (const m of messages) {
          if (m.kind === 'binary') ws.emit('message', Buffer.concat([MARKER_BYTES, Buffer.alloc(m.bytes, 0x7f)]), true);
          else if (m.kind === 'text') ws.emit('message', Buffer.from(`${m.text}${MARKER}`), false);
          else if (m.kind === 'media') runner.media('call-1', Buffer.alloc(160 * m.n, 0x10).toString('base64'));
          else {
            const body = { type: m.type, callId: m.own ? 'call-1' : 'call-2', on: true, [m.extra]: Buffer.from(MARKER).toString('base64') + MARKER };
            ws.emit('message', Buffer.from(JSON.stringify(body)), false);
            if (m.type === 'end' && m.own) ended = true;
          }
        }
        // The call got nothing the page sent.
        for (const request of control) {
          expect(request).not.toContain(MARKER);
          expect(request).not.toContain(Buffer.from(MARKER).toString('base64'));
        }
        // And nothing the engine would not do on its own: the create-call, and a hang-up only if the page ended the call.
        const kinds = control.map((r) => r.split(' ')[0]);
        expect(kinds.filter((k) => k !== 'createCall' && k !== 'hangUp' && k !== 'stopStream')).toEqual([]);
        if (!ended) expect(kinds).not.toContain('hangUp');
        // What the page heard is only the call's own audio, never what it sent.
        for (const sent of ws.sent) expect(sent).not.toContain(MARKER);
      }),
      { numRuns: NUM_RUNS, ...replayParameters() },
    );
  });

  it('sends the caller 100 ms messages of the call audio while Listen in is on, and stops at the join', async () => {
    const log = createLogger(() => undefined);
    const events = new EventLog({ log, now: Date.now });
    const control: string[] = [];
    const runner = new CallRunner({
      ctx: { assistantNumber: ASSISTANT, allowList: (id) => (id === 'demo-helpline' ? DEMO_NUMBER : null) },
      control: recordingControl(control),
      stt: { open: () => ({ send: () => undefined, commit: () => undefined, close: () => undefined }) },
      models: { ask: async (_m, ask) => ({ answer: ask.purpose === 'goal' ? { purpose: 'goal', goalLabel: 'refunds' } : null, usage: null }) },
      store: { get: () => null, merge: () => ({ ok: false, error: { code: 'EMPTY_PATH', stepIndex: 0 } }) as never },
      records: { write: () => undefined },
      events,
      logger: log,
      clock: { now: Date.now },
    });
    const anon = 'b'.repeat(32);
    const mine = new FakeSocket();
    const other = new FakeSocket();
    handleAppSocket({ events, runner }, mine as unknown as WebSocket, anon);
    handleAppSocket({ events, runner }, other as unknown as WebSocket, 'c'.repeat(32));
    runner.start({ callId: 'call-9', anonId: anon, companyId: 'demo-helpline', reason: 'refund' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    runner.callStatus('call-9', 'in-progress');
    runner.streamStarted('call-9');
    const audio = (): string[] => mine.sent.filter((s) => s.includes('"listen_audio"'));
    runner.media('call-9', Buffer.alloc(800, 0x20).toString('base64'));
    expect(audio()).toEqual([]); // not asked for yet
    other.emit('message', Buffer.from(JSON.stringify({ type: 'listen', callId: 'call-9', on: true })), false);
    runner.media('call-9', Buffer.alloc(800, 0x20).toString('base64'));
    expect(audio()).toEqual([]); // another browser can't turn it on
    mine.emit('message', Buffer.from(JSON.stringify({ type: 'listen', callId: 'call-9', on: true })), false);
    runner.media('call-9', Buffer.alloc(1_600, 0x20).toString('base64'));
    expect(audio().map((s) => JSON.parse(s) as { seq: number; format: string; payload: string })).toEqual([
      // Who was talking (1 Dec 2026): the company made sound; On Hold played nothing.
      { type: 'listen_audio', callId: 'call-9', seq: 0, format: 'mulaw_8000', payload: Buffer.alloc(800, 0x20).toString('base64'), speakers: { assistant: false, company: true } },
      { type: 'listen_audio', callId: 'call-9', seq: 1, format: 'mulaw_8000', payload: Buffer.alloc(800, 0x20).toString('base64'), speakers: { assistant: false, company: true } },
    ]);
    expect(other.sent.filter((s) => s.includes('"listen_audio"'))).toEqual([]);
    runner.streamStopped('call-9');
    runner.media('call-9', Buffer.alloc(1_600, 0x20).toString('base64'));
    expect(audio()).toHaveLength(2);
  });
});
