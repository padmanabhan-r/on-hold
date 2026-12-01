// Sign-in for real calls (call-engine task 15), as the live server offers it:
// a phone number, a code sent to it by text, then a signed, HTTP-only session
// cookie the page never reads. The demo needs none of it. The full number
// stays on the server; the page shows only the masked one it sends back.
export type JoinBy = 'phone' | 'browser';

export interface AccountView {
  readonly phone: string; // masked by the server, last two digits shown
  readonly joinBy: JoinBy;
  readonly reviewer: boolean; // may place demo calls only
}

export type CodeProblem = 'not_a_number' | 'unsupported_country' | 'rate_limit' | 'unavailable' | 'refused';

export interface AccountApi {
  // null when signed out. Throws when the server offers no sign-in.
  me(): Promise<AccountView | null>;
  sendCode(phone: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: CodeProblem }>;
  // null for a wrong or expired code.
  verify(phone: string, code: string): Promise<AccountView | null>;
  signOut(): Promise<void>;
  setJoinBy(joinBy: JoinBy): Promise<AccountView | null>;
}

const PROBLEMS: readonly CodeProblem[] = ['not_a_number', 'unsupported_country', 'rate_limit', 'unavailable', 'refused'];

function viewOf(value: unknown): AccountView | null {
  const view = (value as { account?: Partial<AccountView> } | null)?.account;
  if (typeof view?.phone !== 'string' || (view.joinBy !== 'phone' && view.joinBy !== 'browser') || typeof view.reviewer !== 'boolean') return null;
  return { phone: view.phone, joinBy: view.joinBy, reviewer: view.reviewer };
}

async function jsonOf(res: Response): Promise<unknown> {
  if (!(res.headers.get('content-type') ?? '').includes('json')) return null;
  return res.json().catch(() => null);
}

export function httpAccountApi(baseUrl: string, fetcher: (url: string, init: RequestInit) => Promise<Response>): AccountApi {
  const post = (path: string, body: unknown) =>
    fetcher(`${baseUrl}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  return {
    async me() {
      const res = await fetcher(`${baseUrl}/api/me`, { method: 'GET', credentials: 'include' });
      const body = await jsonOf(res);
      // A server without sign-in answers this path with the page itself.
      if (!res.ok || body === null || typeof (body as { signedIn?: unknown }).signedIn !== 'boolean') throw new Error('Sign-in is not offered here.');
      return (body as { signedIn: boolean }).signedIn ? viewOf(body) : null;
    },
    async sendCode(phone) {
      const res = await post('/api/auth/code', { phone });
      if (res.status === 202) return { ok: true };
      if (res.status === 429) return { ok: false, problem: 'rate_limit' };
      const error = (await jsonOf(res) as { error?: unknown } | null)?.error;
      const problem = PROBLEMS.find((p) => p === error);
      return { ok: false, problem: problem ?? (res.status === 400 ? 'not_a_number' : 'unavailable') };
    },
    async verify(phone, code) {
      const res = await post('/api/auth/verify', { phone, code });
      return res.ok ? viewOf(await jsonOf(res)) : null;
    },
    async signOut() {
      await post('/api/auth/sign-out', {});
    },
    async setJoinBy(joinBy) {
      const res = await post('/api/me', { joinBy });
      return res.ok ? viewOf(await jsonOf(res)) : null;
    },
  };
}
