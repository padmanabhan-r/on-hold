// THROWAWAY: read-only. The billed price of each leg of this session's calls, from the Calls API.
// Prints kinds, durations and prices only: no numbers and no SIDs.
import fs from 'node:fs';
import path from 'node:path';
import { env, dataDir } from './env.ts';

const auth = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');
const get = async (u: string) => (await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}${u}`, { headers: { Authorization: auth } })).json() as Promise<any>;
let total = 0, unpriced = 0;
for (const f of fs.readdirSync(path.join(dataDir, 'calls')).sort()) {
  const r = JSON.parse(fs.readFileSync(path.join(dataDir, 'calls', f), 'utf8'));
  const parent = await get(`/Calls/${r.st.callSid}.json`);
  const kids = (await get(`/Calls.json?ParentCallSid=${r.st.callSid}`)).calls ?? [];
  // the test menu's inbound leg: same From/To, inbound, started within 5 s of the parent
  const inbound = ((await get(`/Calls.json?To=${encodeURIComponent(env.menuNumber)}&StartTime=${parent.start_time ? new Date(parent.start_time).toISOString().slice(0, 10) : ''}`)).calls ?? [])
    .filter((c: any) => c.direction === 'inbound' && Math.abs(new Date(c.start_time).getTime() - new Date(parent.start_time).getTime()) < 5000);
  const kind = (c: any) => c.direction === 'inbound' ? 'test menu (in)' : c.direction === 'outbound-api' ? 'assistant -> test menu' : c.to?.startsWith('client:') ? 'browser (client)' : c.to === env.userNumber ? 'user phone' : c.to === env.assistantNumber ? 'assistant line (dry run user)' : 'other';
  const legs = [parent, ...inbound, ...kids].map((c: any) => {
    const p = c.price == null ? null : Math.abs(Number(c.price));
    if (p == null) unpriced++; else total += p;
    return `${kind(c)} ${c.duration}s ${p == null ? 'not priced yet' : '$' + p.toFixed(4)}`;
  });
  console.log(f.slice(0, -5), '|', legs.join(' | '));
}
console.log(`call legs priced so far: $${total.toFixed(4)}; legs not priced yet: ${unpriced} (streams are billed separately)`);
