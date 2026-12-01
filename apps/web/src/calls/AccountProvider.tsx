// Who is signed in, for real calls. The recorded demo has no accounts, and a
// live server without sign-in offers none; then the screens show no sign-in.
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AccountApi, AccountView, CodeProblem, JoinBy } from './account.ts';

export type AccountState =
  | { readonly status: 'none' } // no sign-in on this build or server
  | { readonly status: 'checking' }
  | { readonly status: 'signed-out' }
  | { readonly status: 'signed-in'; readonly view: AccountView };

export interface AccountContextValue {
  readonly state: AccountState;
  sendCode(phone: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: CodeProblem }>;
  verify(phone: string, code: string): Promise<boolean>;
  signOut(): Promise<void>;
  setJoinBy(joinBy: JoinBy): Promise<boolean>;
}

const NONE: AccountState = { status: 'none' };
const AccountContext = createContext<AccountContextValue | null>(null);

export function useAccount(): AccountContextValue {
  const value = use(AccountContext);
  if (value === null) throw new Error('useAccount() needs an <AccountProvider> above it');
  return value;
}

// How a person answering reaches you on this call: the demo always rings the
// page; a real call rings your phone when you chose that.
export function joinsByPhone(state: AccountState, realCall: boolean): boolean {
  return realCall && state.status === 'signed-in' && state.view.joinBy === 'phone';
}

export function AccountProvider({ api, children }: { readonly api: AccountApi | null; readonly children: ReactNode }) {
  const [state, setState] = useState<AccountState>(api === null ? NONE : { status: 'checking' });

  useEffect(() => {
    if (api === null) return undefined;
    let cancelled = false;
    api
      .me()
      .then((view) => {
        if (!cancelled) setState(view === null ? { status: 'signed-out' } : { status: 'signed-in', view });
      })
      .catch(() => {
        if (!cancelled) setState(NONE);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const sendCode = useCallback(
    async (phone: string) => {
      if (api === null) return { ok: false as const, problem: 'unavailable' as const };
      try {
        return await api.sendCode(phone);
      } catch {
        return { ok: false as const, problem: 'unavailable' as const };
      }
    },
    [api],
  );

  const verify = useCallback(
    async (phone: string, code: string) => {
      if (api === null) return false;
      const view = await api.verify(phone, code).catch(() => null);
      if (view === null) return false;
      setState({ status: 'signed-in', view });
      return true;
    },
    [api],
  );

  const signOut = useCallback(async () => {
    if (api === null) return;
    await api.signOut().catch(() => undefined);
    setState({ status: 'signed-out' });
  }, [api]);

  const setJoinBy = useCallback(
    async (joinBy: JoinBy) => {
      if (api === null) return false;
      const view = await api.setJoinBy(joinBy).catch(() => null);
      if (view === null) return false;
      setState({ status: 'signed-in', view });
      return true;
    },
    [api],
  );

  const value = useMemo<AccountContextValue>(() => ({ state, sendCode, verify, signOut, setJoinBy }), [state, sendCode, verify, signOut, setJoinBy]);
  return <AccountContext value={value}>{children}</AccountContext>;
}
