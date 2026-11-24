// THROWAWAY: read-only. Sums Twilio's billed price for today's spike calls, looked up by
// our two .env numbers only. Prints totals and counts, never a number or a call SID.
import { env } from './env.ts';

const auth = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');
const day = process.argv[2] ?? new Date().toISOString().slice(0, 10);

async function calls(params: Record<string, string>): Promise<any[]> {
  const q = new URLSearchParams({ ...params, 'StartTime>': day, PageSize: '200' });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/Calls.json?${q}`, { headers: { Authorization: auth } });
  if (!res.ok) throw new Error(`Calls lookup failed: ${res.status}`);
  return (await res.json()).calls ?? [];
}

function sum(list: any[], label: string): void {
  const priced = list.filter((c) => c.price != null);
  const total = priced.reduce((s, c) => s + Math.abs(Number(c.price)), 0);
  const secs = list.reduce((s, c) => s + Number(c.duration ?? 0), 0);
  console.log(`${label}: ${list.length} calls, ${priced.length} priced, ${secs} s, total ${total.toFixed(4)} ${priced[0]?.price_unit ?? ''}`);
  const prices = [...new Set(priced.map((c) => Math.abs(Number(c.price)).toFixed(4)))];
  console.log(`  distinct per-call prices: ${prices.join(', ')}`);
}

sum(await calls({ From: env.assistantNumber, To: env.menuNumber }), 'assistant line -> test menu (outbound leg)');
sum(await calls({ To: env.menuNumber, Direction: 'inbound' }), 'test menu (inbound leg)');
