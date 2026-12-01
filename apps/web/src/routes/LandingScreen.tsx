// The landing page at /. The promise and one green button that starts the
// demo call, beside the recorded demo drawing its map. Below the fold: how it
// works, drawn along the wire the map uses; what the person who answers is
// told and what is kept; the plans, all coming soon; and the button again.
import { DEMO_APOLOGY, DEMO_NOTICE } from '@on-hold/protocol';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CallStatus } from '../calls/call-state.ts';
import { useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY } from '../companies.ts';
import type { LightTone } from '../components/AppShell.tsx';
import { LandingFrame } from '../components/LandingFrame.tsx';
import { MapPreview } from '../components/MapPreview.tsx';
import { followLink, navigate, useHash } from '../router.ts';
import { CallArrow, OutcomeBanners, useStarter } from '../components/Starter.tsx';
import { LIVE_APP_URL } from './NewCallScreen.tsx';
import { PLANS } from './PlansScreen.tsx';

export const HEADLINE_LEAD = 'Companies put a robot between you and their people.';
export const HEADLINE_TURN = 'On Hold hands you the person.';
export const TRY_BUTTON = 'Try a sample call';
export const REAL_CALL_LINK = 'Call a real company';
export const TRY_FACTS = 'Cobweb Lane, a made-up company · about 2 minutes · no sign-in';

// One tap: the app opens on the demo call, with today's reason for it.
function TryDemo() {
  const { live, dialsNumbers } = useCall();
  // Calls to real companies run in the live app; the recorded preview links straight there.
  const realHref = dialsNumbers ? '/app' : LIVE_APP_URL;
  const { starting, outcome, run } = useStarter();
  const factsId = useId();
  return (
    <div className="try">
      {live ? (
        <button type="button" className="try__call" onClick={() => navigate('/app/call')}>
          Back to your call
          <CallArrow />
        </button>
      ) : (
        <button
          type="button"
          className="try__call"
          aria-busy={starting}
          aria-describedby={factsId}
          onClick={() => void run(DEMO_COMPANY.id, DEMO_COMPANY.defaultReason)}
        >
          {TRY_BUTTON}
          <CallArrow />
        </button>
      )}
      <p className="try__facts" id={factsId}>
        {TRY_FACTS.split(' · ').map((fact, i) => (
          <span key={fact}>
            {i > 0 && ' · '}
            <span className="try__fact">{fact}</span>
          </span>
        ))}
      </p>
      <OutcomeBanners outcome={outcome} />
      <a className="text-link try__real" href={realHref} onClick={dialsNumbers ? followLink('/app') : undefined}>
        {REAL_CALL_LINK}
      </a>
    </div>
  );
}

// The three stages, each a station on the wire, drawn as the map draws them
// and at its scale: a lit menu card with the key pressed under it, the queue
// with its hold ring, the person answering.
function KeyStation() {
  return (
    <svg className="station" viewBox="0 0 112 112" aria-hidden="true" focusable="false">
      <rect className="station__card" x="8" y="14" width="96" height="40" rx="10" />
      <text className="station__label" x="56" y="39" textAnchor="middle">
        Billing
      </text>
      <path className="station__line" d="M56 54v16" />
      <rect className="station__badge" x="40" y="70" width="32" height="26" rx="13" />
      <text className="station__key" x="56" y="88" textAnchor="middle">
        2
      </text>
    </svg>
  );
}

const RING = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
  return { x: 56 + 46 * Math.cos(angle), y: 56 + 46 * Math.sin(angle), i };
});

function HoldStation() {
  return (
    <svg className="station" viewBox="0 0 112 112" aria-hidden="true" focusable="false">
      <circle className="station__queue" cx="56" cy="56" r="34" />
      <text className="station__word" x="56" y="61" textAnchor="middle">
        QUEUE
      </text>
      {RING.map((dot) => (
        <circle key={dot.i} className="station__dot" cx={dot.x} cy={dot.y} r="3.6" style={{ opacity: dot.i < 4 ? 1 - dot.i * 0.22 : 0.22 }} />
      ))}
    </svg>
  );
}

function PersonStation() {
  return (
    <svg className="station" viewBox="0 0 112 112" aria-hidden="true" focusable="false">
      <circle className="station__halo" cx="56" cy="56" r="48" />
      <circle className="station__person" cx="56" cy="56" r="36" />
      <text className="station__word" x="56" y="61" textAnchor="middle">
        PERSON
      </text>
    </svg>
  );
}

const STAGES = [
  {
    station: <KeyStation />,
    tone: 'menu',
    title: 'It works the menu',
    text: 'It calls the company, listens to the recorded menu and presses the keys for what you typed. Every menu it works through is saved, so the next call goes straight to the right department.',
  },
  {
    station: <HoldStation />,
    tone: 'hold',
    title: 'It waits on hold',
    text: 'It sits through the music and the messages and tells them apart from a person. Put your phone down. The timer keeps count, however long it takes.',
  },
  {
    station: <PersonStation />,
    tone: 'person',
    title: 'You talk to the person',
    text: 'When someone picks up, the page turns green and chimes, a notification reaches you if you allowed one, and you join in one tap.',
  },
] as const;

const KEPT = [
  { what: 'Call audio', how: 'On Hold keeps none. Speech is turned into text as the call goes, by ElevenLabs, which may keep the audio under its own terms.' },
  { what: 'Transcripts', how: 'Kept for 7 days, then deleted. Transcription stops when you join.' },
  { what: 'Menu maps', how: 'Kept, so the next call to that company goes straight through. They hold menu wording and key presses, not your details.' },
  { what: 'The demo', how: 'Its saved menus and past calls stay in your browser, on this device, until you forget them.' },
] as const;

// True once the element has come into view: the signal runs along the wire then, a few times, and stops.
function useSeen(element: { readonly current: HTMLElement | null }): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const target = element.current;
    if (target === null || typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    }, { threshold: 0.4 });
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return seen;
}

export function LandingScreen() {
  const [previewStatus, setPreviewStatus] = useState<CallStatus | null>(null);
  const onStatus = useCallback((status: CallStatus | null) => setPreviewStatus(status), []);
  const light: LightTone = previewStatus === 'person_answered' ? 'answered' : previewStatus === null ? 'idle' : 'working';
  const hash = useHash();
  const wire = useRef<HTMLOListElement>(null);
  const wireSeen = useSeen(wire);

  // A link to a section (/#plans from another page) lands on it.
  useEffect(() => {
    if (hash.length < 2) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <LandingFrame light={light}>
      <main className="landing" id="main">
        <div className="landing__hero">
          <section className="intro" aria-labelledby="intro-title">
            <div className="intro__words">
              <h1 className="intro__title" id="intro-title">
                <span className="intro__lead">{HEADLINE_LEAD}</span> <span className="intro__turn">{HEADLINE_TURN}</span>
              </h1>
              <p className="intro__lede">
                It calls the company, presses the keys in its phone menu, sits through the hold music, and brings you in
                the moment a real person answers.
              </p>
              <TryDemo />
            </div>
            <div className="intro__preview">
              <MapPreview onStatus={onStatus} />
            </div>
          </section>
        </div>

        <section className="how" id="how" aria-labelledby="how-title">
          <h2 className="landing__head" id="how-title">
            How it works
          </h2>
          <ol className="wire" ref={wire} data-run={wireSeen ? 'yes' : 'no'}>
            {STAGES.map((stage) => (
              <li key={stage.title} className="wire__stage" data-tone={stage.tone}>
                <span className="wire__station">{stage.station}</span>
                <span className="wire__signal" aria-hidden="true" />
                <h3 className="wire__title">{stage.title}</h3>
                <p className="wire__text">{stage.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="honest" aria-labelledby="honest-title">
          <div className="honest__told">
            <h2 className="landing__head" id="honest-title">
              The person who answers hears the truth first
            </h2>
            <figure className="said">
              <figcaption className="said__when">When a person picks up, before you join</figcaption>
              <blockquote className="said__line">
                <p>{DEMO_NOTICE}</p>
              </blockquote>
            </figure>
            <figure className="said said--quiet">
              <figcaption className="said__when">If you don’t join in time</figcaption>
              <blockquote className="said__line">
                <p>{DEMO_APOLOGY}</p>
              </blockquote>
            </figure>
            <p className="honest__text">
              The assistant never claims to be a person, and shares nothing about you beyond what you typed for the
              call. Nobody is left waiting on an empty line.
            </p>
          </div>
          <div className="honest__kept">
            <h3 className="honest__kept-title">What is kept</h3>
            <dl className="honest__list">
              {KEPT.map((item) => (
                <div key={item.what} className="honest__row">
                  <dt>{item.what}</dt>
                  <dd>{item.how}</dd>
                </div>
              ))}
            </dl>
            <a className="text-link" href="/privacy" onClick={followLink('/privacy')}>
              Read the privacy page
            </a>
          </div>
        </section>

        <section className="offer" id="plans" aria-labelledby="plans-title">
          <div className="offer__head">
            <h2 className="landing__head" id="plans-title">
              Plans
            </h2>
            <p className="offer__lede">
              Calls are prepaid: a call starts only when a credit is set aside, and there is never a bill afterwards. A
              credit covers up to 60 minutes on hold, and comes back if no person answers.
            </p>
            <p className="offer__soon">
              <span className="tag">Coming soon</span> Payments aren’t open yet, so nothing here can be bought today.
              The demo stays free.
            </p>
          </div>
          <ul className="offer__list">
            {PLANS.map((plan) => (
              <li key={plan.name} className="offer__plan">
                <h3 className="offer__name">{plan.name}</h3>
                <p className="offer__price">
                  <span className="offer__amount">{plan.price}</span>
                  {plan.per !== null && <span className="offer__per"> {plan.per}</span>}
                </p>
                <p className="offer__detail">{plan.detail}</p>
                <p className="offer__status">Coming soon</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="close" aria-labelledby="close-title">
          <h2 className="close__title" id="close-title">
            Put the phone down. <span className="intro__turn">Pick up when it’s a person.</span>
          </h2>
          <TryDemo />
        </section>
      </main>
    </LandingFrame>
  );
}
