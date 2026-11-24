// THROWAWAY: opens the join page in headless Chrome with a fake microphone, for the free page
// check and the dry run. "?auto" makes the page click "Join the call" 2 s after it rings.
//   node src/headless.ts <seconds> [auto]
import puppeteer from 'puppeteer-core';

const secs = Number(process.argv[2] ?? 40);
const auto = process.argv[3] === 'auto';
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') console.log(`page ${m.type()}: ${m.text().slice(0, 200)}`); });
for (let i = 0; i < 30; i++) {
  try { await page.goto(`http://localhost:8788/${auto ? '?auto' : ''}`, { waitUntil: 'load' }); break; }
  catch { await new Promise((r) => setTimeout(r, 1000)); }
}
await new Promise((r) => setTimeout(r, secs * 1000));
console.log((await page.$eval('#out', (e) => e.textContent ?? '')).trim());
await browser.close();
