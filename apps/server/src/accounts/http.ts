// The sign-in endpoints (task 15):
//   POST /api/auth/code      { phone }        a code by SMS (the reviewer gets none)
//   POST /api/auth/verify    { phone, code }  signs in: sets the session cookie
//   POST /api/auth/sign-out                  clears it
//   GET  /api/me                             { signedIn, account? } with the number masked
//   POST /api/me             { joinBy }       'phone' or 'browser' for real calls
// Each is rate limited per IP, a code send also per number, and a POST must
// come from one of the app's own origins.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Accounts } from './accounts.ts';
import { clearSession, setSession } from './session.ts';

export interface AccountsHttpDeps {
  readonly accounts: Accounts;
  readonly rate: { hit(key: string): { readonly ok: boolean } }; // per IP
  readonly codeRate: { hit(key: string): { readonly ok: boolean } }; // per number
  readonly clientIp: (req: IncomingMessage) => string;
  readonly allowedOrigins: readonly string[];
}

const PATHS = new Set(['/api/auth/code', '/api/auth/verify', '/api/auth/sign-out', '/api/me']);

function json(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function fields(raw: string | null, names: readonly string[]): Record<string, string> | null {
  if (raw === null) return null;
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!names.includes(key) || typeof value !== 'string' || value.length > 40) return null;
    out[key] = value;
  }
  return names.every((n) => n in out) ? out : null;
}

// Handles the sign-in paths; returns false for any other path.
export async function handleAccounts(deps: AccountsHttpDeps, req: IncomingMessage, res: ServerResponse, body: () => Promise<string | null>): Promise<boolean> {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (!PATHS.has(path)) return false;
  if (!deps.rate.hit(deps.clientIp(req)).ok) return (json(res, 429, { error: 'rate_limit' }), true);
  const { accounts } = deps;
  if (path === '/api/me' && req.method === 'GET') {
    const account = await accounts.current(req);
    json(res, 200, account === null ? { signedIn: false } : { signedIn: true, account: accounts.view(account) });
    return true;
  }
  if (req.method !== 'POST') return (json(res, 405, { error: 'method_not_allowed' }), true);
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !deps.allowedOrigins.includes(origin)) return (json(res, 403, { error: 'origin' }), true);
  switch (path) {
    case '/api/auth/code': {
      const input = fields(await body(), ['phone']);
      if (input === null) return (json(res, 400, { error: 'invalid_request' }), true);
      if (!deps.codeRate.hit(input.phone?.replace(/\D/g, '') ?? '').ok) return (json(res, 429, { error: 'rate_limit' }), true);
      const sent = await accounts.sendCode(input.phone ?? '');
      if (sent.ok) json(res, 202, { ok: true });
      else json(res, sent.problem === 'unavailable' ? 503 : sent.problem === 'refused' ? 502 : 400, { ok: false, error: sent.problem });
      return true;
    }
    case '/api/auth/verify': {
      const input = fields(await body(), ['phone', 'code']);
      if (input === null) return (json(res, 400, { error: 'invalid_request' }), true);
      const account = await accounts.signIn(input.phone ?? '', input.code ?? '');
      if (account === null) return (json(res, 401, { ok: false, error: 'wrong_code' }), true);
      setSession(res, accounts.session(account));
      json(res, 200, { ok: true, account: accounts.view(account) });
      return true;
    }
    case '/api/auth/sign-out':
      clearSession(res);
      json(res, 200, { ok: true });
      return true;
    default: {
      const account = await accounts.current(req);
      if (account === null) return (json(res, 401, { error: 'sign_in_required' }), true);
      const input = fields(await body(), ['joinBy']);
      if (input === null || (input.joinBy !== 'phone' && input.joinBy !== 'browser')) return (json(res, 400, { error: 'invalid_request' }), true);
      const next = await accounts.setJoinBy(account, input.joinBy);
      json(res, next === null ? 404 : 200, next === null ? { error: 'not_found' } : { ok: true, account: accounts.view(next) });
      return true;
    }
  }
}
