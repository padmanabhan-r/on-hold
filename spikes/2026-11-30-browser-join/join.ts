// THROWAWAY: places one demo-helpline call through the running server's call
// engine and joins it from headless Chrome with a fake microphone, the way a
// browser on an On Hold page would: it takes this browser's Access_Token from
// the server, registers with Twilio's Voice SDK, starts the call with the same
// Anonymous_Id cookie, and taps Join two seconds after the Browser_Leg rings.
//
//   node join.ts [seconds-to-wait, default 200]
//   node join.ts --register-only     (no call: checks the token registers with Twilio)
//
// It places at most one call and never retries. The server's own spend gate
// decides whether the call is placed. It prints the page's log and the call's
// Call_Events (from the server's git-ignored run folder), with times from the
// start request. No number is read or printed.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SERVER = 'http://127.0.0.1:8787';
const PAGE_PORT = 8789;
const RUN_DIR = join(HERE, '../../apps/server/.run');
const REASON = 'I was charged twice for my electricity bill and need a refund';
const registerOnly = process.argv.includes('--register-only');
const waitS = registerOnly ? 0 : Number(process.argv[2] ?? 200);

const pageLog: { at: number; what: string; data?: unknown }[] = [];

// 1. This browser's Anonymous_Id and Access_Token.
const tokenRes = await fetch(`${SERVER}/api/token`);
const cookie = (tokenRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
const { token, identity } = (await tokenRes.json()) as { token: string; identity: string };
if (!/^onhold_anon=[0-9a-f]{32}$/.test(cookie)) throw new Error('no Anonymous_Id cookie');
console.log(`browser identity ${identity.slice(0, 9)}…`);

// 2. The page, on loopback only.
const page = createServer((req, res) => {
  if (req.url === '/token') return res.end(token);
  if (req.url === '/sdk.js') return createReadStream(join(HERE, 'node_modules/@twilio/voice-sdk/dist/twilio.min.js')).pipe(res);
  if (req.url === '/log' && req.method === 'POST') {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString('utf8')));
    req.on('end', () => {
      try {
        pageLog.push(JSON.parse(body) as { at: number; what: string });
      } catch {
        /* ignore */
      }
      res.end();
    });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(readFileSync(join(HERE, 'page/index.html')));
});
await new Promise<void>((resolve) => page.listen(PAGE_PORT, '127.0.0.1', resolve));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const tab = await browser.newPage();
await tab.goto(`http://127.0.0.1:${PAGE_PORT}/`, { waitUntil: 'load' });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40 && !pageLog.some((l) => l.what === 'registered' || l.what === 'device error'); i++) await sleep(250);
if (!pageLog.some((l) => l.what === 'registered')) {
  console.log('the page did not register with Twilio; no call placed', pageLog);
  await browser.close();
  page.close();
  process.exit(1);
}

if (registerOnly) {
  console.log('registered with Twilio; no call placed', pageLog.map((l) => l.what));
  await browser.close();
  page.close();
  process.exit(0);
}

// 3. One call, started with the same cookie.
const t0 = Date.now();
const startRes = await fetch(`${SERVER}/api/calls`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: cookie },
  body: JSON.stringify({ companyId: 'demo-helpline', reason: REASON }),
});
const started = (await startRes.json()) as { ok: boolean; callId?: string };
console.log(`start: HTTP ${startRes.status}`, started);
const eventsFile = started.callId === undefined ? null : join(RUN_DIR, `events-${started.callId}.jsonl`);

interface Ev {
  at: number;
  seq: number;
  type: string;
  [k: string]: unknown;
}
const events = (): Ev[] =>
  eventsFile !== null && existsSync(eventsFile)
    ? readFileSync(eventsFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Ev)
    : [];

// 4. Wait for the summary, or the time limit.
while (Date.now() - t0 < waitS * 1000 && !events().some((e) => e.type === 'summary')) await sleep(1000);
await sleep(3000);

const s = (at: number): string => `${((at - t0) / 1000).toFixed(2).padStart(7)} s`;
console.log('\npage:');
for (const l of pageLog) console.log(`  ${s(l.at)}  ${l.what}${l.data === undefined ? '' : ` ${JSON.stringify(l.data)}`}`);
console.log('\nCall_Events:');
for (const e of events()) {
  const { at, seq, type, callId: _c, ...rest } = e;
  const detail = JSON.stringify(rest);
  console.log(`  ${s(at)}  #${seq} ${type} ${detail.length > 170 ? `${detail.slice(0, 170)}…` : detail}`);
}
await browser.close();
page.close();
