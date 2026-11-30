// The Anonymous_Id (call-engine Req 10.1): a random 128-bit id for a browser
// that has not signed in, kept in an HttpOnly, Secure, SameSite=Strict cookie.
// A missing or malformed cookie gets a new id.
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { appendCookie } from '../accounts/session.ts';

export const ANON_COOKIE = 'onhold_anon';
const ANON_ID = /^[0-9a-f]{32}$/;
const ONE_YEAR_S = 365 * 24 * 60 * 60;

export function readAnonymousId(req: IncomingMessage): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === ANON_COOKIE && value !== undefined && ANON_ID.test(value)) return value;
  }
  return null;
}

export function anonymousId(req: IncomingMessage, res: ServerResponse): string {
  const known = readAnonymousId(req);
  if (known !== null) return known;
  const id = randomBytes(16).toString('hex');
  appendCookie(res, `${ANON_COOKIE}=${id}; Max-Age=${ONE_YEAR_S}; Path=/; HttpOnly; Secure; SameSite=Strict`);
  return id;
}
