// The Call_Engine's HTTP and WebSocket edge (call-engine Req 4.1, 4.4, 4.5,
// 5.1, 5.2, 8.6): the start request, the browser's Access_Token, Twilio's
// webhooks for a Live_Call, and the Listen_Stream's media WebSocket. Every
// Twilio request is checked against X-Twilio-Signature first; a bad or
// missing one gets 403 (or the socket is closed) and nothing in it is acted on.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebSocket } from 'ws';
import type { Logger } from '../log.ts';
import { isValidTwilioSignature } from '../providers/twilio.ts';
import { browserIdentity } from './reduce.ts';
import type { CallRunner } from './runner.ts';
import { checkStartRequest } from './start-request.ts';
import type { AfterClip, CallLegStatus } from './state.ts';
import { dialTwiml, emptyTwiml, hangUpTwiml, waitTwiml, type EngineUrls } from './twiml.ts';

export const MEDIA_PATH = '/twilio/media';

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
  };
}

// The webhook side of the Twilio control (providers/twilio.ts TwilioCallControl).
export interface WebhookControl {
  hasCall(callId: string, sid: string): boolean;
  answerWebhook(callId: string, handle: () => void): string | null;
  takeAfterClip(callId: string, clipId: number): AfterClip | null;
  stopped(callId: string): Promise<void>;
  // The Browser_Leg's own SID, from its status callbacks, so it can be priced.
  noteBrowserLeg(callId: string, sid: string): void;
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

// Handles /api/calls, /api/token and /twilio/calls/...; returns false for any other path.
export async function handleEngine(
  deps: EngineHttpDeps,
  req: IncomingMessage,
  res: ServerResponse,
  body: () => Promise<string | null>,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api/calls') {
    if (req.method !== 'POST') return (json(res, 405, { error: 'method_not_allowed' }), true);
    await startCall(deps, req, res, body);
    return true;
  }
  if (url.pathname === '/api/token') {
    if (req.method !== 'GET') return (json(res, 405, { error: 'method_not_allowed' }), true);
    // Only the identity of this browser's own Anonymous_Id: the Browser_Leg of
    // a call it started rings there and nowhere else.
    const identity = browserIdentity(deps.anonymousId(req, res));
    json(res, 200, { identity, ...deps.accessToken(identity) });
    return true;
  }
  const match = /^\/twilio\/calls\/([^/]+)\/(status|stream|clip-done|dial-status|dial-done|whisper)$/.exec(url.pathname);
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
  twilioWebhook(deps, res, callId, route, url.searchParams, params);
  return true;
}

async function startCall(deps: EngineHttpDeps, req: IncomingMessage, res: ServerResponse, body: () => Promise<string | null>): Promise<void> {
  const anonId = deps.anonymousId(req, res);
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
  const outcome = deps.runner.start({ callId: deps.newCallId(), anonId, companyId: check.companyId, reason: check.reason });
  if (outcome.ok) return json(res, 201, { ok: true, callId: outcome.callId });
  json(res, outcome.reason === 'not_on_allow_list' ? 403 : 409, { ok: false, refusal: { reason: outcome.reason } });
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
      if (then?.kind === 'hang_up') return xml(res, hangUpTwiml());
      return xml(res, waitTwiml());
    }
    case 'dial-status': {
      const status = legStatus(params.CallStatus);
      if (params.ParentCallSid !== undefined && params.CallSid !== undefined) control.noteBrowserLeg(callId, params.CallSid);
      // `in-progress` comes through the whisper URL, before the bridge.
      if (status !== null && status !== 'in-progress') runner.browserLeg(callId, id, status);
      return reply(res, 204, '', 'text/plain');
    }
    case 'dial-done': {
      const status = legStatus(params.DialCallStatus === 'answered' ? 'completed' : params.DialCallStatus);
      const twiml = control.answerWebhook(callId, () => {
        if (status !== null) runner.browserLeg(callId, id, status);
      });
      return xml(res, twiml ?? hangUpTwiml());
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
      if (payload !== undefined && (message.media?.track ?? 'inbound') === 'inbound') {
        frames += 1;
        deps.runner.media(callId, payload);
      }
    } else if (message.event === 'stop') {
      ended();
    }
  });
  ws.on('close', ended);
}
