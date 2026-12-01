// New call, the app's first page (Req 7, 2.6, 10.4): today's demo card,
// glowing, as the main action, then your own call with the company list.
// While a call is live, Back to your call takes the demo card's place.
import {
  ACCOUNT_NUMBER_MAX_CHARS,
  ACCOUNT_NUMBER_PROBLEM_TEXT,
  checkAccountNumber,
  DIAL_RULE_TEXT,
  startRefusalText,
  type StartByNumberRequest,
  type StartRefusal,
  type StartRequest,
} from '@on-hold/protocol';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY, REASON_MAX, REASON_MIN, reasonIsValid } from '../companies.ts';
import type { StartProblem } from '../calls/event-source.ts';
import { Banner } from '../components/Banner.tsx';
import { SignIn } from '../components/SignIn.tsx';
import { useAccount } from '../calls/AccountProvider.tsx';
import { formatTime } from '../format.ts';
import { readTarget } from '../own-call.ts';
import { navigate } from '../router.ts';

export const NEW_CALL_TITLE = 'New call';
export const DEMO_BUTTON = 'Call Cobweb Lane';
export const DEMO_FACTS = 'Recorded demo · Fictional company · Simulated agent · About a minute · No sign-up';
export const INSECURE_TEXT = "Install and notifications aren't available on this connection.";
export const REASON_ERROR = `The reason must be ${String(REASON_MIN)} to ${String(REASON_MAX)} characters.`;
export const START_FAILED_TEXT = "The call couldn't start. Try again.";
export const COVERAGE_TEXT = 'Customer-service lines in the US and Canada';
export const OWN_EMPTY_TEXT = 'Pick a company from the list or type its customer-service number.';
export const OWN_REASON_TEXT = 'Say in a line what the call is about, up to 200 characters.';
export const OWN_BAD_NUMBER_TEXT = 'Type a 10-digit US or Canadian number, or pick a company from the list.';
export const OWN_UNKNOWN_TEXT = "That company isn't on the list yet. Type its customer-service number instead.";
export const SIGN_IN_REQUIRED_TEXT = 'Real helplines need you signed in first. The demo needs no sign-in.';
export const DEMO_ONLY_TEXT = 'This account can place demo calls only.';
export const SIGN_IN_FIRST_TEXT = 'Real helplines need sign-in first, above. The demo never does.';
export const ACCOUNT_HINT_TEXT = 'Entered only if the company’s phone menu asks for it, on this call only. Never saved or shown.';
export const NUMBER_WAY_OUT_TEXT = 'Pick a company from the list, or try the Cobweb Lane demo.';
export const OWN_NUMBER_TEXT =
  'Calls to a number you type open with sign-up, which isn’t ready yet. Before it dials, On Hold checks every number against its list of customer-service lines. Until then, try the Cobweb Lane demo.';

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
      return problem.cap === 'free_call_used' ? `${text} The demo still works, free.` : text;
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

type Outcome = { readonly refusal: StartRefusal | null; readonly problem: StartProblem | null; readonly failed: boolean };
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

// The arrow on the demo button: the signal heading down the line.
export function CallArrow() {
  return (
    <svg className="demo-card__arrow" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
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
    else setOutcome({ refusal: result.refusal, problem: result.problem ?? null, failed: result.refusal === null && result.problem === undefined });
  }
  // The Account_Number goes only when one was typed (safety.md).
  const withAccount = (accountNumber: string | undefined) => (accountNumber !== undefined && accountNumber.trim() !== '' ? { accountNumber: accountNumber.trim() } : {});
  const run = (companyId: string, reason: string, accountNumber?: string) => begin({ companyId, reason: reason.trim(), ...withAccount(accountNumber) });
  const runNumber = (number: string, reason: string, accountNumber?: string) =>
    begin({ number: number.trim(), reason: reason.trim(), ...withAccount(accountNumber) });
  return { starting, outcome, run, runNumber };
}

function DemoCard() {
  const { live } = useCall();
  const { starting, outcome, run } = useStarter();
  const [reason, setReason] = useState(DEMO_COMPANY.defaultReason);
  const ids = { title: useId(), facts: useId(), reason: useId(), error: useId() };
  const valid = reasonIsValid(reason);
  return (
    <section className="demo-card" aria-labelledby={ids.title} data-live={live ? 'yes' : 'no'}>
      {live ? (
        <button type="button" className="demo-card__call" onClick={() => navigate('/app/call')}>
          <span className="demo-card__light" aria-hidden="true" />
          Back to your call
          <CallArrow />
        </button>
      ) : (
        <button
          type="button"
          className="demo-card__call"
          disabled={!valid}
          aria-busy={starting}
          aria-describedby={valid ? ids.facts : `${ids.facts} ${ids.error}`}
          onClick={() => void run(DEMO_COMPANY.id, reason)}
        >
          <span className="demo-card__light" aria-hidden="true" />
          {DEMO_BUTTON}
          <CallArrow />
        </button>
      )}
      <h2 className="demo-card__company" id={ids.title}>
        {DEMO_COMPANY.name} <span className="tag">Fictional</span>
      </h2>
      <p className="demo-card__facts" id={ids.facts}>
        {DEMO_FACTS.split(' · ').map((fact, i) => (
          <span key={fact}>
            {i > 0 && ' · '}
            <span className="demo-card__fact">{fact}</span>
          </span>
        ))}
      </p>
      <label className="field-label" htmlFor={ids.reason}>
        Why you’re calling
      </label>
      <input
        id={ids.reason}
        className="field"
        type="text"
        value={reason}
        autoComplete="off"
        aria-invalid={!valid}
        aria-describedby={valid ? undefined : ids.error}
        onChange={(event) => setReason(event.target.value)}
      />
      {!valid && (
        <p className="field-error" id={ids.error}>
          {REASON_ERROR}
        </p>
      )}
      <OutcomeBanners outcome={outcome} />
    </section>
  );
}

// A refusal of the number typed: shown at the number field, with a way on.
function numberProblem(problem: StartProblem | null): boolean {
  return problem?.kind === 'dial_rule' || problem?.kind === 'not_listed';
}

function OwnCall() {
  const { live, companies, dialsNumbers } = useCall();
  const signedOut = useAccount().state.status === 'signed-out';
  const { starting, outcome, run, runNumber } = useStarter();
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [account, setAccount] = useState('');
  // A message about the form, tied to the field it is about.
  const [note, setNote] = useState<{
    readonly tone: 'info' | 'error';
    readonly text: string;
    readonly field: 'target' | 'reason' | 'account';
  } | null>(null);
  const fields = { target: useRef<HTMLInputElement>(null), reason: useRef<HTMLInputElement>(null), account: useRef<HTMLInputElement>(null) };
  const ids = {
    title: useId(),
    target: useId(),
    coverage: useId(),
    reason: useId(),
    account: useId(),
    accountHint: useId(),
    companies: useId(),
    note: useId(),
  };
  function refuse(field: 'target' | 'reason' | 'account', text: string) {
    setNote({ tone: 'error', text, field });
    fields[field].current?.focus();
  }
  // The server refused the typed number: say why at the field, and how to go on.
  const targetField = fields.target;
  useEffect(() => {
    if (outcome.problem === null || !numberProblem(outcome.problem)) return;
    setNote({ tone: 'error', text: `${problemText(outcome.problem)} ${NUMBER_WAY_OUT_TEXT}`, field: 'target' });
    targetField.current?.focus();
  }, [outcome, targetField]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (live || starting) return;
    const read = readTarget(target, companies);
    switch (read.kind) {
      case 'empty':
        refuse('target', OWN_EMPTY_TEXT);
        return;
      case 'bad-number':
        refuse('target', OWN_BAD_NUMBER_TEXT);
        return;
      case 'unknown-company':
        refuse('target', OWN_UNKNOWN_TEXT);
        return;
      case 'number':
        // The recorded demo sends a typed number nowhere. A live build sends
        // it as typed; the server checks it and dials its own list's number.
        if (!dialsNumbers) {
          setNote({ tone: 'info', text: OWN_NUMBER_TEXT, field: 'target' });
          return;
        }
        if (!reasonIsValid(reason)) {
          refuse('reason', OWN_REASON_TEXT);
          return;
        }
        if (!accountIsValid()) return;
        setNote(null);
        void runNumber(target, reason, account);
        return;
      case 'company':
        if (!reasonIsValid(reason)) {
          refuse('reason', OWN_REASON_TEXT);
          return;
        }
        if (!accountIsValid()) return;
        setNote(null);
        void run(read.company.id, reason, account);
    }
  }
  // An empty field is fine: the number is optional.
  function accountIsValid(): boolean {
    if (account.trim() === '') return true;
    const checked = checkAccountNumber(account);
    if (checked.ok) return true;
    refuse('account', ACCOUNT_NUMBER_PROBLEM_TEXT[checked.problem]);
    return false;
  }
  return (
    <section className="own-call" aria-labelledby={ids.title}>
      <h2 className="section-head" id={ids.title}>
        Your own call
      </h2>
      <form className="own-call__form" noValidate onSubmit={submit}>
        <div className="own-call__field">
          <label className="field-label" htmlFor={ids.target}>
            Company or customer-service number
          </label>
          <p className="field-hint" id={ids.coverage}>
            <span className="field-hint__mark" aria-hidden="true" />
            {COVERAGE_TEXT}
          </p>
          <input
            ref={fields.target}
            id={ids.target}
            className="field"
            type="text"
            inputMode="text"
            autoComplete="off"
            placeholder={dialsNumbers ? 'Cobweb Lane, or a toll-free number' : 'Cobweb Lane, or a +1 number'}
            value={target}
            aria-invalid={note?.tone === 'error' && note.field === 'target'}
            aria-describedby={note?.field === 'target' ? `${ids.coverage} ${ids.note}` : ids.coverage}
            onChange={(event) => {
              setTarget(event.target.value);
              setNote(null);
            }}
          />
          <div className="own-call__pick">
            <span className="own-call__pick-label" id={ids.companies}>
              On the list
            </span>
            <ul className="company-list" aria-labelledby={ids.companies}>
              {companies.map((company) => (
                <li key={company.id} className="company-list__item">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={target === company.name}
                    onClick={() => {
                      setTarget(company.name);
                      setNote(null);
                    }}
                  >
                    {company.name}
                    {company.fictional && (
                      <>
                        {' '}
                        <span className="tag">Fictional</span>
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="own-call__field">
          <label className="field-label" htmlFor={ids.reason}>
            What it’s about, in one line
          </label>
          <input
            ref={fields.reason}
            id={ids.reason}
            className="field"
            type="text"
            autoComplete="off"
            placeholder="I was charged twice and need a refund"
            value={reason}
            aria-invalid={note?.tone === 'error' && note.field === 'reason'}
            aria-describedby={note?.field === 'reason' ? ids.note : undefined}
            onChange={(event) => {
              setReason(event.target.value);
              setNote(null);
            }}
          />
        </div>
        <div className="own-call__field">
          <label className="field-label" htmlFor={ids.account}>
            Account or reference number <span className="field-label__optional">optional</span>
          </label>
          <p className="field-hint" id={ids.accountHint}>
            <span className="field-hint__mark" aria-hidden="true" />
            {ACCOUNT_HINT_TEXT}
          </p>
          <input
            ref={fields.account}
            id={ids.account}
            className="field"
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={ACCOUNT_NUMBER_MAX_CHARS}
            placeholder="For example 4471-2290"
            value={account}
            aria-invalid={note?.tone === 'error' && note.field === 'account'}
            aria-describedby={note?.field === 'account' ? `${ids.accountHint} ${ids.note}` : ids.accountHint}
            onChange={(event) => {
              setAccount(event.target.value);
              setNote(null);
            }}
          />
        </div>
        {note !== null && (
          <div className="own-call__note" id={ids.note}>
            <Banner tone={note.tone}>{note.text}</Banner>
          </div>
        )}
        <OutcomeBanners outcome={numberProblem(outcome.problem) ? { ...outcome, problem: null } : outcome} />
        {signedOut && !live && (
          <p className="field-hint">
            <span className="field-hint__mark" aria-hidden="true" />
            {SIGN_IN_FIRST_TEXT}
          </p>
        )}
        <div className="own-call__go">
          <button type="submit" className="button button--primary" disabled={live} aria-busy={starting}>
            Start my call
          </button>
          {live && <p className="own-call__busy">One call at a time. Your call is still under way.</p>}
        </div>
      </form>
    </section>
  );
}

export interface NewCallScreenProps {
  readonly secureContext: boolean;
}

export function NewCallScreen({ secureContext }: NewCallScreenProps) {
  return (
    <main className="page new-call" id="main">
      <h1 className="page-title">{NEW_CALL_TITLE}</h1>
      <p className="lede">
        The demo calls Cobweb Lane, a fictional company, in one tap. Or name a company and say what the call is about.
      </p>
      <div className="new-call__demo">
        <DemoCard />
      </div>
      <SignIn />
      <OwnCall />
      {!secureContext && <Banner tone="info">{INSECURE_TEXT}</Banner>}
    </main>
  );
}
