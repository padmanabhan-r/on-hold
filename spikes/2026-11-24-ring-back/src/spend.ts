// THROWAWAY: read-only. Today's Twilio usage by category, minus what was already spent before this
// session (the press-keys run earlier today), plus each session call's billed legs.
import fs from 'node:fs';
import path from 'node:path';
import { env, dataDir } from './env.ts';

const auth = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');
const get = async (u: string) => (await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}${u}`, { headers: { Authorization: auth } })).json() as Promise<any>;
const session = JSON.parse(fs.readFileSync(path.join(dataDir, 'session.json'), 'utf8'));
const u = await get('/Usage/Records/Today.json?PageSize=1000');
const rows = (u.usage_records ?? []).filter((r: any) => Number(r.price) > 0 || Number(r.count) > 0);
const pick = (c: string) => rows.find((r: any) => r.category === c);
// Before this session today (from the press-keys run's usage records): outbound 21 min $0.294,
// inbound 21 min $0.1785, media streams 47 min $0.2068, total $0.6793.
const before: Record<string, [number, number]> = { 'calls-outbound': [21, 0.294], 'calls-inbound': [21, 0.1785], 'calls-media-stream-minutes': [47, 0.2068], 'calls-client': [0, 0] };
for (const c of ['calls-outbound', 'calls-inbound', 'calls-media-stream-minutes', 'calls-client', 'calls-sip', 'calls-globalconference', 'calls-recordings', 'totalprice']) {
  const r = pick(c); if (!r) { console.log(c, 'none'); continue; }
  const b = before[c] ?? [0, c === 'totalprice' ? session.baselinePrice : 0];
  console.log(`${c}: today ${r.usage} ${r.usage_unit} $${r.price} -> this session ${Math.round((Number(r.usage) - b[0]) * 100) / 100} ${r.usage_unit}, $${(Number(r.price) - b[1]).toFixed(4)}`);
}
for (const r of rows.filter((r: any) => /outbound|international|india|mobile/i.test(r.category) && !['calls-outbound'].includes(r.category))) console.log('  also:', r.category, r.usage, r.usage_unit, '$' + r.price);
