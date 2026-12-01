import { useLayoutEffect, type ReactNode } from 'react';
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

function Screen({ secureContext }: { readonly secureContext: boolean }) {
  const route = useRoute();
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
