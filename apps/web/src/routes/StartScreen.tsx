// The Start screen (Req 7, 2.6, 10.4). Try it for the Demo_Company is the
// first control and the largest; the reason line below it comes pre-filled.
// While a call is live, Back to your call takes its place.
import type { StartRefusal } from '@on-hold/protocol';
import { useId, useState } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { COMPANIES, DEMO_COMPANY, REASON_MAX, REASON_MIN, reasonIsValid } from '../companies.ts';
import { AppBar } from '../components/AppBar.tsx';
import { Banner } from '../components/Banner.tsx';
import { formatTime } from '../format.ts';
import { followLink, navigate } from '../router.ts';

export const INSECURE_TEXT = "Install and notifications aren't available on this connection.";
export const REASON_ERROR = `The reason must be ${String(REASON_MIN)} to ${String(REASON_MAX)} characters.`;
export const START_FAILED_TEXT = "The call couldn't start. Try again.";

// Names the cap and the reset time the refusal gives (Req 2.6).
export function refusalText(refusal: StartRefusal): string {
  const at = formatTime(refusal.resetsAt);
  switch (refusal.cap) {
    case 'calls_per_user_per_day':
      return `You've used today's demo calls. They reset at ${at}.`;
    case 'service_minutes_per_day':
      return `On Hold has used all of today's call minutes. They reset at ${at}.`;
    case 'rate_limit':
      return `Too many tries in a short time. Try again after ${at}.`;
  }
}

// Twelve unlit lights: the pager waiting for a call.
function IdleRing() {
  const dots = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    return { x: 20 + 15 * Math.cos(angle), y: 20 + 15 * Math.sin(angle) };
  });
  return (
    <svg className="idle-ring" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      {dots.map((dot, i) => (
        <circle key={i} cx={dot.x} cy={dot.y} r="2.6" />
      ))}
    </svg>
  );
}

export interface StartScreenProps {
  readonly secureContext: boolean;
}

export function StartScreen({ secureContext }: StartScreenProps) {
  const { live, start } = useCall();
  const [reason, setReason] = useState(DEMO_COMPANY.defaultReason);
  const [refusal, setRefusal] = useState<StartRefusal | null>(null);
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  const ids = { facts: useId(), reason: useId(), error: useId(), demo: useId(), companies: useId() };
  const valid = reasonIsValid(reason);

  async function tryIt() {
    if (!valid || starting) return;
    setStarting(true);
    setRefusal(null);
    setFailed(false);
    const outcome = await start({ companyId: DEMO_COMPANY.id, reason: reason.trim() });
    setStarting(false);
    if (outcome.ok) navigate('/call');
    else if (outcome.refusal !== null) setRefusal(outcome.refusal);
    else setFailed(true);
  }

  return (
    <div className="screen start">
      <AppBar light="idle" homeLink={false} />
      <main className="page start__main" id="main">
        <h1 className="page-title">We wait on hold. You talk to the person.</h1>
        <p className="lede">
          On Hold calls the company, presses the keys in its phone menu and waits in the queue. You watch the menu
          map draw itself and come back when a person answers.
        </p>
        <section className="demo" aria-labelledby={ids.demo}>
          {live ? (
            <button type="button" className="try-button" onClick={() => navigate('/call')}>
              <IdleRing />
              Back to your call
            </button>
          ) : (
            <button
              type="button"
              className="try-button"
              disabled={!valid}
              aria-busy={starting}
              aria-describedby={valid ? ids.facts : `${ids.facts} ${ids.error}`}
              onClick={() => void tryIt()}
            >
              <IdleRing />
              Try it
            </button>
          )}
          <h2 className="demo__company" id={ids.demo}>
            {DEMO_COMPANY.name} <span className="tag">Fictional</span>
          </h2>
          <p className="demo__facts" id={ids.facts}>
            Fictional company · Simulated agent · About a minute
          </p>
          <label className="field-label" htmlFor={ids.reason}>
            Why you’re calling
          </label>
          <textarea
            id={ids.reason}
            className="field"
            rows={2}
            value={reason}
            aria-invalid={!valid}
            aria-describedby={valid ? undefined : ids.error}
            onChange={(event) => setReason(event.target.value)}
          />
          {!valid && (
            <p className="field-error" id={ids.error}>
              {REASON_ERROR}
            </p>
          )}
          {refusal !== null && <Banner tone="error">{refusalText(refusal)}</Banner>}
          {failed && <Banner tone="error">{START_FAILED_TEXT}</Banner>}
        </section>
        <section className="companies" aria-labelledby={ids.companies}>
          <h2 className="section-title" id={ids.companies}>
            Companies
          </h2>
          <ul className="company-list">
            {COMPANIES.map((company) => (
              <li key={company.id} className="company-list__item">
                {company.name}
                {company.fictional && (
                  <>
                    {' '}
                    <span className="tag">Fictional</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
        {!secureContext && <Banner tone="info">{INSECURE_TEXT}</Banner>}
        <nav className="start__nav" aria-label="More">
          <a className="text-link" href="/saved" onClick={followLink('/saved')}>
            Saved menus and past calls
          </a>
          <a className="text-link" href="/plans" onClick={followLink('/plans')}>
            Plans
          </a>
          <a className="text-link" href="/privacy" onClick={followLink('/privacy')}>
            Privacy
          </a>
        </nav>
      </main>
    </div>
  );
}
