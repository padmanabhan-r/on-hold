// The Call_Engine's HTTP and WebSocket edge (call-engine Req 4.1, 4.4, 4.5,
// 5.1, 5.2, 8.6, 10.2 to 10.4): the start request with its Caps, rate limit
// and Off_Switch, the browser's Access_Token, Twilio's webhooks for a
// Live_Call, and the Listen_Stream's media WebSocket. Every Twilio request is
// checked against X-Twilio-Signature first; a bad or missing one gets 403 (or
// the socket is closed) and nothing in it is acted on.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AnyStartCap, DialRule, ListedCompany } from '@on-hold/protocol';
import { typedNumberOf } from './allow-list.ts';
import { checkTypedNumber } from './dial-rules.ts';
import { handleAccounts, type AccountsHttpDeps } from '../accounts/http.ts';
import type { WebSocket } from 'ws';
import type { Caps, CapSubject } from '../limits/caps.ts';
import type { RateLimiter } from '../limits/rate-limit.ts';
import type { Logger } from '../log.ts';
import { isValidTwilioSignature } from '../providers/twilio.ts';
import type { EventLog } from './event-log.ts';
import { browserIdentity } from './reduce.ts';
import type { CallRunner } from './runner.ts';
import type { AgentBridges, BridgeSocket } from './agent-bridge.ts';
import { checkStartRequest } from './start-request.ts';
import { callLengthCapMs, DEMO_COMPANY, type AfterClip, type CallLegStatus } from './state.ts';
import { dialTwiml, emptyTwiml, hangUpTwiml, phoneDialTwiml, phoneWhisperTwiml, waitTwiml, type EngineUrls } from './twiml.ts';

export const MEDIA_PATH = '/twilio/media';
export const APP_SOCKET_PATH = '/api/socket';

export function engineUrls(publicBaseUrl: string): EngineUrls & { status: (callId: string) => string } {
  const base = `${publicBaseUrl}/twilio/calls`;
  return {
    mediaWss: `${publicBaseUrl.replace(/^https:/, 'wss:')}${MEDIA_PATH}`,
    status: (callId) => `${base}/${callId}/status`,
    streamStatus: (callId) => `${base}/${callId}/stream`,
    clipDone: (callId, clipId) => `${base}/${callId}/clip-done?clip=${clipId}`,
    dialStatus: (callId, dialId) => `${base}/${callId}/dial-status?dial=${dialId}`,
    dialDone: (callId, dialId) => `${base}/${callId}/dial-done?dial=${dialId}`,
    whisper: (callId, dialId) => `${base}/${callId}/whisper?dial=${dialId}`,
    phoneWhisper: (callId, dialId) => `${base}/${callId}/phone-whisper?dial=${dialId}`,
    joinKey: (callId, dialId) => `${base}/${callId}/join-key?dial=${dialId}`,
    agentDone: (callId) => `${base}/${callId}/agent-done`,
  };
}

// The webhook side of the Twilio control (providers/twilio.ts TwilioCallControl).
export interface WebhookControl {
  hasCall(callId: string, sid: string): boolean;
  answerWebhook(callId: string, handle: () => void): string | null;
  takeAfterClip(callId: string, clipId: number): AfterClip | null;
  stopped(callId: string): Promise<void>;
  // The Browser_Leg's own SID, from its status callbacks, so it can be priced.
  noteBrowserLeg(callId: string, sid: string, dialId?: number): void;
}

export interface EngineHttpDeps {
  readonly runner: CallRunner;
  readonly control: WebhookControl;
  readonly authToken: string;
  readonly publicBaseUrl: string;
  readonly log: Logger;
  readonly newCallId: () => string;
  // The Anonymous_Id of the browser, issuing a new one in a cookie if it has none.
  readonly anonymousId: (req: IncomingMessage, res: ServerResponse) => string;
  // A signed Access_Token for a Browser_Leg identity (Req 8.6; access-token.ts).
  readonly accessToken: (identity: string) => { readonly token: string; readonly expiresInSeconds: number };
  readonly limits: EngineLimits;
  // The App_Socket (app-socket.ts): each page's Call_Events, from the origins allowed to open it.
  readonly events: Pick<EventLog, 'since' | 'subscribe' | 'subscribeAudio'>;
  readonly allowedOrigins: readonly string[];
  // The phone ring (task 15): the Assistant_Line as caller ID and the "press 1" clip; null until sign-in is set up.
  readonly phoneJoin: { readonly callerId: string; readonly promptUrl: string } | null;
  // Sign-in (task 15); null until SESSION_SECRET is set, and then real helplines can't be called.
  readonly accounts: AccountsHttpDeps | null;
  // The company list (allow-list.ts): a typed number's Company_Id, and what the screens may show.
  readonly companies: {
    readonly byNumber: (number: string) => string | null;
    readonly listed: () => readonly ListedCompany[];
  };
  // The voice-assistant agent's bridge (agent-bridge.ts); unset when the agent is off.
  readonly agentBridge?: { readonly bridges: AgentBridges; readonly openAgent: (signedUrl: string) => BridgeSocket };
}

// The Caps, rate limits and Off_Switch (Req 10.2 to 10.4; limits/).
export interface EngineLimits {
  readonly offSwitch: () => boolean;
  readonly caps: Pick<Caps, 'check' | 'started' | 'released'>;
  readonly apiRate: Pick<RateLimiter, 'hit'>; // per IP: the company list and App_Socket upgrades
  readonly startRate: Pick<RateLimiter, 'hit'>; // per IP
  readonly tokenRate: Pick<RateLimiter, 'hit'>; // per IP
  readonly webhookRate: Pick<RateLimiter, 'hit'>; // per call, after the signature check
  readonly clientIp: (req: IncomingMessage) => string;
}

const LEG_STATUSES: readonly CallLegStatus[] = ['ringing', 'in-progress', 'completed', 'busy', 'failed', 'no-answer', 'canceled'];
const CALL_ID = /^[a-z0-9-]{1,64}$/;

function legStatus(value: string | undefined): CallLegStatus | null {
  return LEG_STATUSES.find((s) => s === value) ?? null;
}

function reply(res: ServerResponse, status: number, body: string, type: string): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const json = (res: ServerResponse, status: number, value: unknown): void => reply(res, status, JSON.stringify(value), 'application/json; charset=utf-8');
const xml = (res: ServerResponse, body: string): void => reply(res, 200, body, 'text/xml; charset=utf-8');

// Handles /api/calls, /api/companies, /api/token and /twilio/calls/...; returns false for any other path.
export async function handleEngine(
  deps: EngineHttpDeps,
  req: IncomingMessage,
  res: ServerResponse,
  body: () => Promise<string | null>,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (deps.accounts !== null && (await handleAccounts(deps.accounts, req, res, body))) return true;
  if (url.pathname === '/api/calls') {
    if (req.method !== 'POST') return (json(res, 405, { error: 'method_not_allowed' }), true);
    await startCall(deps, req, res, body);
    return true;
  }
  if (url.pathname === '/api/companies') {
    if (req.method !== 'GET') return (json(res, 405, { error: 'method_not_allowed' }), true);
    const rate = deps.limits.apiRate.hit(deps.limits.clientIp(req));
    if (!rate.ok) return (json(res, 429, { error: 'rate_limit', resetsAt: rate.resetsAt }), true);
    json(res, 200, { companies: deps.companies.listed() });
    return true;
  }
  if (url.pathname === '/api/token') {
    if (req.method !== 'GET') return (json(res, 405, { error: 'method_not_allowed' }), true);
    const rate = deps.limits.tokenRate.hit(deps.limits.clientIp(req));
    if (!rate.ok) return (json(res, 429, { error: 'rate_limit', resetsAt: rate.resetsAt }), true);
    // Only the identity of this browser's own Anonymous_Id: the Browser_Leg of
    // a call it started rings there and nowhere else.
    const identity = browserIdentity(deps.anonymousId(req, res));
    json(res, 200, { identity, ...deps.accessToken(identity) });
    return true;
  }
  const match = /^\/twilio\/calls\/([^/]+)\/(status|stream|clip-done|dial-status|dial-done|whisper|phone-whisper|join-key|agent-done)$/.exec(url.pathname);
  if (match === null) return false;
  if (req.method !== 'POST') return (reply(res, 405, '', 'text/plain'), true);
  const raw = await body();
  if (raw === null) return (reply(res, 413, 'too large', 'text/plain'), true);
  const params = Object.fromEntries(new URLSearchParams(raw));
  const signature = req.headers['x-twilio-signature'];
  if (!isValidTwilioSignature(deps.authToken, typeof signature === 'string' ? signature : undefined, `${deps.publicBaseUrl}${req.url ?? ''}`, params)) {
    deps.log.warn('refused a webhook with a bad or missing X-Twilio-Signature', { path: url.pathname });
    reply(res, 403, 'forbidden', 'text/plain');
    return true;
  }
  const [, callId = '', route = ''] = match;
  if (!CALL_ID.test(callId)) return (reply(res, 404, 'not found', 'text/plain'), true);
  if (!deps.limits.webhookRate.hit(callId).ok) {
    deps.log.warn('refused a webhook over the rate limit', { route });
    return (reply(res, 429, 'too many requests', 'text/plain'), true);
  }
  twilioWebhook(deps, res, callId, route, url.searchParams, params);
  return true;
}

function refuse(res: ServerResponse, status: number, cap: AnyStartCap, resetsAt: number | null): void {
  json(res, status, { ok: false, refusal: { cap, resetsAt } });
}

// A number the dial rules refuse, or one that is not on the list (task 12).
function refuseNumber(res: ServerResponse, rule: DialRule): void {
  json(res, 403, { ok: false, dialRule: rule });
}

async function startCall(deps: EngineHttpDeps, req: IncomingMessage, res: ServerResponse, body: () => Promise<string | null>): Promise<void> {
  const anonId = deps.anonymousId(req, res);
  const ip = deps.limits.clientIp(req);
  const rate = deps.limits.startRate.hit(ip);
  if (!rate.ok) return refuse(res, 429, 'rate_limit', rate.resetsAt);
  if (deps.limits.offSwitch()) return refuse(res, 503, 'off_switch', null);
  const raw = await body();
  if (raw === null) return json(res, 413, { error: 'too_large' });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json(res, 400, { error: 'invalid_request', field: '$' });
  }
  const check = checkStartRequest(parsed);
  if (!check.ok) return json(res, 400, { error: 'invalid_request', field: check.field });
  let companyId: string;
  if (check.target.kind === 'number') {
    // A typed number: the dial rules and toll-free only. A listed company's
    // number calls that company; any other toll-free number is called as itself.
    const typed = checkTypedNumber(check.target.text);
    if (!typed.ok) return refuseNumber(res, typed.rule);
    const found = deps.companies.byNumber(typed.number);
    if (found === null) return refuseNumber(res, 'not_on_list');
    companyId = found;
  } else companyId = check.target.companyId;
  if (!deps.companies.listed().some((c) => c.id === companyId) && typedNumberOf(companyId) === null)
    return json(res, 403, { ok: false, error: 'not_on_allow_list' });
  const account = deps.accounts === null ? null : await deps.accounts.accounts.current(req);
  const demo = companyId === DEMO_COMPANY;
  // Real helplines need an account; the demo needs none (product.md). The
  // reviewer's account may place demo calls only (task 15).
  if (!demo && (account === null || deps.accounts === null)) return json(res, 401, { ok: false, error: 'sign_in_required' });
  if (!demo && account !== null && deps.accounts?.accounts.isReviewer(account) === true) return json(res, 403, { ok: false, error: 'demo_only' });
  // The Caps (task 13): counted before the call is placed, given back if the engine refuses it.
  const owner = account !== null && deps.accounts?.accounts.isOwner(account) === true;
  const subject: CapSubject = owner
    ? { kind: 'owner', accountId: account.accountId }
    : demo || account === null
      ? { kind: 'demo', anonId, ip }
      : { kind: 'real', accountId: account.accountId, exempt: false };
  const minutes = Math.ceil(callLengthCapMs(companyId) / 60_000);
  const capped = await deps.limits.caps.check(subject, minutes);
  if (capped !== null) return refuse(res, capped.cap === 'off_switch' ? 503 : 429, capped.cap, capped.resetsAt);
  const callId = deps.newCallId();
  await deps.limits.caps.started(callId, subject, minutes);
  // A real call rings the user the way they chose; the demo rings the browser.
  const outcome = deps.runner.start({
    callId,
    anonId,
    companyId,
    reason: check.reason,
    accountNumber: check.account,
    accountId: account?.accountId ?? null,
    joinBy: demo || account === null ? 'browser' : account.joinBy,
  });
  if (outcome.ok) return json(res, 201, { ok: true, callId: outcome.callId });
  await deps.limits.caps.released(callId);
  switch (outcome.reason) {
    case 'not_on_allow_list':
      return json(res, 403, { ok: false, error: 'not_on_allow_list' });
    case 'dial_rule':
      return refuseNumber(res, outcome.rule ?? 'not_on_list');
    case 'one_call_per_user':
    case 'company_concurrency':
      // Lifts when a live call ends, so no reset time.
      return refuse(res, 409, outcome.reason, null);
    case 'duplicate_call_id':
      return json(res, 409, { ok: false, error: 'duplicate_call_id' });
  }
}

function twilioWebhook(deps: EngineHttpDeps, res: ServerResponse, callId: string, route: string, query: URLSearchParams, params: Record<string, string>): void {
  const { runner, control } = deps;
  // Twilio's callbacks carry the call's SID; one that isn't this call's is ignored.
  const parentSid = params.ParentCallSid ?? params.CallSid ?? '';
  if (!control.hasCall(callId, parentSid) && !control.hasCall(callId, params.CallSid ?? '')) {
    deps.log.warn('a webhook for a call this server did not place', { route });
    return route === 'status' || route === 'stream' || route === 'dial-status' ? reply(res, 204, '', 'text/plain') : xml(res, hangUpTwiml());
  }
  const id = Number(query.get('clip') ?? query.get('dial') ?? NaN);
  switch (route) {
    case 'status': {
      const status = legStatus(params.CallStatus);
      if (status !== null) runner.callStatus(callId, status);
      return reply(res, 204, '', 'text/plain');
    }
    case 'stream':
      deps.log.info('listen stream', { callId, event: params.StreamEvent ?? '' });
      return reply(res, 204, '', 'text/plain');
    case 'clip-done': {
      const then = control.takeAfterClip(callId, id);
      const twiml = control.answerWebhook(callId, () => runner.clipFinished(callId, id));
      if (twiml !== null) return xml(res, twiml);
      if (then?.kind === 'dial') return xml(res, dialTwiml(engineUrls(deps.publicBaseUrl), callId, then.dialId, then.identity));
      if (then?.kind === 'dial_phone') {
        if (deps.phoneJoin !== null) return xml(res, phoneDialTwiml(engineUrls(deps.publicBaseUrl), callId, then.dialId, then.to, deps.phoneJoin.callerId));
        deps.log.warn('a phone ring with no phone join set up', { callId });
      }
      if (then?.kind === 'hang_up') return xml(res, hangUpTwiml());
      return xml(res, waitTwiml());
    }
    case 'dial-status': {
      const status = legStatus(params.CallStatus);
      if (params.ParentCallSid !== undefined && params.CallSid !== undefined) control.noteBrowserLeg(callId, params.CallSid, id);
      // `in-progress` comes through the whisper URL, before the bridge.
      if (status !== null && status !== 'in-progress') runner.browserLeg(callId, id, status);
      return reply(res, 204, '', 'text/plain');
    }
    case 'dial-done': {
      const status = legStatus(params.DialCallStatus === 'answered' ? 'completed' : params.DialCallStatus);
      const twiml = control.answerWebhook(callId, () => {
        // The Dial is over: a hand-back's reply is the call listening again.
        if (status !== null) runner.browserLeg(callId, id, status, 'action');
      });
      return xml(res, twiml ?? hangUpTwiml());
    }
    case 'agent-done': {
      // The voice-assistant agent's stream ended on its own: the call waits again.
      const twiml = control.answerWebhook(callId, () => runner.agentEnded(callId));
      return xml(res, twiml ?? waitTwiml());
    }
    case 'phone-whisper': {
      // The user's phone answered: ask for a 1 before anything is bridged.
      if (deps.phoneJoin === null) return xml(res, hangUpTwiml());
      return xml(res, phoneWhisperTwiml(engineUrls(deps.publicBaseUrl), callId, id, deps.phoneJoin.promptUrl));
    }
    case 'join-key': {
      // Anything but a 1 hangs the user's leg up; the Dial then ends and the Join_Window decides.
      if (params.Digits !== '1') return xml(res, hangUpTwiml());
      runner.browserLeg(callId, id, 'in-progress');
      control
        .stopped(callId)
        .catch((error: unknown) => deps.log.warn('stream stop before the bridge failed', { callId, error: String(error) }))
        .finally(() => xml(res, emptyTwiml()));
      return;
    }
    case 'whisper': {
      // The user's browser answered: stop listening before the two are bridged (Req 8.8).
      runner.browserLeg(callId, id, 'in-progress');
      control
        .stopped(callId)
        .catch((error: unknown) => deps.log.warn('stream stop before the bridge failed', { callId, error: String(error) }))
        .finally(() => xml(res, emptyTwiml()));
      return;
    }
  }
  reply(res, 404, 'not found', 'text/plain');
}

interface MediaMessage {
  readonly event?: string;
  readonly start?: { readonly callSid?: string; readonly customParameters?: Readonly<Record<string, string>> };
  readonly media?: { readonly payload?: string; readonly track?: string };
}

// One Listen_Stream. The upgrade was signature-checked before this runs.
export function handleMediaSocket(deps: EngineHttpDeps, ws: WebSocket): void {
  let callId: string | null = null;
  let frames = 0;
  const ended = (): void => {
    if (callId === null) return;
    deps.log.info('listen stream ended', { callId, mediaMessages: frames });
    deps.runner.streamStopped(callId);
    callId = null;
  };
  ws.on('message', (data: Buffer) => {
    let message: MediaMessage;
    try {
      message = JSON.parse(data.toString('utf8')) as MediaMessage;
    } catch {
      return;
    }
    if (message.event === 'start') {
      const id = message.start?.customParameters?.callId ?? '';
      if (callId !== null || !CALL_ID.test(id) || !deps.control.hasCall(id, message.start?.callSid ?? '')) {
        deps.log.warn('closed a media stream that is not a live call of this server');
        ws.close(1008, 'not a live call');
        return;
      }
      callId = id;
      deps.runner.streamStarted(id);
    } else if (message.event === 'media' && callId !== null) {
      const payload = message.media?.payload;
      const track = message.media?.track ?? 'inbound';
      if (payload !== undefined && track === 'inbound') {
        frames += 1;
        deps.runner.media(callId, payload);
      } else if (payload !== undefined && track === 'outbound') {
        // What the call plays to the company: heard by Listen in, never by STT.
        deps.runner.outboundMedia(callId, payload);
      }
    } else if (message.event === 'stop') {
      ended();
    }
  });
  ws.on('close', ended);
}
