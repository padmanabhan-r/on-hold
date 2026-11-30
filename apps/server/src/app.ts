// The one HTTP server (call-engine Req 4.1): the Call_Engine's start request,
// webhooks and media WebSocket, the demo helpline's Twilio webhooks and its
// clips, and the recording WebSocket for the hand-run demo call.
// Every Twilio webhook and stream handshake has its X-Twilio-Signature checked
// against TWILIO_AUTH_TOKEN and the public URL first; a failure gets 403 and
// nothing in the request is acted on (Req 4.4, 4.5).
import { createReadStream, statSync } from 'node:fs';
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
import { handleEngine, handleMediaSocket, MEDIA_PATH, type EngineHttpDeps } from './calls/http.ts';

export const RECORDER_PATH = '/recorder/stream';
const MAX_BODY_BYTES = 64 * 1024;

export interface AppDeps {
  readonly authToken: string;
  readonly publicBaseUrl: string;
  readonly clips: ClipStore;
  readonly agent: SimulatedAgent;
  // How long the queue message and the hold track play (see routes.ts).
  readonly agentGreetingDelayMs: number;
  readonly log: Logger;
  readonly now: () => number;
  // An answered demo call, by SID and caller ID (see routes.ts).
  readonly onAnswer: (callSid: string, from: string) => void;
  // Whether a call SID is in the run ledger; only those streams are recorded.
  readonly isRunCall: (sid: string) => boolean;
  readonly recordingsDir?: string;
  // The Call_Engine's routes; absent in the helpline's own tests.
  readonly engine?: EngineHttpDeps;
}

export function helplineContext(publicBaseUrl: string, clips: ClipStore): HelplineContext {
  return {
    // The hold track keeps one file name, so its URL carries a hash of its
    // bytes: Twilio's media cache keeps a file as long as its cache headers
    // allow, and a changed track gets a new URL. The server ignores the query.
    // https://www.twilio.com/docs/voice/twiml/play#hints
    clipUrl: (file) => {
      const version = file === HOLD_FILE ? clips.holdVersion() : null;
      return `${publicBaseUrl}/clips/${file}${version === null ? '' : `?v=${version}`}`;
    },
    clipFile: (text) => clips.fileName(text),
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

async function handle(deps: AppDeps, ctx: HelplineContext, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/health') return send(res, 200, 'ok');
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/clips/')) {
    return serveClip(deps, url.pathname.slice('/clips/'.length), req, res);
  }
  if (deps.engine !== undefined && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/twilio/'))) {
    if (await handleEngine(deps.engine, req, res, () => readBody(req))) return;
    return send(res, 404, 'not found');
  }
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
      { ctx, agent: deps.agent, agentGreetingDelayMs: deps.agentGreetingDelayMs, onAnswer: deps.onAnswer },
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
  const ctx = helplineContext(deps.publicBaseUrl, deps.clips);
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
    const signature = req.headers['x-twilio-signature'];
    const header = typeof signature === 'string' ? signature : undefined;
    const known = path === RECORDER_PATH || (path === MEDIA_PATH && deps.engine !== undefined);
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
