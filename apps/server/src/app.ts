// The one HTTP server (call-engine Req 4.1): the Call_Engine's start request,
// token, webhooks, media WebSocket and App_Socket, the demo helpline's Twilio
// webhooks and its clips, the recording WebSocket for the hand-run demo call,
// and the web app's live build, so the page and its calls share one origin.
// Every Twilio webhook and stream handshake has its X-Twilio-Signature checked
// against TWILIO_AUTH_TOKEN and the public URL first; a failure gets 403 and
// nothing in the request is acted on (Req 4.4, 4.5).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import type { SimulatedAgent } from './demo-helpline/agent.ts';
import { HOLD_FILE, type ClipStore } from './demo-helpline/clips.ts';
import { helplineWebhook } from './demo-helpline/routes.ts';
import type { HelplineContext } from './demo-helpline/twiml.ts';
import type { Logger } from './log.ts';
import { isValidStreamSignature, isValidTwilioSignature } from './providers/twilio.ts';
import { recordStream } from './recorder/stream-recorder.ts';
import { handleAppSocket } from './calls/app-socket.ts';
import { APP_SOCKET_PATH, handleEngine, handleMediaSocket, MEDIA_PATH, type EngineHttpDeps } from './calls/http.ts';
import { AGENT_STREAM_PATH, handleAgentSocket, type BridgeSocket } from './calls/agent-bridge.ts';
import { readAnonymousId } from './calls/identity.ts';
import { ONCE_CLIP_PATH, type OnceClips } from './calls/once-clips.ts';
import { isLive } from './calls/state.ts';

export const RECORDER_PATH = '/recorder/stream';
// How many calls are live, for the deployed host's update script
// (infra/scripts/update-server.ts), which restarts the server only when none is.
export const LIVE_CALLS_PATH = '/internal/live-calls';
// Test calls placed from this laptop during a Real_Call_Run (never on the
// deployed server, which never sets REAL_CALL_RUN): POST {companyId, reason}
// starts one, POST {callId} to /end ends it. Loopback only, never through the
// tunnel, and every call goes through the run's spend gate.
export const TEST_CALL_PATH = '/internal/test-call';
export const TEST_CALL_ANON_ID = 'test-run';
// A laptop test call may belong to a browser's Anonymous_Id instead, so the app
// page on this laptop can follow it (and listen in) as the caller does.
const TEST_CALL_OWNER = /^[0-9a-f]{32}$/;
function testCallOwner(body: Record<string, unknown>): string {
  const id = body['anonId'];
  return typeof id === 'string' && TEST_CALL_OWNER.test(id) ? id : TEST_CALL_ANON_ID;
}
const MAX_BODY_BYTES = 64 * 1024;

export interface AppDeps {
  readonly authToken: string;
  readonly publicBaseUrl: string;
  readonly clips: ClipStore;
  // The caller's Account_Number said to a menu, kept in memory for one call (safety.md).
  readonly onceClips?: OnceClips;
  readonly agent: SimulatedAgent;
  // How long the queue message and the hold track play (see routes.ts).
  readonly agentGreetingDelayMs: number;
  readonly log: Logger;
  readonly now: () => number;
  // An answered demo call, by SID and caller ID (see routes.ts).
  readonly onAnswer: (callSid: string, from: string) => void;
  // Hands a demo call to Morgan's ElevenLabs agent after the hold (routes.ts);
  // unset, the helpline's own Gather loop answers.
  readonly connectAgent?: ((from: string, to: string) => Promise<string | null>) | null;
  // Whether a call SID is in the run ledger; only those streams are recorded.
  readonly isRunCall: (sid: string) => boolean;
  readonly recordingsDir?: string;
  // The Call_Engine's routes; absent in the helpline's own tests.
  readonly engine?: EngineHttpDeps;
  // The web app's built files (apps/web/dist-live), served for any other GET; null serves none.
  readonly webDir?: string | null;
  // A rate limit on every request, per IP address (task 13), before any route runs.
  readonly requestRate?: { readonly limiter: { hit(key: string): { readonly ok: boolean } }; readonly clientIp: (req: IncomingMessage) => string };
  // Test calls from this laptop (TEST_CALL_PATH); only during a Real_Call_Run.
  readonly testCalls?: boolean;
}

const WEB_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

// One file of the web build, or index.html for an app route such as /call.
function serveWeb(webDir: string, pathname: string, req: IncomingMessage, res: ServerResponse): void {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return send(res, 400, 'bad path');
  }
  const file = normalize(join(webDir, path === '/' ? 'index.html' : path));
  if (!file.startsWith(webDir + sep)) return send(res, 404, 'not found');
  const found = existsSync(file) && statSync(file).isFile() ? file : extname(path) === '' ? join(webDir, 'index.html') : null;
  if (found === null || !existsSync(found)) return send(res, 404, 'not found');
  const immutable = found.includes(`${sep}assets${sep}`);
  res.writeHead(200, {
    'Content-Type': WEB_TYPES[extname(found)] ?? 'application/octet-stream',
    'Content-Length': statSync(found).size,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(found).pipe(res);
}

export function helplineContext(publicBaseUrl: string, clips: ClipStore, agentHandOff = false): HelplineContext {
  return {
    agentHandOff,
    // The hold track keeps one file name, so its URL carries a hash of its
    // bytes: Twilio's media cache keeps a file as long as its cache headers
    // allow, and a changed track gets a new URL. The server ignores the query.
    // https://www.twilio.com/docs/voice/twiml/play#hints
    clipUrl: (file) => {
      const version = file === HOLD_FILE ? clips.holdVersion() : null;
      return `${publicBaseUrl}/clips/${file}${version === null ? '' : `?v=${version}`}`;
    },
    clipFile: (text, voice) => clips.fileName(text, voice),
    routeUrl: (path, query) => {
      const search = query === undefined ? '' : `?${new URLSearchParams(Object.entries(query).map(([k, v]): [string, string] => [k, String(v)]))}`;
      return `${publicBaseUrl}${path}${search}`;
    },
  };
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function send(res: ServerResponse, status: number, body: string, type = 'text/plain; charset=utf-8'): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveClip(deps: AppDeps, name: string, req: IncomingMessage, res: ServerResponse): void {
  const path = deps.clips.pathOf(name);
  if (path === null) return send(res, 404, 'not found');
  const { size } = statSync(path);
  // Names are content hashes, so a stored clip never changes; Twilio caches it.
  res.writeHead(200, {
    'Content-Type': 'audio/mpeg',
    'Content-Length': size,
    'Cache-Control': name === HOLD_FILE ? 'public, max-age=3600' : 'public, max-age=31536000, immutable',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(path).pipe(res);
}

// A request made inside the server's own container: on loopback, and not
// through the proxy, which always adds X-Forwarded-For (and refuses
// /internal/ paths itself, infra/lib/on-hold-stack.ts).
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
export function isLocalRequest(req: Pick<IncomingMessage, 'headers' | 'socket'>): boolean {
  const h = req.headers;
  return LOOPBACK.has(req.socket.remoteAddress ?? '') && h['x-forwarded-for'] === undefined && h.forwarded === undefined && h['cf-connecting-ip'] === undefined;
}

async function handle(deps: AppDeps, ctx: HelplineContext, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (deps.requestRate !== undefined && !deps.requestRate.limiter.hit(deps.requestRate.clientIp(req)).ok) {
    return send(res, 429, 'too many requests');
  }
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/health') return send(res, 200, 'ok');
  if (url.pathname === LIVE_CALLS_PATH) {
    if (req.method !== 'GET' || deps.engine === undefined || !isLocalRequest(req)) return send(res, 404, 'not found');
    const live = Object.values(deps.engine.runner.engineState.calls).filter(isLive).length;
    return send(res, 200, JSON.stringify({ live }), 'application/json; charset=utf-8');
  }
  if (url.pathname === TEST_CALL_PATH || url.pathname === `${TEST_CALL_PATH}/end`) {
    if (req.method !== 'POST' || deps.engine === undefined || deps.testCalls !== true || !isLocalRequest(req)) return send(res, 404, 'not found');
    const raw = await readBody(req);
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(raw ?? '{}') as Record<string, unknown>;
    } catch {
      return send(res, 400, 'bad json');
    }
    if (url.pathname.endsWith('/end')) {
      if (typeof body['callId'] !== 'string') return send(res, 400, 'callId needed');
      deps.engine.runner.endByUser(body['callId'], testCallOwner(body));
      return send(res, 200, JSON.stringify({ ok: true }), 'application/json; charset=utf-8');
    }
    if (typeof body['companyId'] !== 'string' || typeof body['reason'] !== 'string') return send(res, 400, 'companyId and reason needed');
    const outcome = deps.engine.runner.start({ callId: deps.engine.newCallId(), anonId: testCallOwner(body), companyId: body['companyId'], reason: body['reason'], joinBy: 'browser' });
    return send(res, outcome.ok ? 201 : 409, JSON.stringify(outcome), 'application/json; charset=utf-8');
  }
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith(ONCE_CLIP_PATH)) {
    // Only GET reads it: a HEAD would use up one of its few fetches for nothing.
    const audio = req.method === 'GET' ? (deps.onceClips?.take(url.pathname.slice(ONCE_CLIP_PATH.length)) ?? null) : null;
    if (audio === null) return send(res, 404, 'not found');
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.byteLength, 'Cache-Control': 'no-store' });
    res.end(Buffer.from(audio));
    return;
  }
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/clips/')) {
    return serveClip(deps, url.pathname.slice('/clips/'.length), req, res);
  }
  if (deps.engine !== undefined && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/twilio/'))) {
    if (await handleEngine(deps.engine, req, res, () => readBody(req))) return;
    return send(res, 404, 'not found');
  }
  if ((req.method === 'GET' || req.method === 'HEAD') && deps.webDir != null) return serveWeb(deps.webDir, url.pathname, req, res);
  if (req.method !== 'POST' || !url.pathname.startsWith('/demo/')) return send(res, 404, 'not found');

  const body = await readBody(req);
  if (body === null) return send(res, 413, 'too large');
  const params = Object.fromEntries(new URLSearchParams(body));
  const signature = req.headers['x-twilio-signature'];
  const header = typeof signature === 'string' ? signature : undefined;
  if (!isValidTwilioSignature(deps.authToken, header, `${deps.publicBaseUrl}${req.url ?? ''}`, params)) {
    deps.log.warn('refused a webhook with a bad or missing X-Twilio-Signature', { path: url.pathname });
    return send(res, 403, 'forbidden');
  }
  try {
    const reply = await helplineWebhook(
      { ctx, agent: deps.agent, agentGreetingDelayMs: deps.agentGreetingDelayMs, onAnswer: deps.onAnswer, connectAgent: deps.connectAgent ?? null },
      url.pathname,
      url.searchParams,
      params,
    );
    if (reply === null) return send(res, 404, 'not found');
    send(res, reply.status, reply.body, 'text/xml; charset=utf-8');
  } catch (error) {
    deps.log.warn('demo helpline route failed; hanging up', { path: url.pathname, error: String(error) });
    send(res, 200, '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>', 'text/xml; charset=utf-8');
  }
}

export function createApp(deps: AppDeps): Server {
  const ctx = helplineContext(deps.publicBaseUrl, deps.clips, deps.connectAgent != null);
  const server = createServer((req, res) => {
    handle(deps, ctx, req, res).catch((error: unknown) => {
      deps.log.warn('request failed', { error: String(error) });
      if (!res.headersSent) send(res, 500, 'error');
    });
  });

  const sockets = new WebSocketServer({ noServer: true });
  const wssBase = deps.publicBaseUrl.replace(/^https:/, 'wss:');
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const engineDeps = deps.engine;
    if (path === APP_SOCKET_PATH && engineDeps !== undefined) {
      // A page of ours, with its Anonymous_Id: no other origin, and no cookie no socket.
      const origin = req.headers.origin;
      const anonId = readAnonymousId(req);
      if (typeof origin !== 'string' || !engineDeps.allowedOrigins.includes(origin) || anonId === null) {
        deps.log.warn('refused an App_Socket upgrade', { path });
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        return;
      }
      if (!engineDeps.limits.apiRate.hit(engineDeps.limits.clientIp(req)).ok) {
        socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
        return;
      }
      sockets.handleUpgrade(req, socket, head, (ws) => handleAppSocket({ events: engineDeps.events, runner: engineDeps.runner }, ws, anonId));
      return;
    }
    const signature = req.headers['x-twilio-signature'];
    const header = typeof signature === 'string' ? signature : undefined;
    const known =
      path === RECORDER_PATH ||
      (path === MEDIA_PATH && deps.engine !== undefined) ||
      (path === AGENT_STREAM_PATH && deps.engine?.agentBridge !== undefined);
    if (!known || !isValidStreamSignature(deps.authToken, header, `${wssBase}${req.url ?? ''}`)) {
      deps.log.warn('refused a WebSocket upgrade', { path });
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const engine = deps.engine;
    if (path === MEDIA_PATH && engine !== undefined) {
      sockets.handleUpgrade(req, socket, head, (ws) => handleMediaSocket(engine, ws));
      return;
    }
    const bridge = engine?.agentBridge;
    if (path === AGENT_STREAM_PATH && engine !== undefined && bridge !== undefined) {
      sockets.handleUpgrade(req, socket, head, (ws) =>
        handleAgentSocket(
          { bridges: bridge.bridges, openAgent: bridge.openAgent, runner: engine.runner, hasCall: (id, sid) => engine.control.hasCall(id, sid), log: deps.log },
          ws as unknown as BridgeSocket,
        ),
      );
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      recordStream(ws, {
        isRunCall: deps.isRunCall,
        now: deps.now,
        log: (line) => deps.log.info(line),
        ...(deps.recordingsDir === undefined ? {} : { dir: deps.recordingsDir }),
      });
    });
  });
  server.on('close', () => sockets.close());
  return server;
}
