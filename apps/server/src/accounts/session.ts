// The sign-in session (task 15): no passwords, just a signed, HTTP-only
// cookie that names the account and when the session ends. The signature is
// HMAC-SHA256 with SESSION_SECRET, so a browser can't make or change one.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const SESSION_COOKIE = 'onhold_session';
export const SESSION_TTL_S = 30 * 24 * 60 * 60;
const ACCOUNT_ID = /^[0-9a-f]{32}$/;

function sign(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

export function sessionValue(secret: string, accountId: string, nowMs: number): string {
  const body = `${accountId}.${String(Math.floor(nowMs / 1000) + SESSION_TTL_S)}`;
  return `${body}.${sign(secret, body)}`;
}

// The account a valid, unexpired session cookie names, or null.
export function readSession(secret: string, req: IncomingMessage, nowMs: number): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name !== SESSION_COOKIE || value === undefined) continue;
    const [accountId = '', expires = '', mac = ''] = value.split('.');
    if (!ACCOUNT_ID.test(accountId) || !/^\d{1,12}$/.test(expires)) return null;
    const expected = Buffer.from(sign(secret, `${accountId}.${expires}`));
    const given = Buffer.from(mac);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    return Number(expires) * 1000 > nowMs ? accountId : null;
  }
  return null;
}

// Adds a Set-Cookie header without dropping one already set (the Anonymous_Id's).
export function appendCookie(res: ServerResponse, cookie: string): void {
  const had = res.getHeader('Set-Cookie');
  const list = had === undefined ? [] : Array.isArray(had) ? had : [String(had)];
  res.setHeader('Set-Cookie', [...list, cookie]);
}

export function setSession(res: ServerResponse, value: string): void {
  appendCookie(res, `${SESSION_COOKIE}=${value}; Max-Age=${String(SESSION_TTL_S)}; Path=/; HttpOnly; Secure; SameSite=Strict`);
}

export function clearSession(res: ServerResponse): void {
  appendCookie(res, `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`);
}
