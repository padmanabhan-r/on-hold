// The app's frame. On a laptop a sidebar: the wordmark, New call, the live
// call while one runs (its light and hold time), Saved menus, Past calls and
// Plans, with a quiet Privacy link at its foot. On a phone a bar
// of tabs along the bottom; the live call takes the whole screen, so Join
// never shares the bottom edge with the tabs. When a person answers, the live
// call's item turns green wherever you are in the app. The sample call's
// sticker sits in the bar's corner on a phone and under the list on a laptop.
import type { ReactNode } from 'react';
import { formatDuration, holdSeconds } from '../calls/call-state.ts';
import { useCall } from '../calls/CallProvider.tsx';
import { followLink, type Route } from '../router.ts';
import { CallsMark, CreditMark, KeysMark, MapMark } from './NavIcons.tsx';
import { SampleSticker } from './SampleSticker.tsx';
import { useMedia } from './use-media.ts';

// The light beside the wordmark: grey at rest, amber while a call runs, green once a person answers.
export type LightTone = 'idle' | 'working' | 'answered';

// Shown on the Privacy page only, where a contact is expected; never as a standing element.
export const CONTACT_EMAIL = 'hello@hammerlimbo.site';
export const ANSWERED_TEXT = 'A person answered';
export const WIDE_QUERY = '(min-width: 960px)';

export interface LiveCallSummary {
  readonly tone: Exclude<LightTone, 'idle'>;
  readonly answered: boolean; // a person is waiting for you to join
  readonly time: string | null; // the hold time, once the call has been on hold
}

// The call under way, as the shell shows it; null when none is.
export function useLiveCall(): LiveCallSummary | null {
  const { call, live } = useCall();
  if (!live || call === null) return null;
  const answered = call.status === 'person_answered';
  const seconds = holdSeconds(call);
  return {
    tone: answered || call.status === 'joined' ? 'answered' : 'working',
    answered,
    time: call.status === 'on_hold' || seconds > 0 ? formatDuration(seconds) : null,
  };
}

// The light beside the wordmark: grey at rest, amber while a call runs, green once a person answers.
export function useBrandLight(): LightTone {
  return useLiveCall()?.tone ?? 'idle';
}

function Brand({ light }: { readonly light: LightTone }) {
  return (
    <a className="brand" href="/" onClick={followLink('/')}>
      <span className="brand__light" data-tone={light} aria-hidden="true" />
      On Hold
    </a>
  );
}

interface Item {
  readonly path: string;
  readonly label: string;
  readonly short: string; // the phone tab's word
  readonly routes: readonly Route['name'][];
  readonly mark: ReactNode;
}

const ITEMS: readonly Item[] = [
  { path: '/app/saved', label: 'Saved menus', short: 'Saved', routes: ['saved', 'saved-company'], mark: <MapMark /> },
  { path: '/app/calls', label: 'Past calls', short: 'Past calls', routes: ['calls', 'call-detail'], mark: <CallsMark /> },
  { path: '/app/plans', label: 'Plans', short: 'Plans', routes: ['plans'], mark: <CreditMark /> },
];

function current(route: Route, routes: readonly Route['name'][]): 'page' | undefined {
  return routes.includes(route.name) ? 'page' : undefined;
}

function Sidebar({ route }: { readonly route: Route }) {
  const liveCall = useLiveCall();
  return (
    <aside className="sidebar">
      <Brand light={liveCall?.tone ?? 'idle'} />
      <nav className="side-nav" aria-label="App">
        <ul className="side-nav__list">
          <li>
            <a className="side-nav__link" href="/app" aria-current={current(route, ['new-call'])} onClick={followLink('/app')}>
              <KeysMark />
              New call
            </a>
          </li>
          {liveCall !== null && (
            <li>
              <a
                className="side-nav__link side-nav__live"
                href="/app/call"
                data-tone={liveCall.tone}
                data-answered={liveCall.answered ? 'yes' : 'no'}
                aria-current={current(route, ['call'])}
                onClick={followLink('/app/call')}
              >
                <span className="side-nav__light" aria-hidden="true" />
                <span className="side-nav__label">{liveCall.answered ? ANSWERED_TEXT : 'Live call'}</span>
                {!liveCall.answered && liveCall.time !== null && <span className="side-nav__time">{liveCall.time}</span>}
              </a>
            </li>
          )}
          {ITEMS.map((item) => (
            <li key={item.path}>
              <a className="side-nav__link" href={item.path} aria-current={current(route, item.routes)} onClick={followLink(item.path)}>
                {item.mark}
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <SampleSticker placement="sidebar" />
      <div className="sidebar__foot">
        <a className="sidebar__foot-link" href="/privacy" onClick={followLink('/privacy')}>
          Privacy
        </a>
      </div>
    </aside>
  );
}

function Tabs({ route }: { readonly route: Route }) {
  const liveCall = useLiveCall();
  const callPath = liveCall === null ? '/app' : '/app/call';
  let callLabel = 'Call';
  if (liveCall?.answered === true) callLabel = ANSWERED_TEXT;
  else if (liveCall !== null) callLabel = liveCall.time === null ? 'Live call' : `Live ${liveCall.time}`;
  return (
    <nav className="tabs" aria-label="App">
      <a
        className="tab tab--call"
        href={callPath}
        data-tone={liveCall?.tone ?? 'idle'}
        data-answered={liveCall?.answered === true ? 'yes' : 'no'}
        aria-current={current(route, ['new-call', 'call'])}
        onClick={followLink(callPath)}
      >
        {liveCall === null ? <KeysMark /> : <span className="tab__light" aria-hidden="true" />}
        <span className="tab__label">{callLabel}</span>
      </a>
      {ITEMS.map((item) => (
        <a key={item.path} className="tab" href={item.path} aria-current={current(route, item.routes)} onClick={followLink(item.path)}>
          {item.mark}
          <span className="tab__label">{item.short}</span>
        </a>
      ))}
    </nav>
  );
}

// A quiet Privacy link at the end of each app page on a phone. The contact
// address lives on the Privacy page only (owner's decision, 1 Dec 2026).
function PhoneFoot() {
  return (
    <footer className="app-foot">
      <a className="app-foot__link" href="/privacy" onClick={followLink('/privacy')}>
        Privacy
      </a>
    </footer>
  );
}

export interface AppShellProps {
  readonly route: Route;
  readonly children: ReactNode;
}

export function AppShell({ route, children }: AppShellProps) {
  const wide = useMedia(WIDE_QUERY);
  const light = useBrandLight();
  if (wide) {
    return (
      <div className="shell shell--wide">
        <Sidebar route={route} />
        <div className="shell__main">{children}</div>
      </div>
    );
  }
  // On a phone the live call is the whole screen: no tabs under Join.
  if (route.name === 'call') return <div className="shell shell--call">{children}</div>;
  return (
    <div className="shell shell--tabs">
      <header className="bar">
        <Brand light={light} />
      </header>
      <div className="shell__main">
        <SampleSticker placement="page" />
        {children}
        <PhoneFoot />
      </div>
      <Tabs route={route} />
    </div>
  );
}
