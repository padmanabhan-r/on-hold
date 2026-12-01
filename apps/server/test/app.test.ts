// The HTTP server: signature checks on every Twilio webhook and on the
// recording WebSocket (call-engine Req 4.4, 4.5), and a stored clip served
// with no ElevenLabs request (Req 2.9). Loopback only, no keys.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEMO_AGENT_GREETING, DEMO_FICTIONAL_LINE } from '@on-hold/protocol';
import twilio from 'twilio';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, RECORDER_PATH } from '../src/app.ts';
import { SimulatedAgent } from '../src/demo-helpline/agent.ts';
import { createLogger } from '../src/log.ts';
import { clipStore, CountingSpeechMaker, FAKE_MP3, playedUrls, storedClipDir, TEST_BASE_URL, testClipFile } from './support/helpline.ts';

const AUTH = 'a'.repeat(32);
let server: Server | null = null;

const GREETING_DELAY_MS = 33_460;

async function start(): Promise<{
  origin: string;
  maker: CountingSpeechMaker;
  answered: string[];
  logs: string[];
  advance: (ms: number) => void;
}> {
  const maker = new CountingSpeechMaker();
  const clips = clipStore([storedClipDir()], maker);
  const answered: string[] = [];
  const logs: string[] = [];
  let clock = 0;
  server = createApp({
    authToken: AUTH,
    publicBaseUrl: TEST_BASE_URL,
    clips,
    agent: new SimulatedAgent({ model: { complete: async () => 'Fine.' }, clips, now: () => clock }),
    agentGreetingDelayMs: GREETING_DELAY_MS,
    log: createLogger((line) => logs.push(line)),
    now: () => clock,
    onAnswer: (sid) => answered.push(sid),
    isRunCall: () => false,
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, maker, answered, logs, advance: (ms) => {
      clock += ms;
    },
  };
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server === null ? resolve() : server.close(() => resolve())));
  server = null;
});

function post(origin: string, path: string, params: Record<string, string>, signature?: string): Promise<Response> {
  return fetch(`${origin}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(signature === undefined ? {} : { 'X-Twilio-Signature': signature }),
    },
    body: new URLSearchParams(params),
  });
}

const sign = (path: string, params: Record<string, string>): string =>
  twilio.getExpectedTwilioSignature(AUTH, `${TEST_BASE_URL}${path}`, params);

describe('signature checks', () => {
  const params = { CallSid: 'CA' + '0'.repeat(32), From: 'caller', To: 'helpline' };

  it.each([
    ['missing', undefined],
    ['wrong', 'bm90IGEgcmVhbCBzaWduYXR1cmU='],
  ])('answers 403 to a webhook whose signature is %s, and acts on nothing', async (_, signature) => {
    const { origin, answered, logs } = await start();
    const res = await post(origin, '/demo/voice', params, signature);
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('<Response>');
    expect(answered).toEqual([]);
    expect(logs.some((l) => l.includes('X-Twilio-Signature'))).toBe(true);
  });

  it('answers 403 when the params differ from the signed ones', async () => {
    const { origin, answered } = await start();
    const res = await post(origin, '/demo/voice', { ...params, From: 'someone else' }, sign('/demo/voice', params));
    expect(res.status).toBe(403);
    expect(answered).toEqual([]);
  });

  it('answers a correctly signed webhook with the helpline TwiML', async () => {
    const { origin, answered } = await start();
    const res = await post(origin, '/demo/voice', params, sign('/demo/voice', params));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/xml/);
    expect(playedUrls(await res.text())[0]).toBe(`${TEST_BASE_URL}/clips/${testClipFile(DEMO_FICTIONAL_LINE, 'menu')}`);
    expect(answered).toEqual([params.CallSid]);
  });

  it('signs the query string too: a Gather action with a changed query is refused', async () => {
    const { origin } = await start();
    const signed = sign('/demo/menu?menu=main&attempt=0&misses=0', { Digits: '2' });
    expect((await post(origin, '/demo/menu?menu=main&attempt=0&misses=0', { Digits: '2' }, signed)).status).toBe(200);
    expect((await post(origin, '/demo/menu?menu=billing&attempt=0&misses=0', { Digits: '2' }, signed)).status).toBe(403);
  });

  it('refuses a recording WebSocket with no signature', async () => {
    const { origin } = await start();
    const ws = new WebSocket(`${origin.replace('http', 'ws')}${RECORDER_PATH}`);
    const status = await new Promise<number>((resolve) => {
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      ws.on('open', () => resolve(101));
      ws.on('error', () => resolve(-1));
    });
    expect(status).toBe(403);
  });
});

describe('stored clips', () => {
  it('serves a stored clip with no ElevenLabs request', async () => {
    const { origin, maker } = await start();
    const res = await fetch(`${origin}/clips/${testClipFile(DEMO_AGENT_GREETING, 'agent')}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(FAKE_MP3);
    expect(maker.requests).toEqual([]);
  });

  it('makes a missing clip once, then uses the stored one', async () => {
    const maker = new CountingSpeechMaker();
    const store = clipStore([storedClipDir([])], maker);
    expect(await store.ensure('A new line.', 'agent')).toBe(testClipFile('A new line.', 'agent'));
    expect(await store.ensure('A new line.', 'agent')).toBe(testClipFile('A new line.', 'agent'));
    expect(maker.requests).toEqual(['A new line.']);
  });

  it('serves only clip names, never another path', async () => {
    const { origin } = await start();
    expect((await fetch(`${origin}/clips/..%2Fpackage.json`)).status).toBe(404);
    expect((await fetch(`${origin}/clips/manifest.json`)).status).toBe(404);
  });

  it('serves the hold track at its versioned URL', async () => {
    const { origin } = await start();
    const res = await fetch(`${origin}/clips/hold.mp3?v=0123456789ab`);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(FAKE_MP3);
  });
});

describe('the agent after the hold', () => {
  const sid = 'CA' + '1'.repeat(32);
  const signedPost = (origin: string, path: string, params: Record<string, string>): Promise<Response> =>
    post(origin, path, params, sign(path, params));

  it('starts its 120 s clock when the greeting is due, not when the queue TwiML is made after the spoken reason', async () => {
    const { origin, advance } = await start();
    const reason = await signedPost(origin, '/demo/menu?menu=billing&attempt=0&misses=0', { CallSid: sid, Digits: '1' });
    expect(await reason.text()).toContain('/demo/reason?attempt=0');
    const queue = await signedPost(origin, '/demo/reason?attempt=0', { CallSid: sid, SpeechResult: 'A double charge on my bill' });
    expect(playedUrls(await queue.text()).at(-1)).toBe(`${TEST_BASE_URL}/clips/${testClipFile(DEMO_AGENT_GREETING, 'agent')}`);
    advance(GREETING_DELAY_MS + 119_999);
    expect(await (await signedPost(origin, '/demo/agent/turn', { CallSid: sid, SpeechResult: 'One more thing' })).text()).not.toContain(
      '<Hangup/>',
    );
    advance(1);
    expect(await (await signedPost(origin, '/demo/agent/turn', { CallSid: sid, SpeechResult: 'And another' })).text()).toContain(
      '<Hangup/>',
    );
  });
});
