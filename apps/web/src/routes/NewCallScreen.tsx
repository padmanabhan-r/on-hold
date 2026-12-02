// New call, the app's first page (Req 7, 2.6, 10.4): the real-call flow, one
// step after another (sign in, who to call, one line about it, an optional
// account number, how to join, Call). The sample call is not a choice here:
// it is the sticker on the app's frame, one tap from every page. A short "how
// a call goes" sits beside the form on a laptop and folds away on a phone.
// The recorded build places no calls, so there the page offers the sample
// and links to call.hammerlimbo.site for real calls. While a call is live,
// the page leads back to it instead.
import { ACCOUNT_NUMBER_MAX_CHARS, ACCOUNT_NUMBER_PROBLEM_TEXT, checkAccountNumber } from '@on-hold/protocol';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY, reasonIsValid, REASON_MAX, REASON_MIN, type Company } from '../companies.ts';
import type { StartProblem } from '../calls/event-source.ts';
import { WIDE_QUERY } from '../components/AppShell.tsx';
import { Banner } from '../components/Banner.tsx';
import { JoinChoice, REVIEWER_TEXT, SignedInBar, SignInForm } from '../components/SignIn.tsx';
import { CallArrow, OutcomeBanners, problemText, useStarter } from '../components/Starter.tsx';
import { useMedia } from '../components/use-media.ts';
import { SampleCard } from '../components/SampleSticker.tsx';
import { useAccount } from '../calls/AccountProvider.tsx';
import { readTarget } from '../own-call.ts';
import { followLink, navigate } from '../router.ts';
import { KIRO_LINK_TEXT, KIRO_PAGE_PATH } from './KiroScreen.tsx';

export {
  CallArrow,
  DEMO_ONLY_TEXT,
  OutcomeBanners,
  problemText,
  refusalText,
  SIGN_IN_REQUIRED_TEXT,
  START_FAILED_TEXT,
  useStarter,
} from '../components/Starter.tsx';

export const NEW_CALL_TITLE = 'New call';
export const REASON_LABEL = 'What the call is about';
export const TARGET_LABEL = 'Who should On Hold call?';
export const ACCOUNT_LABEL = 'Your account number with them';
export const ADD_ACCOUNT_BUTTON = 'Add your account number with them (optional)';
export const COMPANY_INTRO_TEXT = 'On Hold calls customer-service lines in the US and Canada, waits on hold for you, and rings you when a person picks up. Sign in first.';
// Where real calls run; the recorded build links to it.
export const LIVE_APP_URL = 'https://call.hammerlimbo.site/app';
export const PREVIEW_TEXT = 'Here the sample call plays as a recording. Calls to real companies run at call.hammerlimbo.site.';
export const LIVE_APP_BUTTON = 'Call a real company';
export const INSECURE_TEXT = "Install and notifications aren't available on this connection.";
export const REASON_ERROR = `The reason must be ${String(REASON_MIN)} to ${String(REASON_MAX)} characters.`;
export const COVERAGE_TEXT = 'Choose a company, or type their customer-service number. US and Canada only.';
export const CHOOSE_TEXT = 'Choose a company';
export const NUMBER_CHOICE = 'Type their number instead…';
export const NUMBER_LABEL = 'Their customer-service number';
const NUMBER_VALUE = '__number__';
export const OWN_EMPTY_TEXT = 'Choose a company, or type their customer-service number.';
export const OWN_REASON_TEXT = 'Say in a line what the call is about, up to 200 characters.';
export const OWN_BAD_NUMBER_TEXT = 'Type a 10-digit US or Canadian number, or pick a company.';
export const OWN_UNKNOWN_TEXT = "That company isn't on the list yet. Type its customer-service number instead.";
export const ACCOUNT_HINT_TEXT = 'Only if their phone menu asks for it. On Hold types it in on this call, and never saves it.';
export const NUMBER_WAY_OUT_TEXT = 'Pick a company from the list, or try the sample call.';
export const REASON_EXAMPLE = 'Charged twice, need a refund';
export const HOW_TITLE = 'How a call goes';
export const BUSY_TEXT = 'Your call is still going. One call at a time.';
export const BACK_BUTTON = 'Back to your call';
// Agreed before every real call (owner, 2 Dec 2026).
export const AGREE_TEXT =
  "An AI assistant runs this call for you. It listens to the company's menu, presses keys and talks to their voice assistant. It's new and gets better with every call, so it can make mistakes. You can take over at any time to press keys or speak yourself, and hand back when you're done.";
export const AGREE_LABEL = 'I understand and agree';
export const AGREE_NEEDED_TEXT = 'Tick “I understand and agree” to start the call.';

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
function CompanyForm() {
  const { companies } = useCall();
  const { starting, outcome, run, runNumber } = useStarter();
  const [target, setTarget] = useState('');
  // The dropdown's choice: a company's id, the typed-number option, or nothing yet.
  const [choice, setChoice] = useState('');
  const [reason, setReason] = useState('');
  const [account, setAccount] = useState('');
  const [showAccount, setShowAccount] = useState(false);
  // A message about the form, tied to the field it is about.
  const [note, setNote] = useState<{
    readonly tone: 'info' | 'error';
    readonly text: string;
    readonly field: 'target' | 'reason' | 'account' | 'agree';
  } | null>(null);
  // Never kept: every call is agreed to afresh.
  const [agreed, setAgreed] = useState(false);
  const choiceField = useRef<HTMLSelectElement>(null);
  const fields = {
    target: useRef<HTMLInputElement>(null),
    reason: useRef<HTMLInputElement>(null),
    account: useRef<HTMLInputElement>(null),
    agree: useRef<HTMLInputElement>(null),
  };
  const ids = {
    target: useId(),
    choice: useId(),
    coverage: useId(),
    reason: useId(),
    account: useId(),
    accountHint: useId(),
    agree: useId(),
    note: useId(),
  };
  // The sample is the sticker; the dropdown holds real companies only, A to Z.
  const real = companies.filter((company) => !company.fictional).sort((a, b) => a.name.localeCompare(b.name));
  // With no companies listed, the number field is the only way, so it shows at once.
  const typing = choice === NUMBER_VALUE || real.length === 0;
  function refuse(field: 'target' | 'reason' | 'account' | 'agree', text: string) {
    setNote({ tone: 'error', text, field });
    if (field === 'target' && !typing) choiceField.current?.focus();
    else fields[field].current?.focus();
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
  // Choosing "Type their number instead" moves to the number field.
  const numberField = fields.target;
  useEffect(() => {
    if (choice === NUMBER_VALUE) numberField.current?.focus();
  }, [choice, numberField]);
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
        if (!agreed) {
          refuse('agree', AGREE_NEEDED_TEXT);
          return;
        }
        setNote(null);
        void runNumber(target, reason, account);
        return;
      case 'company':
        if (read.company.fictional) {
          // Typed the sample's name: start the sample, with this reason if it fits.
          void run(DEMO_COMPANY.id, reasonIsValid(reason) ? reason : DEMO_COMPANY.defaultReason);
          return;
        }
        if (!reasonIsValid(reason)) {
          refuse('reason', OWN_REASON_TEXT);
          return;
        }
        if (!accountIsValid()) return;
        if (!agreed) {
          refuse('agree', AGREE_NEEDED_TEXT);
          return;
        }
        setNote(null);
        void run(read.company.id, reason, account);
    }
  }
  const noteFor = (field: 'target' | 'reason' | 'account' | 'agree') =>
    note !== null && note.field === field ? (
      <div className="form-field__note" id={ids.note}>
        <Banner tone={note.tone}>{note.text}</Banner>
      </div>
    ) : null;
  return (
    <form className="company-form" noValidate onSubmit={submit}>
      <div className="form-field">
        <label className="field-label" htmlFor={real.length > 0 ? ids.choice : ids.target}>
          {TARGET_LABEL}
        </label>
        <p className="field-hint" id={ids.coverage}>
          {COVERAGE_TEXT}
        </p>
        {real.length > 0 && (
          <div className="select">
            <select
              ref={choiceField}
              id={ids.choice}
              className="field select__field"
              value={choice}
              data-empty={choice === ''}
              aria-invalid={note?.tone === 'error' && note.field === 'target' && !typing}
              aria-describedby={note?.field === 'target' && !typing ? `${ids.coverage} ${ids.note}` : ids.coverage}
              onChange={(event) => {
                const next = event.target.value;
                setChoice(next);
                setNote(null);
                const company = real.find((c) => c.id === next);
                setTarget(company === undefined ? '' : company.name);
              }}
            >
              <option value="" disabled>
                {CHOOSE_TEXT}
              </option>
              {real.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
              <option value={NUMBER_VALUE}>{NUMBER_CHOICE}</option>
            </select>
            <span className="select__chevron" aria-hidden="true" />
          </div>
        )}
        {typing && (
          <div className="form-field__sub">
            {real.length > 0 && (
              <label className="field-label field-label--sub" htmlFor={ids.target}>
                {NUMBER_LABEL}
              </label>
            )}
            <input
              ref={fields.target}
              id={ids.target}
              className="field"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="1-800 number"
              value={target}
              aria-invalid={note?.tone === 'error' && note.field === 'target'}
              aria-describedby={note?.field === 'target' ? `${ids.coverage} ${ids.note}` : ids.coverage}
              onChange={(event) => {
                setTarget(event.target.value);
                setNote(null);
              }}
            />
          </div>
        )}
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
          placeholder={REASON_EXAMPLE}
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
      <div className="form-field agree">
        <p className="field-hint agree__text" id={ids.agree}>
          {AGREE_TEXT}
        </p>
        <label className="agree__label">
          <input
            ref={fields.agree}
            type="checkbox"
            className="agree__box"
            checked={agreed}
            aria-describedby={note?.field === 'agree' ? `${ids.agree} ${ids.note}` : ids.agree}
            aria-invalid={note?.field === 'agree'}
            onChange={(event) => {
              setAgreed(event.target.checked);
              if (note?.field === 'agree') setNote(null);
            }}
          />
          {AGREE_LABEL}
        </label>
        {noteFor('agree')}
      </div>
      <OutcomeBanners outcome={numberProblem(outcome.problem) ? { ...outcome, problem: null } : outcome} />
      <button type="submit" className="demo-card__call company-form__call" aria-busy={starting}>
        <span className="demo-card__light" aria-hidden="true" />
        {callLabel(target, companies)}
        <CallArrow />
      </button>
    </form>
  );
}

// Calls to real companies: sign in, then the form. The recorded preview sends you to the live app.
function CompanyPanel() {
  const { dialsNumbers } = useCall();
  const { state } = useAccount();
  const [justSignedIn, setJustSignedIn] = useState(false);
  if (!dialsNumbers) {
    return (
      <div className="company company--preview">
        <SampleCard />
        <p className="panel-lede">{PREVIEW_TEXT}</p>
        <a className="button button--quiet" href={LIVE_APP_URL}>
          {LIVE_APP_BUTTON}
          <CallArrow className="button__arrow" size={20} />
        </a>
      </div>
    );
  }
  if (state.status === 'checking') return null;
  if (state.status === 'signed-out') {
    return (
      <div className="company">
        <p className="panel-lede">{COMPANY_INTRO_TEXT}</p>
        <SignInForm onSignedIn={() => setJustSignedIn(true)} />
        <SampleCard />
      </div>
    );
  }
  return (
    <div className="company">
      <SignedInBar takeFocus={justSignedIn} />
      {state.status === 'signed-in' && state.view.reviewer ? <p className="panel-lede">{REVIEWER_TEXT}</p> : <CompanyForm />}
    </div>
  );
}

// The quiet way to the Kiro page, under how a call goes.
function KiroLink() {
  return (
    <p className="how-it-goes__kiro">
      <a className="quiet-link" href={KIRO_PAGE_PATH} onClick={followLink(KIRO_PAGE_PATH)}>
        {KIRO_LINK_TEXT}
      </a>
    </p>
  );
}

// How a call goes: beside the form on a laptop, folded under it on a phone.
function HowItGoes() {
  const { dialsNumbers } = useCall();
  const wide = useMedia(WIDE_QUERY);
  const titleId = useId();
  const steps = (
    <ol className="how-it-goes__steps">
      <li>On Hold calls from its own number and presses the menu keys for you.</li>
      <li>{dialsNumbers ? 'It waits through the hold music. Tap Listen in to hear it, or put the phone down.' : 'It waits through the hold music, so you can put the phone down.'}</li>
      <li>When a person picks up, it tells them an automated assistant is connecting you.</li>
      <li>Your page or phone rings. Tap Join and talk.</li>
    </ol>
  );
  if (!wide) {
    return (
      <div className="how-it-goes__phone">
        <details className="how-it-goes how-it-goes--folded">
          <summary className="how-it-goes__title">{HOW_TITLE}</summary>
          {steps}
        </details>
        <KiroLink />
      </div>
    );
  }
  return (
    <aside className="how-it-goes" aria-labelledby={titleId}>
      <h2 className="how-it-goes__title" id={titleId}>
        {HOW_TITLE}
      </h2>
      {steps}
      <KiroLink />
    </aside>
  );
}

export interface NewCallScreenProps {
  readonly secureContext: boolean;
}

export function NewCallScreen({ secureContext }: NewCallScreenProps) {
  const { live } = useCall();
  return (
    <main className="page new-call" id="main">
      <h1 className="page-title" tabIndex={-1}>
        {NEW_CALL_TITLE}
      </h1>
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
            <div className="new-call__panel">
              <CompanyPanel />
            </div>
          </div>
          <HowItGoes />
        </div>
      )}
      {!secureContext && <Banner tone="info">{INSECURE_TEXT}</Banner>}
    </main>
  );
}
