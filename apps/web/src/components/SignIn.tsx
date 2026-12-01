// Sign-in for real calls, on New call: your mobile number, then the code
// texted to it, then signed in, with the choice of how a person answering
// reaches you and a way to sign out. The demo never needs it. A code is only
// ever sent by text; On Hold never reads one out on a call (safety.md).
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { CodeProblem, JoinBy } from '../calls/account.ts';
import { useAccount } from '../calls/AccountProvider.tsx';
import { Banner } from './Banner.tsx';

export const SIGN_IN_TITLE = 'Sign in for real calls';
export const SEND_CODE_BUTTON = 'Text me a code';
export const SIGN_IN_BUTTON = 'Sign in';
export const WRONG_CODE_TEXT = 'That code didn’t match. Check the text, or ask for a new code.';
export const RESEND_BUTTON = 'Send a new code';

// "the number ending in 42", from a full number typed here or a masked one the server sends.
export function endingIn(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 2 ? `the number ending in ${digits.slice(-2)}` : 'your number';
}
export const JOIN_BY_LABELS: Readonly<Record<JoinBy, { readonly title: string; readonly note: string }>> = {
  phone: { title: 'Ring my phone', note: 'Your phone rings when a person answers. Press 1 to join.' },
  browser: { title: 'Ring this page', note: 'The page rings when a person answers. Keep it open, and tap Join.' },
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
      return 'Sign-in isn’t available right now. The demo still works without it.';
  }
}

function SignedIn({ takeFocus }: { readonly takeFocus: boolean }) {
  const { state, signOut, setJoinBy } = useAccount();
  const ids = { legend: useId() };
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const who = useRef<HTMLParagraphElement>(null);
  // Just signed in: the Sign in button is gone, so focus lands on what replaced it.
  useEffect(() => {
    if (takeFocus) who.current?.focus();
  }, [takeFocus]);
  if (state.status !== 'signed-in') return null;
  const { view } = state;
  return (
    <div className="sign-in__in">
      <p className="sign-in__who" ref={who} tabIndex={-1}>
        <span className="sign-in__mark" aria-hidden="true" />
        Signed in with {endingIn(view.phone)}
      </p>
      {view.reviewer ? (
        <p className="sign-in__note">This account can place demo calls only.</p>
      ) : (
        <fieldset className="join-by" aria-describedby={ids.legend}>
          <legend className="field-label" id={ids.legend}>
            When a person answers a real call
          </legend>
          {(['phone', 'browser'] as const).map((choice) => (
            <label key={choice} className="join-by__choice">
              <input
                type="radio"
                name="join-by"
                value={choice}
                checked={view.joinBy === choice}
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
              <span className="join-by__text">
                <span className="join-by__title">{JOIN_BY_LABELS[choice].title}</span>
                <span className="join-by__note">{JOIN_BY_LABELS[choice].note}</span>
              </span>
            </label>
          ))}
          {failed && <Banner tone="error">That choice couldn’t be saved. Try again.</Banner>}
        </fieldset>
      )}
      <button type="button" className="button button--quiet" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}

function SignedOut({ onSignedIn }: { readonly onSignedIn: () => void }) {
  const { sendCode, verify } = useAccount();
  const [resent, setResent] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const ids = { phone: useId(), phoneHint: useId(), code: useId(), error: useId() };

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

  if (step === 'code') {
    return (
      <form className="sign-in__form" noValidate onSubmit={(event) => void confirm(event)}>
        <p className="sign-in__note" role="status">
          {resent ? 'A new code is on its way' : 'A code is on its way'} to {endingIn(phone)}. It works for a few minutes.
        </p>
        <label className="field-label" htmlFor={ids.code}>
          The code from the text
        </label>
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
        {error !== null && (
          <p className="field-error" id={ids.error}>
            {error}
          </p>
        )}
        <div className="sign-in__actions">
          <button type="submit" className="button button--primary" aria-busy={busy}>
            {SIGN_IN_BUTTON}
          </button>
          <button type="button" className="button button--quiet" onClick={() => void resend()}>
            {RESEND_BUTTON}
          </button>
          <button
            type="button"
            className="button button--quiet"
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
    );
  }

  return (
    <form className="sign-in__form" noValidate onSubmit={(event) => void ask(event)}>
      <label className="field-label" htmlFor={ids.phone}>
        Your mobile number
      </label>
      <p className="field-hint" id={ids.phoneHint}>
        <span className="field-hint__mark" aria-hidden="true" />
        A US, Canadian or Indian mobile. We text it a code, and On Hold rings it when a person answers, if you choose.
      </p>
      <input
        id={ids.phone}
        className="field"
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        maxLength={32}
        value={phone}
        aria-invalid={error !== null}
        aria-describedby={error === null ? ids.phoneHint : `${ids.phoneHint} ${ids.error}`}
        onChange={(event) => setPhone(event.target.value)}
      />
      {error !== null && (
        <p className="field-error" id={ids.error}>
          {error}
        </p>
      )}
      <div className="sign-in__actions">
        <button type="submit" className="button button--primary" aria-busy={busy}>
          {SEND_CODE_BUTTON}
        </button>
      </div>
    </form>
  );
}

// Shown only where sign-in exists: a live build whose server offers it.
export function SignIn() {
  const { state } = useAccount();
  const titleId = useId();
  const [justSignedIn, setJustSignedIn] = useState(false);
  if (state.status === 'none' || state.status === 'checking') return null;
  return (
    <section className="sign-in" id="sign-in" aria-labelledby={titleId}>
      <h2 className="section-head" id={titleId}>
        {SIGN_IN_TITLE}
      </h2>
      <p className="sign-in__lede">
        Your first real call is free. Real helplines need your mobile number, confirmed by a code sent by text; the
        demo never does.
      </p>
      {state.status === 'signed-in' ? <SignedIn takeFocus={justSignedIn} /> : <SignedOut onSignedIn={() => setJustSignedIn(true)} />}
    </section>
  );
}
