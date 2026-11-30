// The Call_Engine's HTTP edge (call-engine Req 4.4, 4.5, 5.1 to 5.6, 10.1):
// the start request's checks, the Anonymous_Id cookie, the create-call it
// leads to, and the signature check on every Twilio webhook and on the media
// WebSocket. The real app, runner and engine on loopback; Twilio, the models
// and STT are fakes at the providers/ boundary. No keys, no network.
import { mkdtempSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import twilio from 'twilio';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.ts';
import { allowList } from '../src/calls/allow-list.ts';
import { MEDIA_PATH, type WebhookControl } from '../src/calls/http.ts';
import { anonymousId } from '../src/calls/identity.ts';
import { CallRunner } from '../src/calls/runner.ts';
import type { AfterClip, ClipRef } from '../src/calls/state.ts';
import { SimulatedAgent } from '../src/demo-helpline/agent.ts';
import { createLogger } from '../src/log.ts';
import type { CallControl, CreateCallRequest, CreateCallResult, SpeechToText } from '../src/providers/ports.ts';
import { FileMenuStore } from '../src/providers/store.ts';
import { ASSISTANT, DEMO_NUMBER } from './support/engine-driver.ts';
import { clipStore, storedClipDir, TEST_BASE_URL } from './support/helpline.ts';

const AUTH = 'b'.repeat(32);
const SID = `CA${'1'.repeat(32)}`;
const OTHER_SID = `CA${'2'.repeat(32)}`;

class FakeTwilio implements CallControl, WebhookControl {
  readonly creates: CreateCallRequest[] = [];
  readonly sids = new Map<string, string>();
  readonly done: string[] = [];
  async createCall(request: CreateCallRequest): Promise<CreateCallResult> {
    this.creates.push(request);
    this.sids.set(request.callId, SID);
    return { ok: true, sid: SID };
  }
  pressKeys = async (): Promise<void> => undefined;
  playClip = async (_c: string, _id: number, _clip: ClipRef, _then: AfterClip): Promise<void> => undefined;
  stopStream = async (): Promise<void> => undefined;
  dialBrowser = async (): Promise<void> => undefined;
  hangUp = async (): Promise<void> => undefined;
  hasCall(callId: string, sid: string): boolean {
    return this.sids.get(callId) === sid;
  }
  answerWebhook(_callId: string, handle: () => void): string | null {
    handle();
    return null;
  }
  takeAfterClip(): AfterClip | null {
    return null;
  }
  stopped(): Promise<void> {
    return Promise.resolve();
  }
}

let server: Server | null = null;

async function start() {
  const twilioFake = new FakeTwilio();
  const sent: string[] = [];
  const stt: SpeechToText = { open: (_id, onCommitted) => ({ send: (ulaw) => sent.push(ulaw), commit: () => onCommitted('', 0), close: () => undefined }) };
  const logs: string[] = [];
  const log = createLogger((line) => logs.push(line));
  let ids = 0;
  const runner = new CallRunner({
    ctx: { assistantNumber: ASSISTANT, allowList: allowList({ demoNumber: DEMO_NUMBER }) },
    control: twilioFake,
    stt,
    models: { ask: async (model, ask) => ({ answer: ask.purpose === 'goal' ? { purpose: 'goal', goalLabel: 'refunds' } : null, usage: null }) },
    store: new FileMenuStore(mkdtempSync(join(tmpdir(), 'on-hold-store-'))),
    records: { write: () => undefined },
    events: { deliver: () => undefined },
    logger: log,
    clock: { now: Date.now },
  });
  const clips = clipStore([storedClipDir()]);
  server = createApp({
    authToken: AUTH,
    publicBaseUrl: TEST_BASE_URL,
    clips,
    agent: new SimulatedAgent({ model: { complete: async () => 'Fine.' }, clips, now: Date.now }),
    agentGreetingDelayMs: 30_000,
    log,
    now: Date.now,
    onAnswer: () => undefined,
    isRunCall: () => false,
    engine: { runner, control: twilioFake, authToken: AUTH, publicBaseUrl: TEST_BASE_URL, log, newCallId: () => `call-${ids++}`, anonymousId },
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, port, runner, twilioFake, sent, logs };
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server === null ? resolve() : server.close(() => resolve())));
  server = null;
});

function startCall(origin: string, body: unknown, cookie?: string): Promise<Response> {
  return fetch(`${origin}/api/calls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie === undefined ? {} : { Cookie: cookie }) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function postSigned(origin: string, path: string, params: Record<string, string>, signature?: string | null): Promise<Response> {
  const sig = signature === null ? undefined : (signature ?? twilio.getExpectedTwilioSignature(AUTH, `${TEST_BASE_URL}${path}`, params));
  return fetch(`${origin}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(sig === undefined ? {} : { 'X-Twilio-Signature': sig }) },
    body: new URLSearchParams(params),
  });
}

const settle = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('the start request', () => {
  it.each([
    ['not JSON', 'not json', '$'],
    ['an array', [], '$'],
    ['no companyId', { reason: 'refund' }, 'companyId'],
    ['an empty reason', { companyId: 'demo-helpline', reason: '   ' }, 'reason'],
    ['a reason over 200 characters', { companyId: 'demo-helpline', reason: 'r'.repeat(201) }, 'reason'],
    ['a number to dial', { companyId: 'demo-helpline', reason: 'refund', to: 'anything' }, 'to'],
  ])('refuses %s with 400 naming the field, and places no call', async (_, body, field) => {
    const { origin, twilioFake } = await start();
    const res = await startCall(origin, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request', field });
    await settle();
    expect(twilioFake.creates).toEqual([]);
  });

  it('accepts a 200-character reason, sets the Anonymous_Id cookie and dials the allow-listed number', async () => {
    const { origin, twilioFake } = await start();
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: `  ${'r'.repeat(200)}  ` });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, callId: 'call-0' });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^onhold_anon=[0-9a-f]{32}; /);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    await settle();
    expect(twilioFake.creates).toEqual([{ callId: 'call-0', to: DEMO_NUMBER, from: ASSISTANT, timeLimit: 240, sendDigits: null }]);
  });

  it('refuses a company off the allow-list with 403, and a second live call from the same browser with 409', async () => {
    const { origin, twilioFake } = await start();
    const off = await startCall(origin, { companyId: 'some-bank', reason: 'refund' });
    expect(off.status).toBe(403);
    expect(await off.json()).toEqual({ ok: false, refusal: { reason: 'not_on_allow_list' } });
    const first = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    const cookie = (first.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const second = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, cookie);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ ok: false, refusal: { reason: 'one_call_per_user' } });
    await settle();
    expect(twilioFake.creates).toHaveLength(1);
  });
});

async function placed() {
  const ctx = await start();
  await startCall(ctx.origin, { companyId: 'demo-helpline', reason: 'refund' });
  await settle();
  return ctx;
}
const answered = { CallSid: SID, CallStatus: 'in-progress' };

describe('Twilio webhooks for a Live_Call', () => {
  it.each([
    ['missing', null],
    ['wrong', 'bm90IGEgcmVhbCBzaWduYXR1cmU='],
  ])('answers 403 when the signature is %s, and acts on nothing', async (_, signature) => {
    const { origin, runner } = await placed();
    const res = await postSigned(origin, '/twilio/calls/call-0/status', answered, signature);
    expect(res.status).toBe(403);
    expect(runner.engineState.calls['call-0']?.phase).toBe('dialling');
  });

  it("acts on a signed status for the call's own SID only", async () => {
    const { origin, runner } = await placed();
    const stranger = await postSigned(origin, '/twilio/calls/call-0/status', { CallSid: OTHER_SID, CallStatus: 'in-progress' });
    expect(stranger.status).toBe(204);
    expect(runner.engineState.calls['call-0']?.phase).toBe('dialling');
    const own = await postSigned(origin, '/twilio/calls/call-0/status', answered);
    expect(own.status).toBe(204);
    expect(runner.engineState.calls['call-0']?.phase).toBe('menu');
  });
});

describe('the media WebSocket', () => {
  function connect(port: number, signature?: string): WebSocket {
    return new WebSocket(`ws://127.0.0.1:${port}${MEDIA_PATH}`, signature === undefined ? {} : { headers: { 'X-Twilio-Signature': signature } });
  }
  const signed = twilio.getExpectedTwilioSignature(AUTH, `${TEST_BASE_URL.replace('https:', 'wss:')}${MEDIA_PATH}`, {});

  it('refuses an upgrade with no signature', async () => {
    const { port } = await start();
    const ws = connect(port);
    const status = await new Promise<number>((resolve) => ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0)));
    expect(status).toBe(403);
  });

  it("closes a signed stream that isn't a live call of this server", async () => {
    const { port } = await start();
    const ws = connect(port, signed);
    await new Promise((resolve) => ws.on('open', resolve));
    ws.send(JSON.stringify({ event: 'start', start: { callSid: OTHER_SID, customParameters: { callId: 'call-9' } } }));
    const code = await new Promise<number>((resolve) => ws.on('close', (c) => resolve(c)));
    expect(code).toBe(1008);
  });

  it("feeds a live call's audio through the Silence_Gate to STT", async () => {
    const { origin, port, sent } = await placed();
    await postSigned(origin, '/twilio/calls/call-0/status', answered);
    const ws = connect(port, signed);
    await new Promise((resolve) => ws.on('open', resolve));
    ws.send(JSON.stringify({ event: 'start', start: { callSid: SID, customParameters: { callId: 'call-0' } } }));
    const loud = Buffer.alloc(160, 0x10).toString('base64');
    const quiet = Buffer.alloc(160, 0xff).toString('base64');
    for (let i = 0; i < 10; i += 1) ws.send(JSON.stringify({ event: 'media', media: { track: 'inbound', payload: quiet } }));
    for (let i = 0; i < 3; i += 1) ws.send(JSON.stringify({ event: 'media', media: { track: 'inbound', payload: loud } }));
    await settle(100);
    // Silence alone reaches no one; the sound brings its 100 ms of pre-roll with it.
    expect(sent).toHaveLength(5 + 3);
    ws.close();
  });
});
