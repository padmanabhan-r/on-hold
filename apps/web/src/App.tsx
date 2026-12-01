import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { AccountApi } from './calls/account.ts';
import { AccountProvider } from './calls/AccountProvider.tsx';
import { CallProvider, useCall } from './calls/CallProvider.tsx';
import { AnswerAlert } from './components/AnswerAlert.tsx';
import { AppShell } from './components/AppShell.tsx';
import { LandingFrame } from './components/LandingFrame.tsx';
import { Splash } from './components/Splash.tsx';
import type { EventSource } from './calls/event-source.ts';
import type { PlayerContext } from './calls/listen-player.ts';
import type { NotifyEnv } from './pwa/notify.ts';
import { followLink, redirect, useRoute, type Route } from './router.ts';
import { LandingScreen } from './routes/LandingScreen.tsx';
import { LiveCallScreen } from './routes/LiveCallScreen.tsx';
import { NewCallScreen } from './routes/NewCallScreen.tsx';
import { CallDetailScreen, PastCallsScreen } from './routes/PastCallsScreen.tsx';
import { PlansScreen } from './routes/PlansScreen.tsx';
import { PrivacyScreen } from './routes/PrivacyScreen.tsx';
import { SavedScreen } from './routes/SavedScreen.tsx';
import type { LocalStore } from './store/local-store.ts';
import { APP_NAME, setPageTitle } from './page-title.ts';

export interface AppProps {
  readonly source: EventSource;
  readonly store: LocalStore;
  readonly notifyEnv: NotifyEnv;
  readonly secureContext: boolean;
  readonly clock?: (() => number) | undefined;
  readonly account?: AccountApi | null; // sign-in for real calls; live builds only
  readonly playerContext?: () => PlayerContext | null; // Listen in's audio output; tests pass their own
}

// An old link: the address is swapped for the page's new one.
function Redirect({ to }: { readonly to: string }) {
  useLayoutEffect(() => {
    redirect(to);
  }, [to]);
  return null;
}

function NotFound() {
  return (
    <LandingFrame>
      <main className="page" id="main">
        <h1 className="page-title">Page not found</h1>
        <p>
          <a className="text-link" href="/" onClick={followLink('/')}>
            Go to the start
          </a>
        </p>
      </main>
    </LandingFrame>
  );
}

function AppPage({ route, secureContext }: { readonly route: Route; readonly secureContext: boolean }): ReactNode {
  switch (route.name) {
    case 'new-call':
      return <NewCallScreen secureContext={secureContext} />;
    case 'call':
      return <LiveCallScreen />;
    case 'saved':
      return <SavedScreen companyId={null} />;
    case 'saved-company':
      return <SavedScreen companyId={route.companyId} />;
    case 'calls':
      return <PastCallsScreen />;
    case 'call-detail':
      return <CallDetailScreen callId={route.callId} />;
    case 'plans':
      return <PlansScreen />;
    default:
      return null;
  }
}

// Each page's tab title, so a screen reader and the tab both say where you are.
export const PAGE_TITLES: Readonly<Partial<Record<Route['name'], string>>> = {
  'new-call': 'New call',
  call: 'Live call',
  saved: 'Saved menus',
  'saved-company': 'Saved menu',
  calls: 'Past calls',
  'call-detail': 'Past call',
  plans: 'Plans',
  privacy: 'Privacy',
  'not-found': 'Page not found',
};

export function titleFor(name: Route['name']): string {
  const page = PAGE_TITLES[name];
  return page === undefined ? APP_NAME : `${page} · ${APP_NAME}`;
}

// On each move to another page: its title, and focus on its heading (not on the first load).
function usePageArrival(route: Route) {
  const first = useRef(true);
  const key = route.name === 'saved-company' ? `${route.name}:${route.companyId}` : route.name === 'call-detail' ? `${route.name}:${route.callId}` : route.name;
  useEffect(() => {
    setPageTitle(titleFor(route.name));
    if (first.current) {
      first.current = false;
      return;
    }
    const heading = document.querySelector<HTMLElement>('#main h1');
    if (heading === null) return;
    // A page that already put focus somewhere on purpose (Join, when a person answers) keeps it.
    const active = document.activeElement;
    const page = heading.closest('.screen, .shell') ?? document.body;
    if (active !== null && active !== document.body && page.contains(active) && !active.closest('nav, .sidebar, .tabs')) return;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    // The key carries the page and its id; the route object itself changes on every render.
  }, [key]);
}

function Screen({ secureContext }: { readonly secureContext: boolean }) {
  const route = useRoute();
  usePageArrival(route);
  switch (route.name) {
    case 'landing':
      return <LandingScreen />;
    case 'privacy':
      return <PrivacyScreen />;
    case 'redirect':
      return <Redirect to={route.to} />;
    case 'not-found':
      return <NotFound />;
    default:
      return (
        <AppShell route={route}>
          <AppPage route={route} secureContext={secureContext} />
        </AppShell>
      );
  }
}

// When a person answers, the whole window takes a green edge, whichever page is open.
function AnswerFrame() {
  const { call } = useCall();
  if (call?.status !== 'person_answered') return null;
  return <div className="alert-frame" aria-hidden="true" data-testid="alert-frame" />;
}

export function App({ source, store, notifyEnv, secureContext, clock, account = null, playerContext }: AppProps) {
  return (
    <AccountProvider api={account}>
      <CallProvider source={source} store={store} notifyEnv={notifyEnv} clock={clock} playerContext={playerContext}>
        <AnswerAlert />
        <Splash />
        <Screen secureContext={secureContext} />
        <AnswerFrame />
      </CallProvider>
    </AccountProvider>
  );
}
