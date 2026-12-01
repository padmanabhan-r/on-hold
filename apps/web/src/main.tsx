import '@fontsource-variable/archivo/wdth.css';
import { FIRST_RECORDING } from '@on-hold/protocol';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import type { EventSource } from './calls/event-source.ts';
import { httpAccountApi } from './calls/account.ts';
import { browserSocket, LiveSource } from './calls/live-source.ts';
import { ReplaySource } from './calls/replay-source.ts';
import { twilioVoiceJoin } from './calls/voice-join.ts';
import { browserNotifyEnv, LIVE_CALL_PATH } from './pwa/notify.ts';
import { registerServiceWorker } from './pwa/register.ts';
import { focusJoin } from './components/JoinPanel.tsx';
import { navigate } from './router.ts';
import { browserStorage, LocalStore } from './store/local-store.ts';
import './styles/tokens.css';
import './styles/app.css';
import './styles/splash.css';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');

const timers = {
  setTimeout: (callback: () => void, ms: number) => window.setTimeout(callback, ms),
  clearTimeout: (handle: unknown) => {
    window.clearTimeout(handle as number);
  },
};
const fetcher = (url: string, init: RequestInit) => window.fetch(url, init);

// The live build (`build:live`, served by the call server on its own origin)
// places real calls (call-engine Req 4.9). Any other build plays the recorded
// demo in the browser, as the public site does until the server is deployed.
const source: EventSource =
  import.meta.env.MODE === 'live'
    ? new LiveSource({ baseUrl: '', fetch: fetcher, openSocket: browserSocket, voice: twilioVoiceJoin('', fetcher), timers }, window.location.origin)
    : new ReplaySource({ first: FIRST_RECORDING, returnCall: FIRST_RECORDING, clock: () => Date.now(), timers });

createRoot(root).render(
  <StrictMode>
    <App
      source={source}
      store={new LocalStore(browserStorage())}
      notifyEnv={browserNotifyEnv()}
      secureContext={window.isSecureContext}
      account={import.meta.env.MODE === 'live' ? httpAccountApi('', fetcher) : null}
    />
  </StrictMode>,
);

// A tap on the person-answered notification, or its Join action: the live
// call, with Join in focus.
registerServiceWorker(window, () => {
  navigate(LIVE_CALL_PATH);
  focusJoin();
});
