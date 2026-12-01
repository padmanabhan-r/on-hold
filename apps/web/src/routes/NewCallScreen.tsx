// New call, the app's first page (Req 7, 2.6, 10.4). Two clear ways in, one
// at a time: "Call a company", for a real customer-service line (sign in,
// pick or type who to call, one line about it, how to join), and "Try a
// sample call", the Cobweb Lane demo that needs no sign-in. On a laptop a
// short "how a call goes" sits beside the form. While a call is live, the
// page leads back to it instead.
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
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY, REASON_MAX, REASON_MIN, reasonIsValid, type Company } from '../companies.ts';
import type { StartProblem } from '../calls/event-source.ts';
import { Banner } from '../components/Banner.tsx';
import { JoinChoice, REVIEWER_TEXT, SignedInBar, SignInForm } from '../components/SignIn.tsx';
import { useAccount } from '../calls/AccountProvider.tsx';
import { formatTime } from '../format.ts';
import { readTarget } from '../own-call.ts';
import { navigate } from '../router.ts';

export const NEW_CALL_TITLE = 'New call';
export const COMPANY_TAB = 'Call a company';
export const SAMPLE_TAB = 'Try a sample call';
export const DEMO_BUTTON = 'Start the sample call';
export const REASON_LABEL = 'What the call is about';
export const TARGET_LABEL = 'Who should On Hold call?';
export const ACCOUNT_LABEL = 'Your account number with them';
export const ADD_ACCOUNT_BUTTON = 'Add your account number with them (optional)';
export const SAMPLE_LIVE_TEXT =
  'A made-up power company with a spooky phone menu. On Hold calls it for real: it presses the keys, waits on hold, and rings this page when Morgan, a simulated agent, picks up. About two minutes. No sign-in.';
export const SAMPLE_RECORDED_TEXT =
  'A made-up power company with a spooky phone menu. Watch a recorded call: On Hold presses the keys, waits on hold, and rings this page when Morgan, a simulated agent, picks up. About a minute. No sign-in.';
export const COMPANY_INTRO_TEXT = 'On Hold calls customer-service lines in the US and Canada, waits on hold for you, and rings you when a person picks up. Sign in first. Your first call is free.';
export const PREVIEW_TEXT = 'Calls to real companies run in the full app. This preview plays a recorded sample call.';
export const INSECURE_TEXT = "Install and notifications aren't available on this connection.";
export const REASON_ERROR = `The reason must be ${String(REASON_MIN)} to ${String(REASON_MAX)} characters.`;
export const START_FAILED_TEXT = "The call couldn't start. Try again.";
export const COVERAGE_TEXT = 'Pick a company, or type their customer-service number. US and Canada only.';
export const OWN_EMPTY_TEXT = 'Pick a company, or type their customer-service number.';
export const OWN_REASON_TEXT = 'Say in a line what the call is about, up to 200 characters.';
export const OWN_BAD_NUMBER_TEXT = 'Type a 10-digit US or Canadian number, or pick a company.';
export const OWN_UNKNOWN_TEXT = "That company isn't on the list yet. Type its customer-service number instead.";
export const SIGN_IN_REQUIRED_TEXT = 'Calls to real companies need you signed in first. The sample call needs no sign-in.';
export const DEMO_ONLY_TEXT = REVIEWER_TEXT;
export const ACCOUNT_HINT_TEXT = 'Only if their phone menu asks for it. On Hold types it in on this call, and never saves it.';
export const NUMBER_WAY_OUT_TEXT = 'Pick a company from the list, or try the sample call.';
export const BUSY_TEXT = 'Your call is still going. One call at a time.';
export const BACK_BUTTON = 'Back to your call';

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

type Outcome = {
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

// The sample call: Cobweb Lane, one tap, no sign-in.
function SamplePanel() {
  const { dialsNumbers } = useCall();
  const { starting, outcome, run } = useStarter();
  const [reason, setReason] = useState(DEMO_COMPANY.defaultReason);
  const ids = {
    title: useId(),
    about: useId(),
    reason: useId(),
    error: useId(),
  };
  const valid = reasonIsValid(reason);
  return (
    <section className="sample" aria-labelledby={ids.title}>
      <h2 className="panel-head" id={ids.title}>
        {DEMO_COMPANY.name} <span className="tag">Fictional</span>
      </h2>
      <p className="panel-lede" id={ids.about}>
        {dialsNumbers ? SAMPLE_LIVE_TEXT : SAMPLE_RECORDED_TEXT}
      </p>
      <div className="form-field">
        <label className="field-label" htmlFor={ids.reason}>
          {REASON_LABEL}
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
      </div>
      <button type="button" className="demo-card__call" disabled={!valid} aria-busy={starting} aria-describedby={ids.about} onClick={() => void run(DEMO_COMPANY.id, reason)}>
        <span className="demo-card__light" aria-hidden="true" />
        {DEMO_BUTTON}
        <CallArrow />
      </button>
      <OutcomeBanners outcome={outcome} />
    </section>
  );
}

// A refusal of the number typed: shown at the number field, with a way on.
function numberProblem(problem: StartProblem | null): boolean {
  return problem?.kind === 'dial_rule' || problem?.kind === 'not_listed';
}

// The call button names who it calls once that's clear.
function callLabel(target: string, companies: readonly Company[]): string {
  const read = readTarget(target, companies);
  return read.kind === 'company' ? `Call ${read.company.name}` : 'Start the call';
}

// Who to call, what it's about, an optional account number, how to join, and the one button.
function CompanyForm({ onSample }: { readonly onSample: () => void }) {
  const { companies } = useCall();
  const { starting, outcome, run, runNumber } = useStarter();
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [account, setAccount] = useState('');
  const [showAccount, setShowAccount] = useState(false);
  // A message about the form, tied to the field it is about.
  const [note, setNote] = useState<{
    readonly tone: 'info' | 'error';
    readonly text: string;
    readonly field: 'target' | 'reason' | 'account';
  } | null>(null);
  const fields = {
    target: useRef<HTMLInputElement>(null),
    reason: useRef<HTMLInputElement>(null),
    account: useRef<HTMLInputElement>(null),
  };
  const ids = {
    target: useId(),
    coverage: useId(),
    reason: useId(),
    account: useId(),
    accountHint: useId(),
    note: useId(),
  };
  // The sample is its own tab; this list holds real companies only.
  const real = companies.filter((company) => !company.fictional);
  function refuse(field: 'target' | 'reason' | 'account', text: string) {
    setNote({ tone: 'error', text, field });
    fields[field].current?.focus();
  }
  // The server refused the typed number: say why at the field, and how to go on.
  const targetField = fields.target;
  useEffect(() => {
    if (outcome.problem === null || !numberProblem(outcome.problem)) return;
    setNote({
      tone: 'error',
      text: `${problemText(outcome.problem)} ${NUMBER_WAY_OUT_TEXT}`,
      field: 'target',
    });
    targetField.current?.focus();
  }, [outcome, targetField]);
  // An empty field is fine: the number is optional.
  const accountField = fields.account;
  useEffect(() => {
    if (showAccount) accountField.current?.focus();
  }, [showAccount, accountField]);
  function accountIsValid(): boolean {
    if (account.trim() === '') return true;
    const checked = checkAccountNumber(account);
    if (checked.ok) return true;
    refuse('account', ACCOUNT_NUMBER_PROBLEM_TEXT[checked.problem]);
    return false;
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (starting) return;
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
        // Sent as typed; the server checks it and dials its own list's number (safety.md).
        if (!reasonIsValid(reason)) {
          refuse('reason', OWN_REASON_TEXT);
          return;
        }
        if (!accountIsValid()) return;
        setNote(null);
        void runNumber(target, reason, account);
        return;
      case 'company':
        if (read.company.fictional) {
          onSample();
          return;
        }
        if (!reasonIsValid(reason)) {
          refuse('reason', OWN_REASON_TEXT);
          return;
        }
        if (!accountIsValid()) return;
        setNote(null);
        void run(read.company.id, reason, account);
    }
  }
  const noteFor = (field: 'target' | 'reason' | 'account') =>
    note !== null && note.field === field ? (
      <div className="form-field__note" id={ids.note}>
        <Banner tone={note.tone}>{note.text}</Banner>
      </div>
    ) : null;
  return (
    <form className="company-form" noValidate onSubmit={submit}>
      <div className="form-field">
        <label className="field-label" htmlFor={ids.target}>
          {TARGET_LABEL}
        </label>
        <p className="field-hint" id={ids.coverage}>
          {COVERAGE_TEXT}
        </p>
        {real.length > 0 && (
          <ul className="company-list" aria-label="Companies">
            {real.map((company) => (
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
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={fields.target}
          id={ids.target}
          className="field"
          type="text"
          inputMode="text"
          autoComplete="off"
          placeholder="Company name, or a 1-800 number"
          value={target}
          aria-invalid={note?.tone === 'error' && note.field === 'target'}
          aria-describedby={note?.field === 'target' ? `${ids.coverage} ${ids.note}` : ids.coverage}
          onChange={(event) => {
            setTarget(event.target.value);
            setNote(null);
          }}
        />
        {noteFor('target')}
      </div>
      <div className="form-field">
        <label className="field-label" htmlFor={ids.reason}>
          {REASON_LABEL}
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
        {noteFor('reason')}
      </div>
      {!showAccount ? (
        <button type="button" className="text-button company-form__more" aria-expanded="false" onClick={() => setShowAccount(true)}>
          {ADD_ACCOUNT_BUTTON}
        </button>
      ) : (
        <div className="form-field">
          <label className="field-label" htmlFor={ids.account}>
            {ACCOUNT_LABEL} <span className="field-label__optional">optional</span>
          </label>
          <p className="field-hint" id={ids.accountHint}>
            {ACCOUNT_HINT_TEXT}
          </p>
          <input
            ref={fields.account}
            id={ids.account}
            className="field field--short"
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
          {noteFor('account')}
        </div>
      )}
      <JoinChoice />
      <OutcomeBanners outcome={numberProblem(outcome.problem) ? { ...outcome, problem: null } : outcome} />
      <button type="submit" className="demo-card__call company-form__call" aria-busy={starting}>
        <span className="demo-card__light" aria-hidden="true" />
        {callLabel(target, companies)}
        <CallArrow />
      </button>
    </form>
  );
}

// Calls to real companies: sign in, then the form. A recorded preview says where they run.
function CompanyPanel({ onSample }: { readonly onSample: () => void }) {
  const { dialsNumbers } = useCall();
  const { state } = useAccount();
  const [justSignedIn, setJustSignedIn] = useState(false);
  return (
    <div className="company">
      {!dialsNumbers ? (
        <>
          <p className="panel-lede">{PREVIEW_TEXT}</p>
          <button type="button" className="button button--quiet" onClick={onSample}>
            {SAMPLE_TAB}
          </button>
        </>
      ) : state.status === 'checking' ? null : state.status === 'signed-out' ? (
        <>
          <p className="panel-lede">{COMPANY_INTRO_TEXT}</p>
          <SignInForm onSignedIn={() => setJustSignedIn(true)} />
        </>
      ) : (
        <>
          <SignedInBar takeFocus={justSignedIn} />
          {state.status === 'signed-in' && state.view.reviewer ? <p className="panel-lede">{REVIEWER_TEXT}</p> : <CompanyForm onSample={onSample} />}
        </>
      )}
    </div>
  );
}

// How a call goes, beside the form on a laptop.
function HowItGoes() {
  const titleId = useId();
  return (
    <aside className="how-it-goes" aria-labelledby={titleId}>
      <h2 className="how-it-goes__title" id={titleId}>
        How a call goes
      </h2>
      <ol className="how-it-goes__steps">
        <li>On Hold calls from its own number and presses the menu keys for you.</li>
        <li>It waits through the hold music. Tap Listen in to hear it, or put the phone down.</li>
        <li>When a person picks up, it tells them an automated assistant is connecting you.</li>
        <li>Your page or phone rings. Tap Join and talk.</li>
      </ol>
    </aside>
  );
}

type Mode = 'company' | 'sample';

function modeFromHash(): Mode | null {
  if (typeof window === 'undefined') return null;
  if (window.location.hash === '#sample') return 'sample';
  if (window.location.hash === '#company') return 'company';
  return null;
}

// The two ways in, as tabs: one panel shows at a time.
function ModeTabs({ mode, onChange, panelId }: { readonly mode: Mode; readonly onChange: (mode: Mode) => void; readonly panelId: string }) {
  const tabs: readonly { readonly mode: Mode; readonly label: string }[] = [
    { mode: 'company', label: COMPANY_TAB },
    { mode: 'sample', label: SAMPLE_TAB },
  ];
  const refs = {
    company: useRef<HTMLButtonElement>(null),
    sample: useRef<HTMLButtonElement>(null),
  };
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next: Mode = event.key === 'Home' ? 'company' : event.key === 'End' ? 'sample' : mode === 'company' ? 'sample' : 'company';
    onChange(next);
    refs[next].current?.focus();
  }
  return (
    <div className="mode-tabs" role="tablist" aria-label="Choose a call" onKeyDown={onKey}>
      {tabs.map((tab) => (
        <button
          key={tab.mode}
          ref={refs[tab.mode]}
          type="button"
          role="tab"
          id={`${panelId}-${tab.mode}`}
          className="mode-tabs__tab"
          aria-selected={mode === tab.mode}
          aria-controls={panelId}
          tabIndex={mode === tab.mode ? 0 : -1}
          onClick={() => onChange(tab.mode)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export interface NewCallScreenProps {
  readonly secureContext: boolean;
}

export function NewCallScreen({ secureContext }: NewCallScreenProps) {
  const { live } = useCall();
  const { state } = useAccount();
  const [chosen, setChosen] = useState<Mode | null>(modeFromHash);
  const panelId = useId();
  // First visit: the sample, one tap away. Signed in: your own call.
  const mode: Mode = chosen ?? (state.status === 'signed-in' ? 'company' : 'sample');
  function choose(next: Mode) {
    setChosen(next);
    window.history.replaceState(null, '', `${window.location.pathname}#${next}`);
  }
  return (
    <main className="page new-call" id="main">
      <h1 className="page-title">{NEW_CALL_TITLE}</h1>
      {live ? (
        <section className="new-call__busy" aria-live="polite">
          <p>{BUSY_TEXT}</p>
          <button type="button" className="demo-card__call" onClick={() => navigate('/app/call')}>
            <span className="demo-card__light" aria-hidden="true" />
            {BACK_BUTTON}
            <CallArrow />
          </button>
        </section>
      ) : (
        <div className="new-call__layout">
          <div className="new-call__main">
            <ModeTabs mode={mode} onChange={choose} panelId={panelId} />
            <div className="new-call__panel" role="tabpanel" id={panelId} aria-labelledby={`${panelId}-${mode}`}>
              {mode === 'sample' ? <SamplePanel /> : <CompanyPanel onSample={() => choose('sample')} />}
            </div>
          </div>
          <HowItGoes />
        </div>
      )}
      {!secureContext && <Banner tone="info">{INSECURE_TEXT}</Banner>}
    </main>
  );
}
