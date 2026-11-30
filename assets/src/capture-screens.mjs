// Captures the On Hold web app's recorded demo at phone and laptop size over CDP.
// Usage: node assets/src/capture-screens.mjs <outDir> [baseUrl], with the dev server running (see SETUP.md)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2];
const base = process.argv[3] ?? 'http://localhost:5173';
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9333',
  `--user-data-dir=${out}/.profile`, '--no-first-run', 'about:blank',
], { stdio: 'ignore' });

let ver;
for (let i = 0; i < 50; i++) {
  try { ver = await (await fetch('http://127.0.0.1:9333/json/version')).json(); break; } catch { await sleep(200); }
}
const target = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
};
const clickText = (sel, text) => evaluate(`(() => { const el = [...document.querySelectorAll('${sel}')].find(e => e.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`);

await send('Page.enable');
await send('Runtime.enable');

const sizes = [
  { name: 'phone', width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
  { name: 'laptop', width: 1440, height: 900, deviceScaleFactor: 2, mobile: false },
];
for (const s of sizes) {
  await send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: s.deviceScaleFactor, mobile: s.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: s.mobile });
  await send('Page.navigate', { url: `${base}/` });
  await sleep(2500);
  await evaluate('localStorage.clear(); true');
  await send('Page.navigate', { url: `${base}/` });
  await sleep(2500);
  await shot(`${s.name}-start`);
  console.log('try it clicked:', await clickText('button, a', 'Try it'));
  await sleep(17000);
  await shot(`${s.name}-hold`);
  await sleep(35000);
  await shot(`${s.name}-person`);
  console.log('join clicked:', await clickText('button', 'Join'));
  for (let i = 0; i < 60; i++) { if (await evaluate("document.body.innerText.includes('Call ended')")) break; await sleep(1000); }
  await sleep(1500);
  await shot(`${s.name}-ended`);
  await send('Page.navigate', { url: `${base}/` });
  await sleep(2000);
  console.log('saved link clicked:', await clickText('a, button', 'Saved menus'));
  await sleep(2500);
  await shot(`${s.name}-saved`);
}
ws.close();
chrome.kill();
console.log('chrome', ver?.Browser);
