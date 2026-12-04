// The Call_Engine's HTTP edge (call-engine Req 4.4, 4.5, 5.1 to 5.6, 10.1):
// the start request's checks, the Anonymous_Id cookie, the create-call it
// leads to, and the signature check on every Twilio webhook and on the media
// WebSocket. The real app, runner and engine on loopback; Twilio, the models
// and STT are fakes at the providers/ boundary. No keys, no network.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import twilio from 'twilio';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, isLocalRequest, LIVE_CALLS_PATH, TEST_CALL_PATH } from '../src/app.ts';
import { ACCESS_TOKEN_TTL_S, voiceAccessToken } from '../src/calls/access-token.ts';
import { allowList, companyByNumber, listedCompanies } from '../src/calls/allow-list.ts';
import type { CompanyEntry } from '../src/calls/company-list.ts';
import { Accounts } from '../src/accounts/accounts.ts';
import { MemoryAccountStore } from '../src/accounts/store.ts';
import { EventLog } from '../src/calls/event-log.ts';
import { APP_SOCKET_PATH, MEDIA_PATH, type EngineLimits, type WebhookControl } from '../src/calls/http.ts';
import { anonymousId } from '../src/calls/identity.ts';
import { CallRunner } from '../src/calls/runner.ts';
import type { AfterClip, ClipRef } from '../src/calls/state.ts';
import { SimulatedAgent } from '../src/demo-helpline/agent.ts';
import { createLogger } from '../src/log.ts';
import type { CallControl, CreateCallRequest, CreateCallResult, SpeechToText } from '../src/providers/ports.ts';
import { Caps, DEFAULT_CAPS, type CapSubject } from '../src/limits/caps.ts';
import { MemoryCounterStore } from '../src/limits/counters.ts';
import { RateLimiter } from '../src/limits/rate-limit.ts';
import { ASSISTANT, DEMO_NUMBER } from './support/engine-driver.ts';
import { clipStore, storedClipDir, TEST_BASE_URL } from './support/helpline.ts';

const AUTH = 'b'.repeat(32);
const SID = `CA${'1'.repeat(32)}`;
const OTHER_SID = `CA${'2'.repeat(32)}`;

class FakeTwilio implements CallControl, WebhookControl {
  readonly creates: CreateCallRequest[] = [];
  readonly sids = new Map<string, string>();
  readonly done: string[] = [];
  readonly browserLegs: [string, string][] = [];
  async createCall(request: CreateCallRequest): Promise<CreateCallResult> {
    this.creates.push(request);
    this.sids.set(request.callId, SID);
    return { ok: true, sid: SID };
  }
  pressKeys = async (): Promise<void> => undefined;
  playClip = async (_c: string, _id: number, _clip: ClipRef, _then: AfterClip): Promise<void> => undefined;
  stopStream = async (): Promise<void> => undefined;
  dialBrowser = async (): Promise<void> => undefined;
  readonly phoneDials: [string, string, number][] = [];
  dialPhone = async (callId: string, to: string, dialId: number): Promise<void> => void this.phoneDials.push([callId, to, dialId]);
  hangUp = async (): Promise<void> => undefined;
  readonly drops: [string, number][] = [];
  dropUserLeg = async (callId: string, dialId: number): Promise<boolean> => (this.drops.push([callId, dialId]), true);
  readonly relistens: string[] = [];
  listenAgain = async (callId: string): Promise<void> => void this.relistens.push(callId);
  waitAgain = async (): Promise<void> => undefined;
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
  noteBrowserLeg(callId: string, sid: string, _dialId?: number): void {
    this.browserLegs.push([callId, sid]);
  }
}

const KEY_SID = `SK${'3'.repeat(32)}`;
const KEY_SECRET = 'k'.repeat(32);
const ACCOUNT_SID = `AC${'4'.repeat(32)}`;

let server: Server | null = null;

interface StartOptions {
  readonly limits?: Partial<EngineLimits>;
  readonly webDir?: string | null;
  readonly companies?: readonly CompanyEntry[];
  readonly accounts?: Accounts;
  readonly testCalls?: boolean;
}

// A made-up toll-free line on the test list, built so no number sits in the source.
const LISTED_TOLL_FREE = `+1${'8'.repeat(3)}${'5'.repeat(3)}${'3'.repeat(4)}`;
const LISTED: CompanyEntry = { id: 'example-airline', name: 'Example Airline', number: LISTED_TOLL_FREE, category: 'airline' };
const spaced = (n: string): string => `(${n.slice(2, 5)}) ${n.slice(5, 8)}-${n.slice(8)}`;

async function start(options: StartOptions = {}) {
  const twilioFake = new FakeTwilio();
  const sent: string[] = [];
  const stt: SpeechToText = { open: (_id, onCommitted) => ({ send: (ulaw) => sent.push(ulaw), commit: () => onCommitted('', 0), close: () => undefined }) };
  const logs: string[] = [];
  const log = createLogger((line) => logs.push(line));
  let ids = 0;
  const events = new EventLog({ log, now: Date.now });
  const listSource = { demoNumber: DEMO_NUMBER, companies: options.companies ?? [] };
  const runner = new CallRunner({
    ctx: { assistantNumber: ASSISTANT, allowList: allowList(listSource), verifiedNumber: (id) => options.accounts?.verifiedNumber(id) ?? null },
    control: twilioFake,
    stt,
    models: { ask: async (model, ask) => ({ answer: ask.purpose === 'goal' ? { purpose: 'goal', goalLabel: 'refunds' } : null, usage: null }) },
    records: { write: () => undefined },
    events,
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
    webDir: options.webDir ?? null,
    ...(options.testCalls === undefined ? {} : { testCalls: options.testCalls }),
    engine: {
      runner,
      control: twilioFake,
      authToken: AUTH,
      publicBaseUrl: TEST_BASE_URL,
      log,
      newCallId: () => `call-${ids++}`,
      anonymousId,
      accessToken: (identity) => ({
        token: voiceAccessToken({ accountSid: ACCOUNT_SID, apiKeySid: KEY_SID, apiKeySecret: KEY_SECRET, identity, nowS: 1_800_000_000 }),
        expiresInSeconds: ACCESS_TOKEN_TTL_S,
      }),
      limits: {
        offSwitch: () => false,
        caps: new Caps(new MemoryCounterStore(Date.now), Date.now),
        apiRate: new RateLimiter(100, Date.now),
        startRate: new RateLimiter(100, Date.now),
        tokenRate: new RateLimiter(100, Date.now),
        webhookRate: new RateLimiter(100, Date.now),
        clientIp: () => '203.0.113.7',
        ...options.limits,
      },
      events,
      allowedOrigins: [TEST_BASE_URL],
      companies: { byNumber: companyByNumber(listSource), listed: () => listedCompanies(listSource) },
      phoneJoin: options.accounts === undefined ? null : { callerId: ASSISTANT, promptUrl: `${TEST_BASE_URL}/clips/join.mp3` },
      accounts:
        options.accounts === undefined
          ? null
          : {
              accounts: options.accounts,
              rate: new RateLimiter(100, Date.now),
              codeRate: new RateLimiter(100, Date.now),
              clientIp: () => '203.0.113.7',
              allowedOrigins: [TEST_BASE_URL],
            },
    },
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, port, runner, twilioFake, sent, logs, events };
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
    expect(twilioFake.creates).toEqual([{ callId: 'call-0', to: DEMO_NUMBER, from: ASSISTANT, timeLimit: 240 }]);
  });

  it('refuses a company off the allow-list with 403, and a second live call from the same browser with 409', async () => {
    const { origin, twilioFake } = await start();
    const off = await startCall(origin, { companyId: 'some-bank', reason: 'refund' });
    expect(off.status).toBe(403);
    expect(await off.json()).toEqual({ ok: false, error: 'not_on_allow_list' });
    const first = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    const cookie = (first.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const second = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, cookie);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ ok: false, refusal: { cap: 'one_call_per_user', resetsAt: null } });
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

describe('numbers a user types, and the company list (task 12)', () => {
  it.each([
    ['letters', 'call the bank', 'not_a_number'],
    ['an emergency number', '9 1 1', 'emergency_or_n11'],
    ['a number outside +1', `+44 ${'2'.repeat(10)}`, 'outside_us_canada'],
    ['a premium number', `1-900-${'5'.repeat(3)}-${'0'.repeat(4)}`, 'premium'],
    ['a number that is not toll-free', `${'2'.repeat(3)} ${'5'.repeat(3)} ${'0'.repeat(4)}`, 'not_toll_free'],
  ])('refuses %s with 403 naming the rule, and places no call', async (_, number, rule) => {
    const { origin, twilioFake } = await start({ companies: [LISTED] });
    const res = await startCall(origin, { number, reason: 'refund' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, dialRule: rule });
    await settle();
    expect(twilioFake.creates).toEqual([]);
  });

  it('takes a toll-free number off the list as its own company, which needs an account, and places no call', async () => {
    const { origin, twilioFake } = await start({ companies: [LISTED] });
    const res = await startCall(origin, { number: `${'8'.repeat(3)}-${'6'.repeat(3)}-${'7'.repeat(4)}`, reason: 'refund' });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: 'sign_in_required' });
    const byId = await startCall(origin, { companyId: `number-1${'8'.repeat(3)}${'6'.repeat(3)}${'7'.repeat(4)}`, reason: 'refund' });
    expect(byId.status).toBe(401);
    const notTollFree = await startCall(origin, { companyId: `number-1${'2'.repeat(3)}${'5'.repeat(3)}${'0'.repeat(4)}`, reason: 'refund' });
    expect(notTollFree.status).toBe(403);
    await settle();
    expect(twilioFake.creates).toEqual([]);
  });

  it('takes a typed number on the list to its company, which needs an account, and places no call', async () => {
    const { origin, twilioFake } = await start({ companies: [LISTED] });
    const res = await startCall(origin, { number: spaced(LISTED_TOLL_FREE), reason: 'refund' });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: 'sign_in_required' });
    const byId = await startCall(origin, { companyId: 'example-airline', reason: 'refund' });
    expect(byId.status).toBe(401);
    await settle();
    expect(twilioFake.creates).toEqual([]);
  });

  it('refuses a start that mixes a number with a Company_Id', async () => {
    const { origin } = await start({ companies: [LISTED] });
    const res = await startCall(origin, { number: spaced(LISTED_TOLL_FREE), companyId: 'demo-helpline', reason: 'refund' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request', field: 'companyId' });
  });

  it('lists the companies by name and Company_Id, never by number', async () => {
    const { origin } = await start({ companies: [LISTED] });
    const res = await fetch(`${origin}/api/companies`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(LISTED_TOLL_FREE.slice(2));
    expect(text).not.toContain(DEMO_NUMBER.slice(2));
    expect(JSON.parse(text)).toEqual({
      companies: [
        { id: 'demo-helpline', name: 'Cobweb Lane Power and Light', fictional: true, signInRequired: false },
        { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
      ],
    });
  });
});

describe('sign-in and real calls (task 15)', () => {
  const USER = `+1${'6'.repeat(3)}${'4'.repeat(3)}${'1'.repeat(4)}`;
  const REVIEWER = `+1${'2'.repeat(3)}${'5'.repeat(3)}${'0'.repeat(3)}9`;
  const verify = { sent: [] as string[], send: async (p: string) => (verify.sent.push(p), 'sent' as const), check: async (_p: string, code: string) => code === '424242' };
  const makeAccounts = (): Accounts =>
    new Accounts(new MemoryAccountStore(), { secret: 'k'.repeat(40), verify, reviewer: { phone: REVIEWER, code: '73914625' }, ownerPhone: null }, Date.now, createLogger(() => undefined));
  const post = (origin: string, path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
    fetch(`${origin}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: TEST_BASE_URL, ...headers }, body: JSON.stringify(body) });
  const sessionOf = (res: Response): string => /onhold_session=[^;]+/.exec(res.headers.get('set-cookie') ?? '')?.[0] ?? '';

  it('sends a code, signs in with it, and shows the account with its number masked', async () => {
    const { origin } = await start({ accounts: makeAccounts() });
    expect((await post(origin, '/api/auth/code', { phone: USER })).status).toBe(202);
    expect((await post(origin, '/api/auth/verify', { phone: USER, code: '000000' })).status).toBe(401);
    const signedIn = await post(origin, '/api/auth/verify', { phone: USER, code: '424242' });
    expect(signedIn.status).toBe(200);
    const cookie = signedIn.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^onhold_session=[0-9a-f]{32}\.\d+\.[\w-]+; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
    const me = await fetch(`${origin}/api/me`, { headers: { Cookie: sessionOf(signedIn) } });
    const text = await me.text();
    expect(text).not.toContain(USER.slice(2));
    expect(JSON.parse(text)).toEqual({ signedIn: true, account: { phone: '+*********11', joinBy: 'phone', reviewer: false } });
    const browser = await post(origin, '/api/me', { joinBy: 'browser' }, { Cookie: sessionOf(signedIn) });
    expect(((await browser.json()) as { account: { joinBy: string } }).account.joinBy).toBe('browser');
    expect(await (await fetch(`${origin}/api/me`)).json()).toEqual({ signedIn: false });
  });

  it('refuses a sign-in post from another origin', async () => {
    const { origin } = await start({ accounts: makeAccounts() });
    const res = await post(origin, '/api/auth/code', { phone: USER }, { Origin: 'https://elsewhere.example.test' });
    expect(res.status).toBe(403);
  });

  it('places a signed-in real call to a listed company, then refuses the second as the free call used', async () => {
    const accounts = makeAccounts();
    const { origin, twilioFake, runner } = await start({ accounts, companies: [LISTED] });
    const session = sessionOf(await post(origin, '/api/auth/verify', { phone: USER, code: '424242' }));
    const anon = 'a1'.repeat(16);
    const first = await startCall(origin, { companyId: 'example-airline', reason: 'refund for a cancelled flight' }, `${session}; onhold_anon=${anon}`);
    expect(first.status).toBe(201);
    await settle();
    expect(twilioFake.creates).toEqual([{ callId: 'call-0', to: LISTED_TOLL_FREE, from: ASSISTANT, timeLimit: 2700 }]);
    // One live call per account, even from another browser.
    const other = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, `${session}; onhold_anon=${'9'.repeat(32)}`);
    expect(other.status).toBe(409);
    runner.endByUser('call-0', anon);
    await settle();
    const second = await startCall(origin, { companyId: 'example-airline', reason: 'another refund' }, `${session}; onhold_anon=${anon}`);
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ ok: false, refusal: { cap: 'free_call_used', resetsAt: null } });
    expect(twilioFake.creates).toHaveLength(1);
  });

  it('lets the reviewer place demo calls only', async () => {
    const { origin, twilioFake } = await start({ accounts: makeAccounts(), companies: [LISTED] });
    const session = sessionOf(await post(origin, '/api/auth/verify', { phone: REVIEWER, code: '73914625' }));
    expect(verify.sent).not.toContain(REVIEWER);
    const real = await startCall(origin, { companyId: 'example-airline', reason: 'refund' }, session);
    expect(real.status).toBe(403);
    expect(await real.json()).toEqual({ ok: false, error: 'demo_only' });
    expect((await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, session)).status).toBe(201);
    await settle();
    expect(twilioFake.creates.map((c) => c.to)).toEqual([DEMO_NUMBER]);
  });

  it("asks the user's answered phone for a 1, and joins them only on a 1", async () => {
    const { origin } = await start({ accounts: makeAccounts() });
    await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    await settle();
    const whisper = await postSigned(origin, '/twilio/calls/call-0/phone-whisper?dial=3', { CallSid: OTHER_SID, ParentCallSid: SID });
    expect(await whisper.text()).toContain('<Gather input="dtmf" numDigits="1" timeout="8" action="https://demo.example.test/twilio/calls/call-0/join-key?dial=3"');
    const wrong = await postSigned(origin, '/twilio/calls/call-0/join-key?dial=3', { CallSid: OTHER_SID, ParentCallSid: SID, Digits: '2' });
    expect(await wrong.text()).toContain('<Hangup/>');
    const one = await postSigned(origin, '/twilio/calls/call-0/join-key?dial=3', { CallSid: OTHER_SID, ParentCallSid: SID, Digits: '1' });
    expect(await one.text()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response/>');
  });
});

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

describe("the browser's Access_Token", () => {
  function payloadOf(token: string): Record<string, unknown> {
    return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;
  }

  it("gives a token for the browser's own identity only, and no secret", async () => {
    const { origin } = await start();
    const started = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    const cookie = (started.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const anonId = cookie.split('=')[1] ?? '';
    const res = await fetch(`${origin}/api/token`, { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const raw = await res.text();
    for (const secret of [KEY_SECRET, AUTH]) expect(raw).not.toContain(secret);
    const body = JSON.parse(raw) as { identity: string; token: string; expiresInSeconds: number };
    expect(body.identity).toBe(`user_${anonId}`);
    expect(body.expiresInSeconds).toBe(900);
    expect(payloadOf(body.token).grants).toEqual({ identity: `user_${anonId}`, voice: { incoming: { allow: true } } });
  });

  it('issues a new Anonymous_Id to a browser without one, and answers only GET', async () => {
    const { origin } = await start();
    const res = await fetch(`${origin}/api/token`);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^onhold_anon=[0-9a-f]{32}; /);
    const body = (await res.json()) as { identity: string };
    expect(body.identity).toBe(`user_${cookie.slice('onhold_anon='.length, 'onhold_anon='.length + 32)}`);
    expect((await fetch(`${origin}/api/token`, { method: 'POST' })).status).toBe(405);
  });
});

describe("the Browser_Leg's status callbacks", () => {
  it('note the leg by its own SID so the call can be priced', async () => {
    const { origin, twilioFake } = await placed();
    const leg = `CA${'5'.repeat(32)}`;
    const res = await postSigned(origin, '/twilio/calls/call-0/dial-status?dial=7', { CallSid: leg, ParentCallSid: SID, CallStatus: 'ringing' });
    expect(res.status).toBe(204);
    expect(twilioFake.browserLegs).toEqual([['call-0', leg]]);
  });
});

describe('Caps, rate limits and the Off_Switch on the start request (Req 10.2 to 10.4)', () => {
  it('refuses a start over the rate limit, naming it and when it resets, and places no call', async () => {
    const { origin, twilioFake } = await start({ limits: { startRate: new RateLimiter(1, () => 1_800_000_000_000) } });
    expect((await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' })).status).toBe(201);
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, refusal: { cap: 'rate_limit', resetsAt: 1_800_000_060_000 } });
    await settle();
    expect(twilioFake.creates).toHaveLength(1);
  });

  it('refuses every start while the Off_Switch is on', async () => {
    const { origin, twilioFake } = await start({ limits: { offSwitch: () => true } });
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, refusal: { cap: 'off_switch', resetsAt: null } });
    await settle();
    expect(twilioFake.creates).toEqual([]);
  });

  it('refuses a start a daily Cap would pass, naming the Cap and 00:00 UTC', async () => {
    const midnight = Date.UTC(2026, 11, 3);
    const { origin, twilioFake } = await start({
      limits: { caps: { check: async () => ({ cap: 'calls_per_ip_per_day', resetsAt: midnight }), started: async () => undefined, released: async () => undefined } },
    });
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, refusal: { cap: 'calls_per_ip_per_day', resetsAt: midnight } });
    await settle();
    expect(twilioFake.creates).toEqual([]);
  });

  it('counts an accepted start against the Caps of its Anonymous_Id and IP, with the demo call length', async () => {
    const counted: [string, CapSubject, number][] = [];
    const caps = { check: async () => null, started: async (callId: string, subject: CapSubject, minutes: number) => void counted.push([callId, subject, minutes]), released: async () => undefined };
    const { origin } = await start({ limits: { caps } });
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    const anonId = (res.headers.get('set-cookie') ?? '').slice('onhold_anon='.length, 'onhold_anon='.length + 32);
    expect(counted).toEqual([['call-0', { kind: 'demo', anonId, ip: '203.0.113.7' }, 4]]);
  });

  it('stops a call once a lowered cap is reached: 1 demo call a day per browser', async () => {
    const caps = new Caps(new MemoryCounterStore(Date.now), Date.now, { ...DEFAULT_CAPS, demoPerBrowserPerDay: 1 });
    const { origin, twilioFake, runner } = await start({ limits: { caps } });
    const cookie = `onhold_anon=${'c'.repeat(32)}`;
    expect((await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, cookie)).status).toBe(201);
    await settle();
    runner.endByUser('call-0', 'c'.repeat(32));
    await settle();
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, cookie);
    expect(res.status).toBe(429);
    const midnight = new Date();
    expect(await res.json()).toEqual({
      ok: false,
      refusal: { cap: 'calls_per_user_per_day', resetsAt: Date.UTC(midnight.getUTCFullYear(), midnight.getUTCMonth(), midnight.getUTCDate() + 1) },
    });
    expect(twilioFake.creates).toHaveLength(1);
  });

  it('turns calls off once the day\'s Twilio cost reaches the daily dollar limit', async () => {
    const caps = new Caps(new MemoryCounterStore(Date.now), Date.now, { ...DEFAULT_CAPS, dailyTwilioLimitUsd: 0.05 });
    const { origin, twilioFake } = await start({ limits: { caps } });
    await caps.addTwilioCost(Date.now(), 0.0499);
    expect((await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, `onhold_anon=${'d'.repeat(32)}`)).status).toBe(201);
    await caps.addTwilioCost(Date.now(), 0.0001);
    const res = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, `onhold_anon=${'e'.repeat(32)}`);
    expect(res.status).toBe(429);
    expect(((await res.json()) as { refusal: { cap: string } }).refusal.cap).toBe('daily_cost_limit');
    await settle();
    expect(twilioFake.creates).toHaveLength(1);
  });

  it('gives back the counted minutes when the engine refuses the start', async () => {
    const caps = new Caps(new MemoryCounterStore(Date.now), Date.now);
    const { origin } = await start({ limits: { caps } });
    const cookie = `onhold_anon=${'f'.repeat(32)}`;
    await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, cookie);
    expect(await caps.minutesToday()).toBe(4);
    // A second call from the same browser while the first is live: the engine refuses it.
    expect((await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' }, cookie)).status).toBe(409);
    expect(await caps.minutesToday()).toBe(4);
  });

  it('refuses the company list over its rate limit', async () => {
    const { origin } = await start({ limits: { apiRate: new RateLimiter(1, () => 1_800_000_000_000) } });
    expect((await fetch(`${origin}/api/companies`)).status).toBe(200);
    expect((await fetch(`${origin}/api/companies`)).status).toBe(429);
  });

  it('refuses a token over its rate limit', async () => {
    const { origin } = await start({ limits: { tokenRate: new RateLimiter(1, () => 1_800_000_000_000) } });
    expect((await fetch(`${origin}/api/token`)).status).toBe(200);
    const res = await fetch(`${origin}/api/token`);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate_limit', resetsAt: 1_800_000_060_000 });
  });

  it('refuses a signed webhook over the per-call limit', async () => {
    const { origin } = await start({ limits: { webhookRate: new RateLimiter(1, Date.now) } });
    await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    await settle();
    expect((await postSigned(origin, '/twilio/calls/call-0/status', answered)).status).toBe(204);
    expect((await postSigned(origin, '/twilio/calls/call-0/status', answered)).status).toBe(429);
  });
});

describe('the App_Socket (Req 4.6 to 4.8)', () => {
  function openApp(port: number, headers: Record<string, string>): WebSocket {
    return new WebSocket(`ws://127.0.0.1:${port}${APP_SOCKET_PATH}`, { headers });
  }

  it('refuses a page from another origin, or with no Anonymous_Id', async () => {
    const { port } = await start();
    for (const headers of [{ Origin: 'https://elsewhere.example.test', Cookie: `onhold_anon=${'a'.repeat(32)}` }, { Origin: TEST_BASE_URL }]) {
      const ws = openApp(port, headers);
      const status = await new Promise<number>((resolve) => ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0)));
      expect(status).toBe(403);
    }
  });

  it("sends a call's events only to the Anonymous_Id that started it, resumes after a seq, and ends the call", async () => {
    const { origin, port, runner } = await start();
    const started = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    const cookie = (started.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    await settle();
    const mine = openApp(port, { Origin: TEST_BASE_URL, Cookie: cookie });
    const theirs = openApp(port, { Origin: TEST_BASE_URL, Cookie: `onhold_anon=${'b'.repeat(32)}` });
    const got: { seq: number; type: string }[] = [];
    const theirsGot: unknown[] = [];
    mine.on('message', (data: Buffer) => got.push(JSON.parse(data.toString('utf8')) as { seq: number; type: string }));
    theirs.on('message', (data: Buffer) => theirsGot.push(data));
    await Promise.all([new Promise((r) => mine.on('open', r)), new Promise((r) => theirs.on('open', r))]);
    try {
      theirs.send(JSON.stringify({ type: 'resume', callId: 'call-0', afterSeq: -1 }));
      theirs.send(JSON.stringify({ type: 'end', callId: 'call-0' }));
      mine.send(JSON.stringify({ type: 'resume', callId: 'call-0', afterSeq: -1 }));
      await settle(80);
      expect(got.map((e) => [e.seq, e.type])).toEqual([[0, 'call_started']]);
      expect(runner.engineState.calls['call-0']?.phase).toBe('dialling');
      mine.send(JSON.stringify({ type: 'end', callId: 'call-0' }));
      await settle(80);
      expect(got.map((e) => e.type)).toEqual(['call_started', 'call_ended', 'summary']);
      expect(theirsGot).toEqual([]);
    } finally {
      mine.terminate();
      theirs.terminate();
    }
  });
});

describe('Take over and hand back (1 Dec 2026)', () => {
  function openApp(port: number, cookie: string): WebSocket {
    return new WebSocket(`ws://127.0.0.1:${port}${APP_SOCKET_PATH}`, { headers: { Origin: TEST_BASE_URL, Cookie: cookie } });
  }

  it('takes the line only for the page that started the call, and the Dial’s end after a hand-back is answered by listening again', async () => {
    const { origin, port, runner, twilioFake } = await start();
    const started = await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' });
    const cookie = (started.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    await settle();
    await postSigned(origin, '/twilio/calls/call-0/status', answered);
    const mine = openApp(port, cookie);
    const theirs = openApp(port, `onhold_anon=${'b'.repeat(32)}`);
    await Promise.all([new Promise((r) => mine.on('open', r)), new Promise((r) => theirs.on('open', r))]);
    try {
      theirs.send(JSON.stringify({ type: 'take_over', callId: 'call-0' }));
      await settle(60);
      expect(runner.engineState.calls['call-0']?.phase).toBe('menu');

      mine.send(JSON.stringify({ type: 'take_over', callId: 'call-0' }));
      await settle(60);
      const call = runner.engineState.calls['call-0'];
      expect(call?.phase).toBe('taking_over');
      const dial = call?.dialId ?? -1;
      // The user's browser answers: bridged as a take-over, not a join.
      await postSigned(origin, `/twilio/calls/call-0/whisper?dial=${dial}`, { CallSid: OTHER_SID, ParentCallSid: SID });
      expect(runner.engineState.calls['call-0']?.phase).toBe('taken_over');

      theirs.send(JSON.stringify({ type: 'hand_back', callId: 'call-0' }));
      await settle(60);
      expect(twilioFake.drops).toEqual([]);
      mine.send(JSON.stringify({ type: 'hand_back', callId: 'call-0' }));
      await settle(60);
      expect(twilioFake.drops).toEqual([['call-0', dial]]);

      // The leg's own completed callback changes nothing; the Dial's end does.
      await postSigned(origin, `/twilio/calls/call-0/dial-status?dial=${dial}`, { CallSid: OTHER_SID, ParentCallSid: SID, CallStatus: 'completed' });
      expect(runner.engineState.calls['call-0']?.phase).toBe('handing_back');
      const done = await postSigned(origin, `/twilio/calls/call-0/dial-done?dial=${dial}`, { CallSid: SID, DialCallStatus: 'completed' });
      expect(done.status).toBe(200);
      expect(runner.engineState.calls['call-0']?.phase).toBe('hold');
      expect(twilioFake.relistens).toEqual(['call-0']);
    } finally {
      mine.terminate();
      theirs.terminate();
    }
  });
});

describe('the web build on the same origin', () => {
  function webDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'on-hold-web-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>On Hold</title>');
    writeFileSync(join(dir, 'assets', 'app-1234.js'), 'console.log(1)');
    return dir;
  }

  it('serves its files, and index.html for an app route', async () => {
    const { origin } = await start({ webDir: webDir() });
    const home = await fetch(`${origin}/`);
    expect(home.headers.get('content-type')).toContain('text/html');
    expect(await home.text()).toContain('On Hold');
    expect(await (await fetch(`${origin}/call`)).text()).toContain('On Hold');
    const asset = await fetch(`${origin}/assets/app-1234.js`);
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${origin}/assets/missing.js`)).status).toBe(404);
  });

  it('never serves a file outside the build', async () => {
    const { port } = await start({ webDir: webDir() });
    // Sent as is: fetch would resolve the dots before sending.
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/..%2f..%2f..%2fetc%2fhosts' }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(404);
  });

  it('serves the Digital Asset Links file the Android app checks, as JSON', async () => {
    // The Android app is a trusted web activity of this site (1 Dec 2026); Android
    // verifies it against /.well-known/assetlinks.json, copied from apps/web/public.
    const dir = webDir();
    mkdirSync(join(dir, '.well-known'));
    const source = new URL('../../web/public/.well-known/assetlinks.json', import.meta.url);
    writeFileSync(join(dir, '.well-known', 'assetlinks.json'), readFileSync(source, 'utf8'));
    const { origin } = await start({ webDir: dir });
    const res = await fetch(`${origin}/.well-known/assetlinks.json`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const links = (await res.json()) as { target: { package_name: string; sha256_cert_fingerprints: string[] } }[];
    expect(links[0]?.target.package_name).toBe('site.hammerlimbo.onhold');
    expect(links[0]?.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it('keeps the API and Twilio routes ahead of the web build', async () => {
    const { origin } = await start({ webDir: webDir() });
    expect((await fetch(`${origin}/api/nothing`)).status).toBe(404);
    expect((await fetch(`${origin}/api/token`)).status).toBe(200);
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

describe("the live-call count for the deployed host's update script", () => {
  it('counts live calls for a request inside the container, and is not found through the proxy', async () => {
    const { origin } = await start();
    const count = async (headers: Record<string, string> = {}): Promise<[number, unknown]> => {
      const res = await fetch(`${origin}${LIVE_CALLS_PATH}`, { headers });
      return [res.status, res.status === 200 ? await res.json() : null];
    };
    expect(await count()).toEqual([200, { live: 0 }]);
    expect((await startCall(origin, { companyId: 'demo-helpline', reason: 'refund' })).status).toBe(201);
    expect(await count()).toEqual([200, { live: 1 }]);
    // The proxy always adds X-Forwarded-For: the count is never served through it.
    expect((await count({ 'X-Forwarded-For': '203.0.113.9' }))[0]).toBe(404);
    expect((await count({ 'CF-Connecting-IP': '203.0.113.9' }))[0]).toBe(404);
    expect((await fetch(`${origin}${LIVE_CALLS_PATH}`, { method: 'POST' })).status).toBe(404);
  });

  it('places and ends a test call from this laptop during a test run only, never through the tunnel', async () => {
    const post = (origin: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${origin}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const off = await start({ companies: [LISTED] });
    expect((await post(off.origin, TEST_CALL_PATH, { companyId: 'example-airline', reason: 'A refund' })).status).toBe(404);
    server?.close();
    const { origin } = await start({ companies: [LISTED], testCalls: true });
    expect((await post(origin, TEST_CALL_PATH, { companyId: 'example-airline', reason: 'A refund' }, { 'CF-Connecting-IP': '203.0.113.9' })).status).toBe(404);
    const placed = await post(origin, TEST_CALL_PATH, { companyId: 'example-airline', reason: 'A refund' });
    expect(placed.status).toBe(201);
    const { callId } = (await placed.json()) as { callId: string };
    expect((await post(origin, `${TEST_CALL_PATH}/end`, { callId })).status).toBe(200);
  });

  it("gives a laptop test call to the browser's Anonymous_Id it names, so that browser follows it as its own call", async () => {
    const post = (origin: string, path: string, body: unknown) =>
      fetch(`${origin}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const { origin } = await start({ companies: [LISTED], testCalls: true });
    const anonId = 'ab'.repeat(16);
    const first = await post(origin, TEST_CALL_PATH, { companyId: 'example-airline', reason: 'A refund', anonId });
    expect(first.status).toBe(201);
    // The same browser already has a live call; the laptop's own id does not.
    expect((await post(origin, TEST_CALL_PATH, { companyId: 'example-airline', reason: 'A refund', anonId })).status).toBe(409);
    expect((await post(origin, TEST_CALL_PATH, { companyId: 'example-airline', reason: 'A refund', anonId: 'not-an-id' })).status).toBe(201);
  });

  it('takes only a loopback address with no proxy header as a request from inside', () => {
    const req = (remoteAddress: string, headers: Record<string, string> = {}) => ({ headers, socket: { remoteAddress } }) as never;
    expect(isLocalRequest(req('127.0.0.1'))).toBe(true);
    expect(isLocalRequest(req('::1'))).toBe(true);
    // The proxy reaches the server from its own address on the private network.
    expect(isLocalRequest(req('172.18.0.3'))).toBe(false);
    expect(isLocalRequest(req('127.0.0.1', { forwarded: 'for=203.0.113.9' }))).toBe(false);
  });
});
