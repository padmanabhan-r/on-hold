// The opening splash: what On Hold does, in one motion of about 2.8 s. A line
// runs from your phone to their robot; On Hold's green-eyed robot pops in
// between, key ticks fly down the line and the amber hold ring turns once;
// then the line flashes green and races on to a person in a headset, the
// wordmark settles and the splash fades onto the start screen, which has been
// loading behind it all along. It plays on a device's first visit only, a tap
// or key skips it at once, and under reduced motion the final frame shows
// still for a moment.
import { useEffect, useState, type CSSProperties } from 'react';
import { useReducedMotion } from './use-reduced-motion.ts';

export const SPLASH_KEY = 'on-hold:splash-seen';
export const SPLASH_TEXT = 'On Hold: its robot deals with theirs and hands you the person';
export const SPLASH_MS = 2800; // the whole motion, fade included; never more than 3000
export const SPLASH_STILL_MS = 1000; // how long the still frame shows under reduced motion
export const SPLASH_LEAVE_MS = 2500; // the fade starts: taps pass through to the start screen from here

// Once per device (kept in local storage), and only when the visit opens on the
// start screen: a deep link to a call or a saved menu goes straight there.
// Reading is pure; markSplashSeen writes the flag once the splash shows.
export function shouldShowSplash(pathname: string, storage: Storage | null): boolean {
  if (pathname !== '/' || storage === null) return false;
  try {
    return storage.getItem(SPLASH_KEY) === null;
  } catch {
    return false; // storage refused (private mode): no splash rather than one on every visit
  }
}

export function markSplashSeen(storage: Storage | null): void {
  try {
    storage?.setItem(SPLASH_KEY, '1');
  } catch {
    // Without storage the splash may show again next visit; nothing breaks.
  }
}

// Once per device: a returning visitor goes straight to the start screen.
function sessionStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// Twelve lights of the hold ring around their robot.
const RING = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
  return { x: 250 + 47 * Math.cos(angle), y: 104 + 47 * Math.sin(angle), i };
});

function Scene() {
  return (
    <svg className="splash__scene" viewBox="0 40 400 120" aria-hidden="true" focusable="false">
      {/* The wire: first from your phone to their robot, then live, through to the person */}
      <path className="sp-wire" d="M60 98H226" />
      <path className="sp-live" d="M60 98H340" />
      <path className="sp-racer" d="M60 98H340" />

      {/* Your phone */}
      <g className="sp-phone">
        <rect x="26" y="66" width="34" height="62" rx="7" />
        <rect className="sp-phone__screen" x="31" y="74" width="24" height="42" rx="2" />
        <path d="M39 122h8" />
      </g>

      {/* Their robot: a boxy face with a dim keypad */}
      <g className="sp-theirs">
        <path className="sp-theirs__aerial" d="M250 74v-8" />
        <rect className="sp-theirs__head" x="226" y="74" width="48" height="40" rx="4" />
        <rect className="sp-theirs__eye" x="236" y="86" width="8" height="8" />
        <rect className="sp-theirs__eye" x="256" y="86" width="8" height="8" />
        <path className="sp-theirs__grille" d="M240 104h20M240 108h20" />
        <rect className="sp-key sp-key--1" x="234" y="119" width="8" height="7" rx="1.5" />
        <rect className="sp-key sp-key--2" x="246" y="119" width="8" height="7" rx="1.5" />
        <rect className="sp-key" x="258" y="119" width="8" height="7" rx="1.5" />
        <rect className="sp-key" x="234" y="129" width="8" height="7" rx="1.5" />
        <rect className="sp-key" x="246" y="129" width="8" height="7" rx="1.5" />
        <rect className="sp-key" x="258" y="129" width="8" height="7" rx="1.5" />
      </g>

      {/* The amber hold ring, turning once */}
      <g className="sp-ring">
        {RING.map((dot) => (
          <circle key={dot.i} cx={dot.x} cy={dot.y} r="2.8" style={{ '--i': dot.i } as CSSProperties} />
        ))}
      </g>

      {/* Key presses, as the map's key badges, flying from On Hold's robot onto their keys */}
      <g className="sp-tick sp-tick--2">
        <circle cx="178" cy="98" r="7" />
        <text x="178" y="101.4" textAnchor="middle">
          2
        </text>
      </g>
      <g className="sp-tick sp-tick--1">
        <circle cx="178" cy="98" r="7" />
        <text x="178" y="101.4" textAnchor="middle">
          1
        </text>
      </g>

      {/* On Hold's robot, green-eyed */}
      <g className="sp-ours">
        <path className="sp-ours__aerial" d="M150 80v-8" />
        <circle className="sp-ours__tip" cx="150" cy="69" r="3.2" />
        <rect className="sp-ours__head" x="128" y="80" width="44" height="36" rx="13" />
        <circle className="sp-ours__eye" cx="141" cy="96" r="4" />
        <circle className="sp-ours__eye" cx="159" cy="96" r="4" />
        <path className="sp-ours__mouth" d="M144 106h12" />
      </g>

      {/* A person in a headset: a silhouette, no face */}
      <g className="sp-person">
        <circle className="sp-person__body" cx="360" cy="90" r="11" />
        <path className="sp-person__body" d="M340 128c0-13 9-20 20-20s20 7 20 20z" />
        <path className="sp-person__band" d="M346 90a14 14 0 0 1 28 0" />
        <rect className="sp-person__cup" x="343" y="86" width="5" height="10" rx="2" />
        <rect className="sp-person__cup" x="372" y="86" width="5" height="10" rx="2" />
        <path className="sp-person__band" d="M345 96c0 7 4 10 10 10" />
      </g>

    </svg>
  );
}

export function Splash() {
  const reducedMotion = useReducedMotion();
  const [showing, setShowing] = useState(() => shouldShowSplash(window.location.pathname, sessionStore()));
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (showing) markSplashSeen(sessionStore());
    // Only the first render decides, so the flag is written once, on mount.
  }, []);

  useEffect(() => {
    if (!showing) return undefined;
    const timer = window.setTimeout(
      () => {
        setShowing(false);
      },
      reducedMotion ? SPLASH_STILL_MS : SPLASH_MS,
    );
    // Once the fade starts, a tap goes to the start screen beneath.
    const leave = reducedMotion
      ? 0
      : window.setTimeout(() => {
          setLeaving(true);
        }, SPLASH_LEAVE_MS);
    // Any key skips it, and still does its own job (Tab still moves focus).
    const skip = () => {
      setShowing(false);
    };
    window.addEventListener('keydown', skip, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(leave);
      window.removeEventListener('keydown', skip);
    };
  }, [showing, reducedMotion]);

  if (!showing) return null;
  return (
    <div
      className="splash"
      data-testid="splash"
      data-motion={reducedMotion ? 'off' : 'on'}
      data-leaving={leaving ? 'yes' : 'no'}
      onClick={(event) => {
        // The tap ends the splash and nothing else: it never reaches the screen below.
        event.preventDefault();
        event.stopPropagation();
        setShowing(false);
      }}
    >
      <p className="sr-only">{SPLASH_TEXT}</p>
      <div className="splash__stage">
        <Scene />
        {/* The wordmark settles */}
        <p className="splash__word" aria-hidden="true">
          <span className="splash__light" />
          On Hold
        </p>
      </div>
    </div>
  );
}
