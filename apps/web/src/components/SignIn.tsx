// Sign-in for calls to real companies, inside "Call a company" on New call:
// your mobile number, then the code texted to it. Once in, a one-line bar
// says who is signed in, and the call form asks how a person answering
// reaches you. The sample call never needs any of it. A code is only ever
// sent by text; On Hold never reads one out on a call (safety.md).
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { CodeProblem, JoinBy } from '../calls/account.ts';
import { useAccount } from '../calls/AccountProvider.tsx';
import { Banner } from './Banner.tsx';

export const SIGN_IN_TITLE = 'Sign in with your mobile';
export const SEND_CODE_BUTTON = 'Text me a code';
export const SIGN_IN_BUTTON = 'Sign in';
export const SIGN_OUT_BUTTON = 'Sign out';
export const WRONG_CODE_TEXT = 'That code didn’t match. Check the text, or ask for a new code.';
export const RESEND_BUTTON = 'Send a new code';
export const PHONE_HINT_TEXT = 'A US, Canadian or Indian mobile. We text it a code to sign you in.';
// Where you can be, and who On Hold calls: two different lists, said once.
export const PHONE_REACH_TEXT = 'Indian mobiles can sign in and be rung. The companies On Hold calls are in the US and Canada.';
export const PHONE_EXAMPLE = '+1 or +91, then the number';
export const REVIEWER_TEXT = 'This account can place sample calls only.';
export const JOIN_LEGEND = 'When a person picks up';

// "the number ending in 42", from a full number typed here or a masked one the server sends.
export function endingIn(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 2 ? `the number ending in ${digits.slice(-2)}` : 'your number';
}

// "••••42": the last two digits of a full or masked number.
export function shortNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 2 ? `••••${digits.slice(-2)}` : 'your number';
}

export const JOIN_BY_LABELS: Readonly<Record<JoinBy, { readonly title: string; readonly note: string }>> = {
  browser: {
    title: 'Ring this page',
    note: 'Keep this page open, then tap Join.',
  },
  phone: { title: 'Ring my phone', note: 'Answer, then press 1 to join.' },
};

export function codeProblemText(problem: CodeProblem): string {
  switch (problem) {
    case 'not_a_number':
      return 'Type your mobile number. Include the country code if it isn’t a US or Canadian number.';
    case 'unsupported_country':
      return 'Sign-in takes US, Canadian and Indian mobile numbers.';
    case 'rate_limit':
      return 'Too many codes asked for. Try again in a few minutes.';
    case 'refused':
      return 'The text couldn’t be sent to that number. Check it and try again.';
    case 'unavailable':
      return 'Sign-in isn’t available right now. The sample call still works without it.';
  }
}

// Who is signed in, on one line, with the way out beside it.
export function SignedInBar({ takeFocus }: { readonly takeFocus: boolean }) {
  const { state, signOut } = useAccount();
  const who = useRef<HTMLParagraphElement>(null);
  // Just signed in: the Sign in button is gone, so focus lands on what replaced it.
  useEffect(() => {
    if (takeFocus) who.current?.focus();
  }, [takeFocus]);
  if (state.status !== 'signed-in') return null;
  return (
    <div className="signed-in">
      <p className="signed-in__who" ref={who} tabIndex={-1}>
        <span className="signed-in__mark" aria-hidden="true" />
        Signed in as <span aria-hidden="true">{shortNumber(state.view.phone)}</span>
        <span className="sr-only">{endingIn(state.view.phone)}</span>
      </p>
      <button type="button" className="text-button" onClick={() => void signOut()}>
        {SIGN_OUT_BUTTON}
      </button>
    </div>
  );
}

// How a person answering a real call reaches you: saved with the account.
export function JoinChoice() {
  const { state, setJoinBy } = useAccount();
  const ids = { legend: useId(), note: useId() };
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (state.status !== 'signed-in' || state.view.reviewer) return null;
  return (
    <fieldset className="join-by" aria-describedby={ids.note}>
      <legend className="field-label" id={ids.legend}>
        {JOIN_LEGEND}
      </legend>
      <div className="join-by__choices">
        {(['browser', 'phone'] as const).map((choice) => (
          <label key={choice} className="join-by__choice">
            <input
              type="radio"
              name="join-by"
              value={choice}
              checked={state.view.joinBy === choice}
              disabled={saving}
              onChange={() => {
                setSaving(true);
                setFailed(false);
                void setJoinBy(choice).then((ok) => {
                  setSaving(false);
                  setFailed(!ok);
                });
              }}
            />
            <span className="join-by__title">{JOIN_BY_LABELS[choice].title}</span>
          </label>
        ))}
      </div>
      <p className="field-hint" id={ids.note}>
        {JOIN_BY_LABELS[state.view.joinBy].note}
      </p>
      {failed && <Banner tone="error">That choice couldn’t be saved. Try again.</Banner>}
    </fieldset>
  );
}

// Your mobile number, then the code texted to it.
export function SignInForm({ onSignedIn }: { readonly onSignedIn: () => void }) {
  const { sendCode, verify } = useAccount();
  const [resent, setResent] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const ids = {
    title: useId(),
    phone: useId(),
    phoneHint: useId(),
    code: useId(),
    error: useId(),
  };

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const sent = await sendCode(phone.trim());
    setBusy(false);
    if (!sent.ok) {
      setError(codeProblemText(sent.problem));
      return;
    }
    setStep('code');
    setResent(false);
    window.setTimeout(() => codeField.current?.focus(), 0);
  }

  async function resend() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const sent = await sendCode(phone.trim());
    setBusy(false);
    if (sent.ok) setResent(true);
    else setError(codeProblemText(sent.problem));
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const ok = await verify(phone.trim(), code.trim());
    setBusy(false);
    if (ok) onSignedIn();
    else setError(WRONG_CODE_TEXT);
  }

  return (
    <section className="sign-in" id="sign-in" aria-labelledby={ids.title}>
      <h3 className="sign-in__title" id={ids.title}>
        {SIGN_IN_TITLE}
      </h3>
      {step === 'code' ? (
        <form className="sign-in__form" noValidate onSubmit={(event) => void confirm(event)}>
          <p className="sign-in__note" role="status">
            {resent ? 'A new code is on its way' : 'A code is on its way'} to {endingIn(phone)}. It works for a few minutes.
          </p>
          <label className="field-label" htmlFor={ids.code}>
            The code from the text
          </label>
          <div className="sign-in__row">
            <input
              ref={codeField}
              id={ids.code}
              className="field sign-in__code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              value={code}
              aria-invalid={error !== null}
              aria-describedby={error === null ? undefined : ids.error}
              onChange={(event) => setCode(event.target.value)}
            />
            <button type="submit" className="button button--primary" aria-busy={busy}>
              {SIGN_IN_BUTTON}
            </button>
          </div>
          {error !== null && (
            <p className="field-error" id={ids.error}>
              {error}
            </p>
          )}
          <div className="sign-in__actions">
            <button type="button" className="text-button" onClick={() => void resend()}>
              {RESEND_BUTTON}
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setStep('number');
                setCode('');
                setError(null);
              }}
            >
              Use another number
            </button>
          </div>
        </form>
      ) : (
        <form className="sign-in__form" noValidate onSubmit={(event) => void ask(event)}>
          <label className="field-label" htmlFor={ids.phone}>
            Your mobile number
          </label>
          <p className="field-hint" id={ids.phoneHint}>
            {PHONE_HINT_TEXT} {PHONE_REACH_TEXT}
          </p>
          <div className="sign-in__row">
            <input
              id={ids.phone}
              className="field"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              maxLength={32}
              placeholder={PHONE_EXAMPLE}
              value={phone}
              aria-invalid={error !== null}
              aria-describedby={error === null ? ids.phoneHint : `${ids.phoneHint} ${ids.error}`}
              onChange={(event) => setPhone(event.target.value)}
            />
            <button type="submit" className="button button--primary" aria-busy={busy}>
              {SEND_CODE_BUTTON}
            </button>
          </div>
          {error !== null && (
            <p className="field-error" id={ids.error}>
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
