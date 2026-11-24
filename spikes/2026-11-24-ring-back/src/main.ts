// THROWAWAY spike code: bring the user into a live call, by ringing their phone (part A) or
// from the browser (part B). One call per run:
//
//   node src/main.ts --base https://<tunnel> --mode dry-a|dry-b|a|b [--expect join|decline] [--handover auto|manual]
//   node src/main.ts --restore        put the test menu's (and the assistant line's) voice URL back
//
// Listening and key presses follow the press-keys spike: a one-way <Start><Stream> on the
// assistant's call, keys by a call update to <Play digits>.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { env, dataDir, spikeDir, log } from './env.ts';
import * as tw from './twilio.ts';
import { energy, toneShares, holdTone, ulawToWav } from './audio.ts';
import { loadClips, type ClipName } from './clips.ts';
import { loadSession, saveSession, gate, worstCase, type Mode } from './budget.ts';
import { voiceToken } from './token.ts';

const PUBLIC_PORT = 8787;
const LOCAL_PORT = 8788; // bound to 127.0.0.1 only; the tunnel never reaches it
const CLIENT_IDENTITY = 'on-hold-spike-user';
// safety.md: the user has a stated time to join. This spike states 40 s from the moment the user's
// phone (or browser) starts ringing: up to 30 s of ringing (<Dial timeout>) plus 10 s to press 1.
const RING_S = 30;
const JOIN_WINDOW_MS = 40_000;
const HOLD_MS = 10_000;

const args = process.argv.slice(2);
const arg = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const savedFile = path.join(dataDir, 'numbers-original.json');

if (args.includes('--restore')) {
  const saved = JSON.parse(fs.readFileSync(savedFile, 'utf8'));
  await tw.setMenuVoiceUrl(saved.menu.sid, saved.menu.voiceUrl, saved.menu.voiceMethod);
  if (saved.assistant) await setAssistantVoiceUrl(saved.assistant.sid, saved.assistant.voiceUrl, saved.assistant.voiceMethod);
  log('restored the voice URLs saved before the first run');
  process.exit(0);
}

const base = (arg('base') ?? '').replace(/\/$/, '');
const mode = arg('mode') as Mode;
const expect = (arg('expect') ?? 'join') as 'join' | 'decline';
const handoverMode = arg('handover') ?? 'auto';
// 90 s only for part A's join call (approved by the user), so the user's leg can last 30 s or more.
const timeLimitS: 60 | 90 = mode === 'a' && expect === 'join' && arg('time-limit') === '90' ? 90 : 60;
if (!/^https:\/\/[\w.-]+$/.test(base)) throw new Error('--base must be the tunnel https URL');
if (!['dry-a', 'dry-b', 'a', 'b'].includes(mode)) throw new Error('--mode must be dry-a, dry-b, a or b');
const wsBase = base.replace(/^https/, 'wss');

// ---------- state for the one call of this run ----------
const t0 = Date.now();
const now = () => Date.now() - t0;
const events: { t: number; what: string }[] = [];
const event = (what: string) => { events.push({ t: now(), what }); log(`  [${String(now()).padStart(6)} ms] ${what}`); };
const st: Record<string, any> = { pressed: false, joined: false, done: false, farFrames: [] as any[], listenFrames: 0, browser: [] as any[] };
const timers: NodeJS.Timeout[] = [];
const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, Math.max(0, ms)));

const clips = await loadClips();
const clipWav = Object.fromEntries(Object.entries(clips).map(([k, v]) => [k, ulawToWav(v)])) as Record<ClipName, Buffer>;
const holdWav = ulawToWav(holdTone(HOLD_MS));
const clipMs = (n: ClipName) => Math.round(clips[n].length / 8);
log(`clips: ${Object.keys(clips).map((k) => `${k} ${clipMs(k as ClipName)} ms`).join(', ')}`);

// ---------- TwiML ----------
const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
// The URL carries a hash of the clip, so Twilio may cache it and a changed clip gets a new URL.
const clipVersion = Object.fromEntries(Object.entries(clips).map(([k, v]) => [k, crypto.createHash('sha1').update(v).digest('hex').slice(0, 8)]));
const play = (n: ClipName) => `<Play>${base}/clip/${n}.wav?v=${clipVersion[n]}</Play>`;

async function pressKey(digit: string): Promise<void> {
  if (st.pressed) return;
  st.pressed = true;
  event(`press ${digit} requested`);
  try { await tw.updateCall(st.callSid, { Twiml: xml(`<Play digits="${digit}"/><Pause length="55"/>`) }); event('press request returned'); }
  catch (e) { event(`press failed: ${String(e)}`); }
}

async function handover(trigger: string): Promise<void> {
  if (st.handoverAt != null || st.done) return;
  st.handoverAt = now();
  event(`HAND-OVER started (${trigger})`);
  const legCb = `statusCallback="${base}/h/leg-status" statusCallbackEvent="initiated ringing answered completed"`;
  let target: string, callerId: string;
  if (mode === 'a' || mode === 'dry-a') {
    const to = mode === 'a' ? env.userNumber : env.assistantNumber;
    if (!(to === env.userNumber || to === env.assistantNumber)) throw new Error('not allowed');
    target = `<Number url="${base}/h/whisper" ${legCb}>${to}</Number>`;
    callerId = mode === 'a' ? env.assistantNumber : env.menuNumber; // a number must not call itself in the dry run
  } else {
    target = `<Client ${legCb}>${CLIENT_IDENTITY}</Client>`;
    callerId = env.assistantNumber;
  }
  const twiml = xml(
    `<Stop><Stream name="listen"/></Stop>${play('notice')}` +
      `<Dial timeout="${RING_S}" timeLimit="55" callerId="${callerId}" action="${base}/h/dial-done">${target}</Dial>`,
  );
  try { await tw.updateCall(st.callSid, { Twiml: twiml }); event('hand-over update returned (listen stream stopped, notice playing, then dial)'); }
  catch (e) { event(`hand-over update failed: ${String(e)}`); }
  // The join window starts when the user's phone starts ringing (see /h/leg-status), not here:
  // the notice and the dial set-up take ~10 s before anything rings.
}

async function apologise(why: string): Promise<void> {
  if (st.apologised) return;
  st.apologised = true;
  event(`APOLOGY (${why})`);
  try { await tw.updateCall(st.callSid, { Twiml: xml(`${play('apology')}<Hangup/>`) }); } catch (e) { event(`apology update failed: ${String(e)}`); }
}

function joined(how: string): void {
  if (st.joined) return;
  st.joined = true;
  st.joinedAt = now();
  event(`JOINED (${how})`);
  later(800, () => sendBeacon('after join'));
}

// ---------- the far end's echo ----------
let echoWs: any = null;
let echoSid = '';
let echoPaused = false;
function sendBeacon(why: string): void {
  if (!echoWs || echoWs.readyState !== 1) return;
  echoPaused = true;
  event(`far end speaks the beacon (${why})`);
  echoWs.send(JSON.stringify({ event: 'media', streamSid: echoSid, media: { payload: clips.beacon.toString('base64') } }));
  echoWs.send(JSON.stringify({ event: 'mark', streamSid: echoSid, mark: { name: 'beacon' } }));
}

// ---------- HTTP (public, via the tunnel) ----------
function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => { let s = ''; req.on('data', (d) => (s += d)); req.on('end', () => resolve(s)); });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', base);
  const send = (status: number, body: string | Buffer, type = 'text/xml') => {
    res.writeHead(status, { 'Content-Type': type, ...(type === 'audio/wav' ? { 'Cache-Control': 'public, max-age=3600' } : {}) });
    res.end(body);
  };
  if (req.method === 'GET') {
    event(`GET ${url.pathname}`);
    const m = url.pathname.match(/^\/clip\/(\w+)\.wav$/);
    if (m && m[1] in clipWav) return send(200, clipWav[m[1] as ClipName], 'audio/wav');
    if (url.pathname === '/hold.wav') return send(200, holdWav, 'audio/wav');
    return send(404, 'not found', 'text/plain');
  }
  if (req.method !== 'POST') return send(404, 'not found', 'text/plain');
  const params = Object.fromEntries(new URLSearchParams(await readBody(req)));
  if (!tw.signatureOk(req.headers['x-twilio-signature'] as string, base + url.pathname + url.search, params)) {
    event(`rejected unsigned request to ${url.pathname}`);
    return send(403, 'forbidden', 'text/plain');
  }
  switch (url.pathname) {
    // The assistant's call to the test menu.
    case '/p/answer':
      event('assistant call answered; listening with <Start><Stream>');
      return send(200, xml(`<Start><Stream name="listen" url="${wsBase}/ws/listen" track="inbound_track" statusCallback="${base}/stream-status"/></Start><Pause length="55"/>`));
    case '/p/status':
      event(`assistant call ${params.CallStatus}${params.CallDuration ? `, ${params.CallDuration} s` : ''}`);
      if (params.CallStatus === 'completed' || ['busy', 'failed', 'no-answer', 'canceled'].includes(params.CallStatus)) { st.done = true; st.parentDuration = Number(params.CallDuration ?? 0); }
      return send(204, '');
    case '/stream-status':
      event(`stream event: ${params.StreamName} ${params.StreamEvent}${params.StreamError ? ' ' + params.StreamError : ''}`);
      (st.streamEvents ??= []).push({ t: now(), name: params.StreamName, ev: params.StreamEvent, sid: params.StreamSid });
      return send(204, '');
    // The test menu (answered on the demo helpline's number).
    case '/menu':
      event('test menu answered');
      return send(200, xml(`<Redirect method="POST">${base}/menu/prompt</Redirect>`));
    case '/menu/prompt':
      return send(200, xml(`<Gather input="dtmf" numDigits="1" timeout="6" action="${base}/menu/key"><Say>Press 1 for sales, 2 for refunds, 3 for anything else, or 4 to speak to a person.</Say></Gather><Redirect method="POST">${base}/menu/prompt</Redirect>`));
    case '/menu/key': {
      const d = params.Digits ?? '';
      event(`TEST MENU LOGGED KEY "${d || '(none)'}"`);
      if (d === '4') { st.holdStartedAt = now(); return send(200, xml(`<Play>${base}/hold.wav?v=1</Play><Connect><Stream url="${wsBase}/ws/echo"/></Connect>`)); }
      if (!d) return send(200, xml(`<Redirect method="POST">${base}/menu/prompt</Redirect>`));
      return send(200, xml(`<Say>You pressed ${d}.</Say><Redirect method="POST">${base}/menu/prompt</Redirect>`));
    }
    // The hand-over.
    case '/h/leg-status':
      event(`joining leg ${params.CallStatus}${params.CallDuration ? `, ${params.CallDuration} s` : ''}`);
      (st.legEvents ??= []).push({ t: now(), status: params.CallStatus, twilioTs: params.Timestamp, duration: params.CallDuration });
      if (params.CallStatus === 'ringing' && st.ringingAt == null) {
        st.ringingAt = now();
        later(JOIN_WINDOW_MS, () => { if (!st.joined && !st.done) void apologise(`join window of ${JOIN_WINDOW_MS / 1000} s from ringing passed`); });
      }
      if ((mode === 'b' || mode === 'dry-b') && params.CallStatus === 'in-progress') joined('browser accepted the call');
      return send(204, '');
    case '/h/whisper':
      event('joining leg answered; asking them to press 1');
      return send(200, xml(`<Gather input="dtmf" numDigits="1" timeout="8" action="${base}/h/whisper-key">${play('join')}</Gather><Hangup/>`));
    case '/h/whisper-key':
      event(`joining leg pressed "${params.Digits ?? ''}"`);
      if (params.Digits === '1') { joined('pressed 1'); return send(200, xml('')); }
      return send(200, xml('<Hangup/>'));
    case '/h/dial-done':
      event(`dial ended: ${params.DialCallStatus}, bridged ${params.DialBridged}, ${params.DialCallDuration ?? '-'} s`);
      st.dial = { status: params.DialCallStatus, bridged: params.DialBridged, duration: params.DialCallDuration, t: now() };
      if (st.joined) return send(200, xml('<Hangup/>'));
      st.apologised = true;
      event(`APOLOGY (dial ended without the user: ${params.DialCallStatus})`);
      return send(200, xml(`${play('apology')}<Hangup/>`));
    // Dry run only: the assistant's own line stands in for the user's phone and presses 1.
    case '/fake-user':
      event('fake user (the assistant line) answered');
      return send(200, xml(`<Pause length="4"/><Play digits="1"/><Pause length="2"/><Play>${base}/hold.wav</Play><Pause length="30"/>`));
    default:
      return send(404, 'not found', 'text/plain');
  }
});

// ---------- WebSockets (public) ----------
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', wsBase);
  const sig = req.headers['x-twilio-signature'] as string | undefined;
  if (!(tw.signatureOk(sig, wsBase + url.pathname + url.search, {}) || tw.signatureOk(sig, base + url.pathname + url.search, {}))) {
    event(`rejected unsigned WebSocket to ${url.pathname}`);
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, url.pathname));
});

wss.on('connection', (ws: any, pathname: string) => {
  if (pathname === '/ws/listen') {
    ws.on('message', (raw: Buffer) => {
      const m = JSON.parse(raw.toString());
      if (m.event === 'start') { st.listenSid = m.start.streamSid; event('listen stream started'); }
      else if (m.event === 'media') {
        if (st.listenFrames++ === 0) event('listen stream first audio');
        if (!st.pressScheduled && energy(Buffer.from(m.media.payload, 'base64')) > 200) {
          st.pressScheduled = true;
          event('menu prompt started; pressing 4 in 500 ms (a key during the prompt is accepted)');
          later(500, () => void pressKey('4'));
        }
        st.lastListenFrameAt = now();
      } else if (m.event === 'stop') event(`listen stream stop message after ${st.listenFrames} frames`);
    });
    ws.on('close', () => event('listen stream socket closed'));
  } else if (pathname === '/ws/echo') {
    ws.on('message', (raw: Buffer) => {
      const m = JSON.parse(raw.toString());
      if (m.event === 'start') {
        echoWs = ws; echoSid = m.start.streamSid; st.echoStartedAt = now();
        event('far end picked up (echo stream started)');
        if (handoverMode === 'auto') later(300, () => void handover('auto: far end picked up'));
      } else if (m.event === 'media') {
        const bytes = Buffer.from(m.media.payload, 'base64');
        st.farFrames.push({ arr: now(), ts: Number(m.media.timestamp), e: energy(bytes), s: toneShares(bytes) });
        if (!echoPaused) ws.send(JSON.stringify({ event: 'media', streamSid: echoSid, media: { payload: m.media.payload } }));
      } else if (m.event === 'mark' && m.mark?.name === 'beacon') { echoPaused = false; event('beacon finished playing at the far end'); }
      else if (m.event === 'stop') event('echo stream stopped');
    });
  } else ws.close();
});

// ---------- local control server (127.0.0.1 only): hand-over command and the browser page ----------
const keyFile = path.join(dataDir, 'browser-key.json');
const local = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${LOCAL_PORT}`);
  const send = (status: number, body: string | Buffer, type = 'text/plain') => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  const host = req.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1):8788$/.test(host)) return send(403, 'forbidden');
  if (req.method === 'POST' && url.pathname === '/handover') { void handover('manual command'); return send(200, 'ok'); }
  if (req.method === 'POST' && url.pathname === '/log') {
    const entry = JSON.parse((await readBody(req)) || '{}');
    st.browser.push({ t: (entry.at ?? Date.now()) - t0, what: String(entry.what ?? '').slice(0, 200), data: entry.data ?? null });
    log(`  [browser ${String((entry.at ?? Date.now()) - t0).padStart(6)} ms] ${entry.what} ${entry.data ? JSON.stringify(entry.data) : ''}`);
    return send(204, '');
  }
  if (req.method === 'GET' && url.pathname === '/') return send(200, fs.readFileSync(path.join(spikeDir, 'page/index.html')), 'text/html');
  if (req.method === 'GET' && url.pathname === '/sdk.js') return send(200, fs.readFileSync(path.join(spikeDir, 'node_modules/@twilio/voice-sdk/dist/twilio.min.js')), 'text/javascript');
  if (req.method === 'GET' && url.pathname === '/token') {
    if (!fs.existsSync(keyFile)) return send(503, 'no API key: run node src/browser-key.ts create');
    const k = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
    return send(200, voiceToken({ accountSid: env.accountSid, keySid: k.sid, keySecret: k.secret, identity: CLIENT_IDENTITY, ttlS: 900, nowS: Math.floor(Date.now() / 1000) }));
  }
  return send(404, 'not found');
});

async function setAssistantVoiceUrl(sid: string, voiceUrl: string, voiceMethod: string): Promise<void> {
  await assistantNumberCheck(sid);
  const a = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/IncomingPhoneNumbers/${sid}.json`, {
    method: 'POST', headers: { Authorization: a, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ VoiceUrl: voiceUrl, VoiceMethod: voiceMethod }),
  });
  if (!r.ok) throw new Error(`could not update the assistant line: ${r.status}`);
}
async function assistantNumberCheck(sid?: string): Promise<{ sid: string; voiceUrl: string; voiceMethod: string }> {
  const a = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');
  const u = sid
    ? `https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/IncomingPhoneNumbers/${sid}.json`
    : `https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(env.assistantNumber)}`;
  const b: any = await (await fetch(u, { headers: { Authorization: a } })).json();
  const n = sid ? b : (b.incoming_phone_numbers ?? []).find((x: any) => x.phone_number === env.assistantNumber);
  if (!n || n.phone_number !== env.assistantNumber) throw new Error('refusing to touch a number that is not the assistant line');
  return { sid: n.sid, voiceUrl: n.voice_url ?? '', voiceMethod: n.voice_method ?? 'POST' };
}

await new Promise<void>((r) => server.listen(PUBLIC_PORT, r));
await new Promise<void>((r) => local.listen(LOCAL_PORT, '127.0.0.1', r));
log(`listening: public ${PUBLIC_PORT} (tunnel), local http://localhost:${LOCAL_PORT} (page and hand-over command)`);

// ---------- free check: serve the page and the token, place no call, change no number ----------
if (args.includes('--no-call')) {
  const secs = Number(arg('serve') ?? 40);
  log(`--no-call: serving for ${secs} s, no call will be placed`);
  await new Promise((r) => setTimeout(r, secs * 1000));
  await shutdown();
  process.exit(0);
}

// ---------- point the numbers at us: the test menu always, the assistant line only for dry-a ----------
const menu = await tw.getMenuNumber();
const saved = fs.existsSync(savedFile) ? JSON.parse(fs.readFileSync(savedFile, 'utf8')) : { menu };
if (mode === 'dry-a' && !saved.assistant) saved.assistant = await assistantNumberCheck();
fs.writeFileSync(savedFile, JSON.stringify(saved));
await tw.setMenuVoiceUrl(menu.sid, `${base}/menu`);
if (mode === 'dry-a') await setAssistantVoiceUrl(saved.assistant.sid, `${base}/fake-user`, 'POST');
log('test menu number points at the tunnel' + (mode === 'dry-a' ? '; assistant line too (dry run stand-in for the user)' : ''));

// ---------- the spend gate, then the one call ----------
const session = await loadSession();
let summary: string;
try { summary = await gate(session, mode, timeLimitS); }
catch (e) { log(String((e as Error).message)); await shutdown(); process.exit(2); }
log(summary!);
if (mode === 'b' || mode === 'dry-b') {
  log(`open http://localhost:${LOCAL_PORT}/ now; waiting 15 s for the page to register`);
  await new Promise((r) => setTimeout(r, 15000));
}
const id = `${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${mode}-${expect}`;
session.calls.push({ id, mode, expect, worstCase: worstCase(mode, timeLimitS), ok: null });
saveSession(session);
log(`\n=== ${id}: ${mode}, expecting ${expect}, hand-over ${handoverMode}`);
try {
  st.callSid = await tw.createCall({ to: env.menuNumber, url: `${base}/p/answer`, statusCallback: `${base}/p/status`, timeLimitS });
} catch (e) {
  log(`could not place call: ${String(e)}`);
  session.calls[session.calls.length - 1].ok = false; saveSession(session);
  await shutdown(); process.exit(1);
}
for (let w = 0; w < timeLimitS + 20 && !st.done; w++) await new Promise((r) => setTimeout(r, 1000));
if (!st.done) { event(`not completed after ${timeLimitS + 20} s: hanging up`); await tw.updateCall(st.callSid, { Status: 'completed' }).catch(() => {}); }
await new Promise((r) => setTimeout(r, 3000));
timers.forEach(clearTimeout);

// ---------- what Twilio recorded ----------
const errors = await tw.callErrors(st.callSid).catch(() => []);
const children = await tw.childCalls(st.callSid).catch(() => []);
for (const c of children) errors.push(...(await tw.callErrors(c.sid).catch(() => [])));
// The Stream resource can't be fetched (GET gives 405, code 20004, in the dry run), so the stop is
// confirmed from Twilio's stream status events and the stream's own "stop" message.
const childSummary = children.map((c: any) => ({ status: c.status, duration: Number(c.duration ?? 0), price: c.price, direction: c.direction }));

const ok = expect === 'join' ? st.joined && st.handoverAt != null : st.handoverAt != null && st.apologised === true;
const userConnected = mode === 'a' ? (st.legEvents ?? []).some((e: any) => e.status === 'in-progress') : undefined;
session.calls[session.calls.length - 1] = { ...session.calls[session.calls.length - 1], ok, userConnected };
saveSession(session);

const record = { id, mode, expect, ok, events, st: { ...st, farFrames: undefined }, farFrames: st.farFrames, children: childSummary, errors };
fs.mkdirSync(path.join(dataDir, 'calls'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'calls', `${id}.json`), JSON.stringify(record));
log(`result: ok=${ok}, joined=${st.joined}, apologised=${!!st.apologised}, errors=${errors.length}, children=${JSON.stringify(childSummary.map((c: any) => c.status + ' ' + c.duration + 's'))}`);
await shutdown();
process.exit(0);

async function shutdown(): Promise<void> {
  server.close(); local.close(); wss.close();
}
