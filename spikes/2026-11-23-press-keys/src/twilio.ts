// THROWAWAY spike code. Minimal Twilio REST calls and request-signature checks.
import crypto from 'node:crypto';
import { env, redact } from './env.ts';

const apiBase = `https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}`;
const auth = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');

async function twilio(method: 'GET' | 'POST', pathname: string, params?: Record<string, string>): Promise<any> {
  const res = await fetch(apiBase + pathname, {
    method,
    headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const where = pathname.split('?')[0].replace(/(CA|PN)\w{32}/g, '$1…');
    throw new Error(`Twilio ${method} ${where} failed: ${res.status} code ${body.code} ${redact(String(body.message ?? ''))}`);
  }
  return body;
}

export interface NumberConfig {
  sid: string;
  voiceUrl: string;
  voiceMethod: string;
}

/** Looks up the test menu's number only, by exact match. Never lists the account's numbers. */
export async function getMenuNumber(): Promise<NumberConfig> {
  const body = await twilio('GET', `/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(env.menuNumber)}`);
  const matches = (body.incoming_phone_numbers ?? []).filter((n: any) => n.phone_number === env.menuNumber);
  if (matches.length !== 1) throw new Error(`expected one exact match for the test menu's number, found ${matches.length}`);
  const n = matches[0];
  return { sid: n.sid, voiceUrl: n.voice_url ?? '', voiceMethod: n.voice_method ?? 'POST' };
}

/** Points the test menu's number at a URL. Re-checks the number before writing. */
export async function setMenuVoiceUrl(sid: string, voiceUrl: string, voiceMethod = 'POST'): Promise<void> {
  const current = await twilio('GET', `/IncomingPhoneNumbers/${sid}.json`);
  if (current.phone_number !== env.menuNumber) throw new Error('refusing to update a number that is not the test menu');
  await twilio('POST', `/IncomingPhoneNumbers/${sid}.json`, { VoiceUrl: voiceUrl, VoiceMethod: voiceMethod });
}

/** Allow-list for this spike, checked at the moment of dialling. */
function allowedToDial(to: string): boolean {
  if (to === env.menuNumber) return true;
  // The optional outside menu: US number, not premium rate, not a short code.
  return to !== '' && to === env.realIvrNumber && /^\+1(?!900|976)\d{10}$/.test(to);
}

export async function createCall(opts: { to: string; url: string; statusCallback: string; timeLimitS: number; sendDigits?: string }): Promise<string> {
  if (!allowedToDial(opts.to)) throw new Error('number is not on the spike allow-list');
  if (opts.sendDigits != null && !/^[0-9*#wW]{1,32}$/.test(opts.sendDigits)) throw new Error('SendDigits must be 1 to 32 of 0-9 * # w W');
  const body = await twilio('POST', '/Calls.json', {
    ...(opts.sendDigits ? { SendDigits: opts.sendDigits } : {}),
    To: opts.to,
    From: env.assistantNumber,
    Url: opts.url,
    Method: 'POST',
    StatusCallback: opts.statusCallback,
    StatusCallbackMethod: 'POST',
    TimeLimit: String(opts.timeLimitS),
  });
  return body.sid;
}

export async function updateCall(sid: string, params: Record<string, string>): Promise<void> {
  await twilio('POST', `/Calls/${sid}.json`, params);
}

/** Error codes Twilio recorded for a call (messages are redacted). */
export async function callErrors(sid: string): Promise<string[]> {
  const body = await twilio('GET', `/Calls/${sid}/Notifications.json`);
  return (body.notifications ?? []).map((n: any) => `${n.error_code}: ${redact(String(n.message_text ?? '')).slice(0, 200)}`);
}

export function twilioSignature(url: string, params: Record<string, string>): string {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return crypto.createHmac('sha1', env.authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
}

export function signatureOk(header: string | undefined, url: string, params: Record<string, string>): boolean {
  if (!header) return false;
  const expected = Buffer.from(twilioSignature(url, params));
  const given = Buffer.from(header);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}
