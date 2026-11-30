// The Start screen (Req 7, 2.6, 10.4). The pitch and the glowing Cobweb Lane
// demo card lead; beside them (under the headline on a phone) the recorded
// demo draws its map on a loop. Below: your own call, and the three steps.
// While a call is live, Back to your call takes the demo card's place.
import type { StartRefusal } from '@on-hold/protocol';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { COMPANIES, DEMO_COMPANY, REASON_MAX, REASON_MIN, reasonIsValid } from '../companies.ts';
import { AppBar } from '../components/AppBar.tsx';
import { Banner } from '../components/Banner.tsx';
import { MapPreview } from '../components/MapPreview.tsx';
import { KeypadMark, RingMark, WaveMark } from '../components/StepIcons.tsx';
import { formatTime } from '../format.ts';
import { readTarget } from '../own-call.ts';
import { followLink, navigate } from '../router.ts';

export const HEADLINE_LEAD = 'Companies put a robot between you and their people.';
export const HEADLINE_TURN = 'On Hold hands you the person.';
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
export const OWN_NUMBER_TEXT =
  'Calls to a number you type open with sign-up, which isn’t ready yet. Before it dials, On Hold checks every number against its list of customer-service lines. Until then, try the Cobweb Lane demo.';

// Names the cap and the reset time the refusal gives (Req 2.6; call-engine Req 10.3 to 10.5).
export function refusalText(refusal: StartRefusal): string {
  const at = refusal.resetsAt === null ? null : formatTime(refusal.resetsAt);
  switch (refusal.cap) {
    case 'one_call_per_user':
      return 'You already have a call under way. End it, or wait for it to finish, to start another.';
    case 'calls_per_user_per_day':
      return `You've used today's demo calls. They reset at ${at ?? 'midnight UTC'}.`;
    case 'calls_per_ip_per_day':
      return `Today's calls from this network are used up. They reset at ${at ?? 'midnight UTC'}.`;
    case 'company_concurrency':
      return 'This company already has as many calls from On Hold as it takes at once. Try again when one ends.';
    case 'service_minutes_per_day':
      return `On Hold has used all of today's call minutes. They reset at ${at ?? 'midnight UTC'}.`;
    case 'rate_limit':
      return at === null ? 'Too many tries in a short time. Try again in a minute.' : `Too many tries in a short time. Try again after ${at}.`;
    case 'off_switch':
      return 'On Hold has paused new calls for now. Try again later.';
  }
}

type Outcome = { readonly refusal: StartRefusal | null; readonly failed: boolean };
const NO_OUTCOME: Outcome = { refusal: null, failed: false };

function OutcomeBanners({ outcome }: { readonly outcome: Outcome }) {
  return (
    <>
      {outcome.refusal !== null && <Banner tone="error">{refusalText(outcome.refusal)}</Banner>}
      {outcome.failed && <Banner tone="error">{START_FAILED_TEXT}</Banner>}
    </>
  );
}

// The arrow on the demo button: the signal heading down the line.
function CallArrow() {
  return (
    <svg className="demo-card__arrow" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path d="M5 14h16M15 7l7 7-7 7" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function useStarter() {
  const { start } = useCall();
  const [starting, setStarting] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(NO_OUTCOME);
  async function run(companyId: string, reason: string) {
    if (starting) return;
    setStarting(true);
    setOutcome(NO_OUTCOME);
    const result = await start({ companyId, reason: reason.trim() });
    setStarting(false);
    if (result.ok) navigate('/call');
    else setOutcome({ refusal: result.refusal, failed: result.refusal === null });
  }
  return { starting, outcome, run };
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
        <button type="button" className="demo-card__call" onClick={() => navigate('/call')}>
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

function OwnCall() {
  const { live } = useCall();
  const { starting, outcome, run } = useStarter();
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  // A message about the form, tied to the field it is about.
  const [note, setNote] = useState<{
    readonly tone: 'info' | 'error';
    readonly text: string;
    readonly field: 'target' | 'reason';
  } | null>(null);
  const fields = { target: useRef<HTMLInputElement>(null), reason: useRef<HTMLInputElement>(null) };
  const ids = {
    title: useId(),
    target: useId(),
    coverage: useId(),
    reason: useId(),
    companies: useId(),
    note: useId(),
  };
  function refuse(field: 'target' | 'reason', text: string) {
    setNote({ tone: 'error', text, field });
    fields[field].current?.focus();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (live || starting) return;
    const read = readTarget(target);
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
        setNote({ tone: 'info', text: OWN_NUMBER_TEXT, field: 'target' });
        return;
      case 'company':
        if (!reasonIsValid(reason)) {
          refuse('reason', OWN_REASON_TEXT);
          return;
        }
        setNote(null);
        void run(read.company.id, reason);
    }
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
            placeholder="Cobweb Lane, or a +1 number"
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
              {COMPANIES.map((company) => (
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
        {note !== null && (
          <div className="own-call__note" id={ids.note}>
            <Banner tone={note.tone}>{note.text}</Banner>
          </div>
        )}
        <OutcomeBanners outcome={outcome} />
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

const STEPS = [
  {
    mark: <KeypadMark />,
    title: 'It works the menu',
    text: 'It listens to the recorded menu and presses the keys for what you typed. Every menu it works is saved, so the next call goes straight through.',
  },
  {
    mark: <WaveMark />,
    title: 'It waits on hold',
    text: 'It sits through the music and the messages and tells them apart from a person. Put your phone down.',
  },
  {
    mark: <RingMark />,
    title: 'It rings you when a person answers',
    text: 'The page rings, with a sound and an alert, and you join in one tap. The assistant tells the person it is an automated assistant calling for you.',
  },
] as const;

export interface StartScreenProps {
  readonly secureContext: boolean;
}

export function StartScreen({ secureContext }: StartScreenProps) {
  const stepsId = useId();
  return (
    <div className="screen start">
      <AppBar light="idle" homeLink={false} nav />
      <main className="start__main" id="main">
        <div className="hero">
          <h1 className="hero__title">
            <span className="hero__lead">{HEADLINE_LEAD}</span> <span className="hero__turn">{HEADLINE_TURN}</span>
          </h1>
          <p className="hero__lede">
            It calls the company, presses the keys in its phone menu, sits through the hold music, and brings you in
            the moment a real person answers.
          </p>
          <div className="hero__card">
            <DemoCard />
          </div>
          <div className="hero__preview">
            <MapPreview />
          </div>
        </div>
        <section className="steps" aria-labelledby={stepsId}>
          <h2 className="sr-only" id={stepsId}>
            How it works
          </h2>
          <ol className="steps__list">
            {STEPS.map((step) => (
              <li key={step.title} className="steps__item">
                {step.mark}
                <h3 className="steps__title">{step.title}</h3>
                <p className="steps__text">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
        <OwnCall />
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
