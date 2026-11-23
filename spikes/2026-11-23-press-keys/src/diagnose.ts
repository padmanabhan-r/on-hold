// THROWAWAY: read-only checks of why outbound calls to +1 numbers are blocked.
// Prints statuses only: no names, numbers, emails or credentials.
import { env } from './env.ts';

const auth = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');
async function get(url: string): Promise<any> {
  const res = await fetch(url, { headers: { Authorization: auth } });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const account = await get(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}.json`);
console.log('account:', account.status, 'type', account.body.type, 'status', account.body.status, 'is main account:', account.body.owner_account_sid === env.accountSid, 'created', String(account.body.date_created).slice(5, 16));

const profiles = await get('https://trusthub.twilio.com/v1/CustomerProfiles?PageSize=20');
for (const p of profiles.body.results ?? []) {
  const policy = await get(`https://trusthub.twilio.com/v1/Policies/${p.policy_sid}`);
  console.log('customer profile:', p.status, 'policy:', policy.body.friendly_name);
}
const trust = await get('https://trusthub.twilio.com/v1/TrustProducts?PageSize=20');
for (const p of trust.body.results ?? []) {
  const policy = await get(`https://trusthub.twilio.com/v1/Policies/${p.policy_sid}`);
  console.log('trust product:', p.status, 'policy:', policy.body.friendly_name);
}

const us = await get('https://voice.twilio.com/v1/DialingPermissions/Countries/US');
console.log('US dialing permission: low-risk', us.body.low_risk_numbers_enabled);
const prefixes = await get('https://voice.twilio.com/v1/DialingPermissions/Countries/US/HighRiskSpecialPrefixes?PageSize=1000');
const list: string[] = (prefixes.body.content ?? []).map((x: any) => x.prefix);
for (const [name, num] of [['assistant line', env.assistantNumber], ['test menu', env.menuNumber]] as const) {
  const hit = list.some((p) => num.startsWith(p.startsWith('+') ? p : '+' + p));
  const tollFree = /^\+18(00|33|44|55|66|77|88)/.test(num);
  console.log(`${name}: toll-free ${tollFree}, in a high-risk prefix ${hit} (of ${list.length} prefixes)`);
}
