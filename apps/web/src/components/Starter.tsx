// Starting a call from any page: the sample sticker, the landing page's
// button and the New call form share one starter, one way of saying why a
// start was refused, and the arrow on their buttons.
import { DIAL_RULE_TEXT, startRefusalText, type StartByNumberRequest, type StartRefusal, type StartRequest } from '@on-hold/protocol';
import { useState } from 'react';
import { useAccount } from '../calls/AccountProvider.tsx';
import { useCall } from '../calls/CallProvider.tsx';
import type { StartProblem } from '../calls/event-source.ts';
import { formatTime } from '../format.ts';
import { navigate } from '../router.ts';
import { Banner } from './Banner.tsx';
import { REVIEWER_TEXT } from './SignIn.tsx';

export const SIGN_IN_REQUIRED_TEXT = 'Calls to real companies need you signed in first. The sample call needs no sign-in.';
export const DEMO_ONLY_TEXT = REVIEWER_TEXT;
export const START_FAILED_TEXT = "The call couldn't start. Try again.";

// Names the cap and the reset time the refusal gives, in the words every
// screen uses (Req 2.6; call-engine Req 10.3 to 10.5).
export function refusalText(refusal: StartRefusal): string {
  return startRefusalText(refusal.cap, refusal.resetsAt === null ? null : formatTime(refusal.resetsAt));
}

// A live refusal in one plain line: a real-call cap, the dial rule a typed
// number broke, or sign-in.
export function problemText(problem: StartProblem): string {
  switch (problem.kind) {
    case 'cap': {
      const text = startRefusalText(problem.cap, problem.resetsAt === null ? null : formatTime(problem.resetsAt));
      return problem.cap === 'free_call_used' ? `${text} The sample call still works, free.` : text;
    }
    case 'dial_rule':
      return DIAL_RULE_TEXT[problem.rule];
    case 'not_listed':
      return DIAL_RULE_TEXT.not_on_list;
    case 'sign_in_required':
      return SIGN_IN_REQUIRED_TEXT;
    case 'demo_only':
      return DEMO_ONLY_TEXT;
  }
}

export type Outcome = {
  readonly refusal: StartRefusal | null;
  readonly problem: StartProblem | null;
  readonly failed: boolean;
};
const NO_OUTCOME: Outcome = { refusal: null, problem: null, failed: false };

export function OutcomeBanners({ outcome }: { readonly outcome: Outcome }) {
  // The link only where this page offers sign-in.
  const signIn = useAccount().state.status !== 'none';
  return (
    <>
      {outcome.refusal !== null && <Banner tone="error">{refusalText(outcome.refusal)}</Banner>}
      {outcome.problem !== null && (
        <Banner tone="error">
          {problemText(outcome.problem)}
          {outcome.problem.kind === 'sign_in_required' && signIn && (
            <>
              {' '}
              <a className="text-link" href="#sign-in">
                Sign in
              </a>
            </>
          )}
        </Banner>
      )}
      {outcome.failed && <Banner tone="error">{START_FAILED_TEXT}</Banner>}
    </>
  );
}

// The arrow on the call buttons: the signal heading down the line.
export function CallArrow({ className = 'demo-card__arrow', size = 28 }: { readonly className?: string; readonly size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path d="M5 14h16M15 7l7 7-7 7" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Starts a call and opens the Live call screen; a refusal or failure stays here to be shown.
export function useStarter() {
  const { start } = useCall();
  const [starting, setStarting] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(NO_OUTCOME);
  async function begin(request: StartRequest | StartByNumberRequest) {
    if (starting) return;
    setStarting(true);
    setOutcome(NO_OUTCOME);
    const result = await start(request);
    setStarting(false);
    if (result.ok) navigate('/app/call');
    else
      setOutcome({
        refusal: result.refusal,
        problem: result.problem ?? null,
        failed: result.refusal === null && result.problem === undefined,
      });
  }
  // The Account_Number goes only when one was typed (safety.md).
  const withAccount = (accountNumber: string | undefined) => (accountNumber !== undefined && accountNumber.trim() !== '' ? { accountNumber: accountNumber.trim() } : {});
  const run = (companyId: string, reason: string, accountNumber?: string) => begin({ companyId, reason: reason.trim(), ...withAccount(accountNumber) });
  const runNumber = (number: string, reason: string, accountNumber?: string) =>
    begin({
      number: number.trim(),
      reason: reason.trim(),
      ...withAccount(accountNumber),
    });
  return { starting, outcome, run, runNumber };
}
