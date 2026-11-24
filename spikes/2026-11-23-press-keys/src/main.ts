// THROWAWAY spike code: how should the assistant press a key during a streamed call?
//
//   node src/main.ts --base https://<tunnel> --candidate tones|reconnect|fork|relay --calls 5
//   node src/main.ts --restore            put the test menu's number back as it was
//
// One process serves the test menu (answered on the demo helpline's number) and the caller
// (the assistant's line), places calls one at a time, and writes one result line per call.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { env, dataDir, spikeDir, log } from './env.ts';
import { getMenuNumber, setMenuVoiceUrl, createCall, updateCall, callErrors, signatureOk } from './twilio.ts';
import { frameEnergy, keyTone, ulawToWav } from './audio.ts';
import { loadClip } from './clip.ts';
import { analyse, SPEECH, type Captured } from './analyse.ts';

const CANDIDATES = ['tones', 'reconnect', 'fork', 'senddigits', 'relay'] as const;
// senddigits: the key is sent by Twilio's SendDigits on call creation, after this many 1 s pauses.
const SEND_DIGITS_PAUSES = Number(arg0('pauses') ?? 7);
function arg0(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
type Candidate = (typeof CANDIDATES)[number];
const KEYS = ['2', '1', '3', '2', '1', '3', '2', '1'];
const WORDS: Record<string, string> = { '1': 'one', '2': 'two', '3': 'three' };
export const KNOWN_SENTENCE = 'The pumpkin lantern glows on the old stone wall.';
const PORT = 8787;

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const originalFile = path.join(dataDir, 'menu-number-original.json');
fs.mkdirSync(path.join(dataDir, 'calls'), { recursive: true });

if (args.includes('--restore')) {
  const saved = JSON.parse(fs.readFileSync(originalFile, 'utf8'));
  await setMenuVoiceUrl(saved.sid, saved.voiceUrl, saved.voiceMethod);
  log('restored the test menu number to its original voice URL');
  process.exit(0);
}

const base = (arg('base') ?? '').replace(/\/$/, '');
const candidate = arg('candidate') as Candidate;
const calls = Number(arg('calls') ?? 5);
const target = arg('target') === 'real' ? 'real' : 'menu';
if (!/^https:\/\/[\w.-]+$/.test(base)) throw new Error('--base must be the tunnel https URL');
if (!CANDIDATES.includes(candidate)) throw new Error(`--candidate must be one of ${CANDIDATES.join(', ')}`);
const wsBase = base.replace(/^https/, 'wss');
const resultsFile = path.join(spikeDir, 'results', target === 'real' ? 'real-ivr.jsonl' : 'results.jsonl');
fs.mkdirSync(path.dirname(resultsFile), { recursive: true });

// ---------- per-call state (one call at a time) ----------
interface Run {
  id: string;
  candidate: Candidate;
  key: string;
  t0: number;
  callSid?: string;
  menuCallSid?: string;
  done: boolean;
  durationS?: number;
  cap: Captured;
  events: { t: number; what: string }[];
  callerWs?: any;
  relayWs?: any;
  streamSid?: string;
  seg: number;
  speechStart?: number;
  lastSpeech?: number;
  pressScheduled: boolean;
  timers: NodeJS.Timeout[];
}
let run: Run | null = null;
const now = () => (run ? Math.round(performance.now() - run.t0) : 0);
const event = (what: string) => {
  if (!run) return;
  run.events.push({ t: now(), what });
  log(`  [${String(now()).padStart(6)} ms] ${what}`);
};
const later = (ms: number, fn: () => void) => run && run.timers.push(setTimeout(fn, Math.max(0, ms)));

const clip = await loadClip();
const clipWav = ulawToWav(clip.ulaw);
log(`clip for speaking: ${clip.source}, ${Math.round(clip.ulaw.length / 8)} ms`);

// ---------- TwiML ----------
const twiml = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
const menuPrompt = () =>
  twiml(
    `<Gather input="dtmf" numDigits="1" timeout="8" action="${base}/menu/key" method="POST" actionOnEmptyResult="true">` +
      `<Say>Press 1 for sales, 2 for refunds, 3 for anything else.</Say></Gather>` +
      `<Redirect method="POST">${base}/menu/prompt</Redirect>`,
  );
const pause = '<Pause length="60"/>';

function callerTwiml(c: Candidate): string {
  const fork = `<Start><Stream url="${wsBase}/caller-stream" track="inbound_track"/></Start>`;
  switch (c) {
    case 'tones':
    case 'reconnect':
    case 'senddigits':
      return twiml(`<Connect><Stream url="${wsBase}/caller-stream"/></Connect>`);
    case 'fork':
      return twiml(fork + pause);
    case 'relay':
      return twiml(
        fork +
          `<Connect action="${base}/relay-action"><ConversationRelay url="${wsBase}/relay" interruptible="none" dtmfDetection="false"/></Connect>`,
      );
  }
}

// ---------- the candidate actions ----------
async function pressKey(): Promise<void> {
  if (!run) return;
  const r = run;
  r.cap.pressRequestT = now();
  event(`press ${r.key} requested`);
  try {
    switch (r.candidate) {
      case 'tones': {
        const tone = keyTone(r.key);
        r.callerWs.send(JSON.stringify({ event: 'media', streamSid: r.streamSid, media: { payload: tone.toString('base64') } }));
        r.callerWs.send(JSON.stringify({ event: 'mark', streamSid: r.streamSid, mark: { name: 'key' } }));
        break;
      }
      case 'reconnect':
        await updateCall(r.callSid!, { Twiml: twiml(`<Play digits="${r.key}"/><Connect><Stream url="${wsBase}/caller-stream"/></Connect>`) });
        break;
      case 'fork':
        await updateCall(r.callSid!, { Twiml: twiml(`<Play digits="${r.key}"/>${pause}`) });
        break;
      case 'relay':
        r.relayWs.send(JSON.stringify({ type: 'sendDigits', digits: r.key }));
        break;
    }
    event('press request sent');
  } catch (err) {
    event(`press failed: ${String(err)}`);
  }
  later(r.cap.pressRequestT + 10000 - now(), () => void speak());
}

async function speak(): Promise<void> {
  if (!run) return;
  const r = run;
  r.cap.speakRequestT = now();
  event('speak requested');
  try {
    switch (r.candidate) {
      case 'tones':
      case 'reconnect':
      case 'senddigits':
        if (!r.callerWs || r.callerWs.readyState !== 1) throw new Error('no open stream to speak on');
        r.callerWs.send(JSON.stringify({ event: 'media', streamSid: r.streamSid, media: { payload: clip.ulaw.toString('base64') } }));
        r.callerWs.send(JSON.stringify({ event: 'mark', streamSid: r.streamSid, mark: { name: 'clip' } }));
        break;
      case 'fork':
        await updateCall(r.callSid!, { Twiml: twiml(`<Play>${base}/clip.wav</Play>${pause}`) });
        break;
      case 'relay':
        r.relayWs.send(JSON.stringify({ type: 'play', source: `${base}/clip.wav` }));
        break;
    }
  } catch (err) {
    event(`speak failed: ${String(err)}`);
  }
  later(r.cap.speakRequestT + 6000 - now(), () => void hangUp('done'));
}

async function hangUp(why: string): Promise<void> {
  if (!run || run.done || !run.callSid) return;
  event(`hang up (${why})`);
  try {
    await updateCall(run.callSid, { Status: 'completed' });
  } catch (err) {
    event(`hang up failed: ${String(err)}`);
  }
}

/** Prompt-end detector on the audio we receive: press 2 s after the menu's prompt ends. */
function onCallerAudio(t: number, e: number): void {
  if (!run || run.pressScheduled || run.candidate === 'senddigits') return;
  if (e > SPEECH) {
    run.speechStart ??= t;
    run.lastSpeech = t;
    return;
  }
  if (run.speechStart != null && run.lastSpeech != null && t - run.lastSpeech >= 900 && run.lastSpeech - run.speechStart >= 1500) {
    run.pressScheduled = true;
    event(`prompt ended at ${run.lastSpeech} ms; pressing 2 s after that`);
    later(run.lastSpeech + 2000 - now(), () => void pressKey());
  }
}

// ---------- HTTP ----------
function readBody(req: http.IncomingMessage): Promise<Record<string, string>> {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (d) => (s += d));
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(s))));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', base);
  const send = (status: number, body: string | Buffer, type = 'text/xml') => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(body);
  };
  if (req.method === 'GET' && url.pathname === '/clip.wav') return send(200, clipWav, 'audio/wav');
  if (req.method !== 'POST') return send(404, 'not found', 'text/plain');

  const params = await readBody(req);
  if (!signatureOk(req.headers['x-twilio-signature'] as string, base + url.pathname + url.search, params)) {
    log(`rejected unsigned request to ${url.pathname}`);
    return send(403, 'forbidden', 'text/plain');
  }

  switch (url.pathname) {
    case '/menu':
      if (run) run.menuCallSid = params.CallSid;
      event('test menu answered');
      return send(200, twiml(`<Start><Stream url="${wsBase}/menu-stream" track="both_tracks"/></Start><Redirect method="POST">${base}/menu/prompt</Redirect>`));
    case '/menu/prompt':
      return send(200, menuPrompt());
    case '/menu/key': {
      const digits = params.Digits ?? '';
      if (run) run.cap.menuKeys.push({ t: now(), digits });
      event(`TEST MENU LOGGED KEY: "${digits || '(none, timed out)'}"`);
      if (!digits) return send(200, twiml(`<Redirect method="POST">${base}/menu/prompt</Redirect>`));
      const word = WORDS[digits] ?? digits.split('').join(' ');
      return send(
        200,
        twiml(`<Say>You pressed ${word}.</Say><Pause length="1"/><Say>${KNOWN_SENTENCE}</Say><Pause length="1"/><Redirect method="POST">${base}/menu/prompt</Redirect>`),
      );
    }
    case '/caller/twiml':
      event('caller call answered');
      if (run && run.candidate === 'senddigits' && run.cap.pressRequestT == null) {
        // SendDigits starts on answer; the key is due after the pauses. Twilio gives no event for it.
        run.cap.pressRequestT = now() + SEND_DIGITS_PAUSES * 1000;
        event(`SendDigits key ${run.key} due at ${run.cap.pressRequestT} ms (after ${SEND_DIGITS_PAUSES} s of pauses)`);
        later(run.cap.pressRequestT + 10000 - now(), () => void speak());
      }
      return send(200, callerTwiml(url.searchParams.get('candidate') as Candidate));
    case '/relay-action':
      event(`relay session ended: ${params.SessionStatus ?? ''} ${params.ErrorCode ?? ''}`);
      return send(200, twiml(pause));
    case '/status':
      if (run && params.CallSid === run.callSid && params.CallStatus === 'completed') {
        run.durationS = Number(params.CallDuration ?? 0);
        event(`call completed, ${run.durationS} s billed duration`);
        run.done = true;
      } else if (run && params.CallSid === run.callSid) {
        event(`call status ${params.CallStatus}`);
        if (['busy', 'failed', 'no-answer', 'canceled'].includes(params.CallStatus)) run.done = true;
      }
      return send(204, '');
    default:
      return send(404, 'not found', 'text/plain');
  }
});

// ---------- WebSockets ----------
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', wsBase);
  const sig = req.headers['x-twilio-signature'] as string | undefined;
  const ok = signatureOk(sig, wsBase + url.pathname + url.search, {}) || signatureOk(sig, base + url.pathname + url.search, {});
  if (!ok) {
    log(`rejected unsigned WebSocket to ${url.pathname}`);
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, url.pathname));
});

wss.on('connection', (ws: any, pathname: string) => {
  const r = run;
  if (!r) return ws.close();
  if (pathname === '/caller-stream') {
    const seg = r.seg++;
    let frames = 0;
    ws.on('message', (raw: Buffer) => {
      const m = JSON.parse(raw.toString());
      if (m.event === 'start') {
        r.callerWs = ws;
        r.streamSid = m.start.streamSid;
        event(`caller stream ${seg} started (${m.start.tracks?.join('+')})`);
      } else if (m.event === 'media') {
        const t = now();
        const e = frameEnergy(m.media.payload);
        r.cap.frames.push({ arr: t, ts: Number(m.media.timestamp), e, seg });
        if (frames++ === 0) event(`caller stream ${seg} first audio`);
        onCallerAudio(t, e);
      } else if (m.event === 'mark') event(`caller stream mark "${m.mark?.name}" played`);
      else if (m.event === 'stop') event(`caller stream ${seg} stopped after ${frames} frames`);
      else if (m.event === 'dtmf') event(`caller stream saw key ${m.dtmf?.digit}`);
    });
    ws.on('close', () => event(`caller stream ${seg} socket closed`));
  } else if (pathname === '/menu-stream') {
    ws.on('message', (raw: Buffer) => {
      const m = JSON.parse(raw.toString());
      if (m.event === 'media') {
        r.cap.menuFrames.push({ arr: now(), ts: Number(m.media.timestamp), e: frameEnergy(m.media.payload), track: m.media.track });
      } else if (m.event === 'start') event('test menu stream started');
    });
  } else if (pathname === '/relay') {
    r.relayWs = ws;
    ws.on('message', (raw: Buffer) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'setup') event('relay session set up');
      else if (m.type === 'prompt') {
        r.cap.transcripts.push({ t: now(), text: m.voicePrompt ?? '', last: !!m.last });
        if (m.last) event(`relay transcript: "${m.voicePrompt}"`);
      } else if (m.type === 'error') event(`relay error: ${m.description}`);
      else event(`relay message ${m.type}`);
    });
    ws.on('close', () => event('relay socket closed'));
  } else ws.close();
});

await new Promise<void>((resolve) => server.listen(PORT, resolve));
log(`listening on ${PORT}, public base set`);

// ---------- point the test menu's number at us (that number only) ----------
const menuNumber = await getMenuNumber();
if (!fs.existsSync(originalFile)) fs.writeFileSync(originalFile, JSON.stringify(menuNumber));
if (menuNumber.voiceUrl !== `${base}/menu`) {
  await setMenuVoiceUrl(menuNumber.sid, `${base}/menu`);
  log('test menu number now points at the tunnel');
}

// ---------- run the calls ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < calls; i++) {
  const key = KEYS[i % KEYS.length];
  const id = `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}-${candidate}-${i + 1}`;
  run = {
    id, candidate, key, t0: performance.now(), done: false, seg: 0, pressScheduled: false, timers: [], events: [],
    cap: { candidate, key, frames: [], menuFrames: [], menuKeys: [], transcripts: [] },
  };
  log(`\n=== call ${i + 1}/${calls}: ${candidate}, will press ${key}`);
  try {
    run.callSid = await createCall({
      to: target === 'real' ? env.realIvrNumber : env.menuNumber,
      url: `${base}/caller/twiml?candidate=${candidate}`,
      statusCallback: `${base}/status`,
      timeLimitS: 60,
      sendDigits: candidate === 'senddigits' ? 'W'.repeat(SEND_DIGITS_PAUSES) + key : undefined,
    });
  } catch (err) {
    log(`could not place call: ${String(err)}`);
    break;
  }
  later(40000, () => void hangUp('safety timeout'));
  for (let w = 0; w < 75 && !run.done; w++) await sleep(1000);
  if (!run.done) await hangUp('not completed');
  await sleep(1500);
  run.timers.forEach(clearTimeout);

  const errors = [
    ...(await callErrors(run.callSid).catch(() => [])),
    ...(run.menuCallSid ? await callErrors(run.menuCallSid).catch(() => []) : []),
  ];
  const result = { id, durationS: run.durationS, errors, ...analyse(run.cap) };
  log('result', result);
  fs.appendFileSync(resultsFile, JSON.stringify(result) + '\n');
  // The timeline keeps energy levels and times only: no audio, no numbers.
  fs.writeFileSync(path.join(dataDir, 'calls', `${id}.json`), JSON.stringify({ id, events: run.events, cap: run.cap }));
  run = null;
  await sleep(3000);
}

server.close();
wss.close();
process.exit(0);
