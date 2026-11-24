// THROWAWAY spike code. Minimal Twilio REST calls, request-signature checks and the spend gate.
import crypto from 'node:crypto';
import { env, redact, ALLOWED_TO_DIAL } from './env.ts';

const apiBase = `https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}`;
const auth = 'Basic ' + Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64');

async function request(method: 'GET' | 'POST' | 'DELETE', url: string, params?: Record<string, string>): Promise<any> {
  const res = await fetch(url, {
    method,
    headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? new URLSearchParams(params) : undefined,
  });
  if (res.status === 204) return {};
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const where = new URL(url).pathname.replace(/(AC|CA|PN|SK)\w{32}/g, '$1…');
    throw new Error(`Twilio ${method} ${where} failed: ${res.status} code ${body.code} ${redact(String(body.message ?? ''))}`);
  }
  return body;
}
const api = (method: 'GET' | 'POST' | 'DELETE', p: string, params?: Record<string, string>) => request(method, apiBase + p, params);

// ---------- the test menu's number (the only number whose settings we change) ----------
export interface NumberConfig { sid: string; voiceUrl: string; voiceMethod: string }

export async function getMenuNumber(): Promise<NumberConfig> {
  const body = await api('GET', `/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(env.menuNumber)}`);
  const matches = (body.incoming_phone_numbers ?? []).filter((n: any) => n.phone_number === env.menuNumber);
  if (matches.length !== 1) throw new Error(`expected one exact match for the test menu's number, found ${matches.length}`);
  return { sid: matches[0].sid, voiceUrl: matches[0].voice_url ?? '', voiceMethod: matches[0].voice_method ?? 'POST' };
}

export async function setMenuVoiceUrl(sid: string, voiceUrl: string, voiceMethod = 'POST'): Promise<void> {
  const current = await api('GET', `/IncomingPhoneNumbers/${sid}.json`);
  if (current.phone_number !== env.menuNumber) throw new Error('refusing to update a number that is not the test menu');
  await api('POST', `/IncomingPhoneNumbers/${sid}.json`, { VoiceUrl: voiceUrl, VoiceMethod: voiceMethod });
}

// ---------- calls ----------
export async function createCall(opts: { to: string; url: string; statusCallback: string; timeLimitS: 60 | 90 }): Promise<string> {
  if (!ALLOWED_TO_DIAL.has(opts.to)) throw new Error('number is not on the spike allow-list');
  // StatusCallbackEvent must be repeated, one value each (a space-separated string gives warning 21626).
  const form = new URLSearchParams({
    To: opts.to,
    From: env.assistantNumber,
    Url: opts.url,
    Method: 'POST',
    StatusCallback: opts.statusCallback,
    StatusCallbackMethod: 'POST',
    TimeLimit: String(opts.timeLimitS),
  });
  for (const e of ['initiated', 'ringing', 'answered', 'completed']) form.append('StatusCallbackEvent', e);
  const res = await fetch(`${apiBase}/Calls.json`, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twilio POST /Calls.json failed: ${res.status} code ${body.code} ${redact(String(body.message ?? ''))}`);
  return body.sid;
}

export const updateCall = (sid: string, params: Record<string, string>) => api('POST', `/Calls/${sid}.json`, params);
export const fetchCall = (sid: string) => api('GET', `/Calls/${sid}.json`);
export const childCalls = (parentSid: string) => api('GET', `/Calls.json?ParentCallSid=${parentSid}`).then((b) => b.calls ?? []);

export async function callErrors(sid: string): Promise<string[]> {
  const body = await api('GET', `/Calls/${sid}/Notifications.json`);
  return (body.notifications ?? []).map((n: any) => `${n.error_code}: ${redact(String(n.message_text ?? '')).slice(0, 200)}`);
}

// ---------- usage (read-only) ----------
export async function todayTotalPrice(): Promise<{ price: number; date: string }> {
  const body = await api('GET', '/Usage/Records/Today.json?Category=totalprice');
  const r = (body.usage_records ?? [])[0];
  return { price: Number(r?.price ?? 0), date: String(r?.start_date ?? '') };
}

export async function dailyTotalPrice(date: string): Promise<number> {
  const body = await api('GET', `/Usage/Records/Daily.json?Category=totalprice&StartDate=${date}&EndDate=${date}`);
  return Number((body.usage_records ?? [])[0]?.price ?? 0);
}

// ---------- API key for the browser SDK's access tokens ----------
export async function createApiKey(friendlyName: string): Promise<{ sid: string; secret: string }> {
  const body = await request('POST', 'https://iam.twilio.com/v1/Keys', { AccountSid: env.accountSid, FriendlyName: friendlyName });
  return { sid: body.sid, secret: body.secret };
}
export const deleteApiKey = (sid: string) => request('DELETE', `https://iam.twilio.com/v1/Keys/${sid}`);
export const fetchApiKey = (sid: string) => request('GET', `https://iam.twilio.com/v1/Keys/${sid}`);

// ---------- X-Twilio-Signature ----------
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
