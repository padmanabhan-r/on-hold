// Captures the On Hold web app's recorded sample call at phone and laptop size over CDP.
// Usage: node assets/src/capture-screens.mjs <outDir> [baseUrl], with the dev server running (see SETUP.md).
// The dev server plays the recorded sample call, so no phone call is placed.
// Phone: 390x844 at device scale 3. Laptop: 1280x800 at device scale 2.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2];
const base = process.argv[3] ?? 'http://localhost:5173';
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9333',
  `--user-data-dir=${out}/.profile`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', 'about:blank',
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
  const overflow = await evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth');
  console.log('saved', name, overflow ? 'OVERFLOW' : '');
};
const clickText = (sel, text) => evaluate(`(() => { const el = [...document.querySelectorAll('${sel}')].find(e => e.offsetParent !== null && e.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`);
// Waits until the page's visible text matches, up to `ms`; returns whether it did.
const waitFor = async (test, ms) => {
  for (let t = 0; t < ms; t += 500) { if (await evaluate(test)) return true; await sleep(500); }
  return false;
};
const joinVisible = `[...document.querySelectorAll('button')].some(b => b.offsetParent !== null && /^Join\\b/.test(b.textContent.trim()))`;

await send('Page.enable');
await send('Runtime.enable');

const sizes = [
  { name: 'phone', width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
  { name: 'laptop', width: 1280, height: 800, deviceScaleFactor: 2, mobile: false },
];
for (const s of sizes) {
  await send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: s.deviceScaleFactor, mobile: s.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: s.mobile });
  await send('Page.navigate', { url: `${base}/` });
  await sleep(2500);
  await evaluate('localStorage.clear(); true');
  await send('Page.navigate', { url: `${base}/` });
  // The landing map draws itself; let it get going.
  await sleep(6000);
  await shot(`${s.name}-start`);
  console.log('sample call started:', await clickText('button, a', 'Try a sample call'));
  console.log('on hold:', await waitFor(`document.body.innerText.includes('Hold music, listening for a person')`, 60000));
  // A few seconds into the hold, so the timer is running.
  await sleep(8000);
  await shot(`${s.name}-hold`);
  console.log('person answered:', await waitFor(joinVisible, 150000));
  await sleep(1500);
  await shot(`${s.name}-person`);
  console.log('join clicked:', await clickText('button', 'Join'));
  console.log('ended:', await waitFor(`/call ended|ended/i.test(document.body.innerText) && !(${joinVisible})`, 90000));
  await sleep(2000);
  // The live call screen hides the tabs on a phone, so go to Saved menus by its address.
  await send('Page.navigate', { url: `${base}/app/saved` });
  await sleep(3000);
  await shot(`${s.name}-saved`);
}
ws.close();
chrome.kill();
console.log('chrome', ver?.Browser);
