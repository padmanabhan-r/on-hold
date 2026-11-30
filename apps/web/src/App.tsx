import { CallProvider } from './calls/CallProvider.tsx';
import { AnswerAlert } from './components/AnswerAlert.tsx';
import { Splash } from './components/Splash.tsx';
import type { EventSource } from './calls/event-source.ts';
import type { NotifyEnv } from './pwa/notify.ts';
import { followLink, useRoute } from './router.ts';
import { LiveCallScreen } from './routes/LiveCallScreen.tsx';
import { PlansScreen } from './routes/PlansScreen.tsx';
import { PrivacyScreen } from './routes/PrivacyScreen.tsx';
import { SavedScreen } from './routes/SavedScreen.tsx';
import { StartScreen } from './routes/StartScreen.tsx';
import type { LocalStore } from './store/local-store.ts';

export interface AppProps {
  readonly source: EventSource;
  readonly store: LocalStore;
  readonly notifyEnv: NotifyEnv;
  readonly secureContext: boolean;
  readonly clock?: (() => number) | undefined;
}

function Screen({ secureContext }: { readonly secureContext: boolean }) {
  const route = useRoute();
  switch (route.name) {
    case 'start':
      return <StartScreen secureContext={secureContext} />;
    case 'call':
      return <LiveCallScreen />;
    case 'saved':
      return <SavedScreen companyId={null} />;
    case 'saved-company':
      return <SavedScreen companyId={route.companyId} />;
    case 'privacy':
      return <PrivacyScreen />;
    case 'plans':
      return <PlansScreen />;
    case 'not-found':
      return (
        <main className="page" id="main">
          <h1 className="page-title">Page not found</h1>
          <p>
            <a className="text-link" href="/" onClick={followLink('/')}>
              Go to the start
            </a>
          </p>
        </main>
      );
  }
}

export function App({ source, store, notifyEnv, secureContext, clock }: AppProps) {
  return (
    <CallProvider source={source} store={store} notifyEnv={notifyEnv} clock={clock}>
      <AnswerAlert />
      <Splash />
      <Screen secureContext={secureContext} />
    </CallProvider>
  );
}
