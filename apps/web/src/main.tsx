import '@fontsource-variable/archivo/wdth.css';
import { FIRST_RECORDING } from '@on-hold/protocol';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ReplaySource } from './calls/replay-source.ts';
import { browserNotifyEnv } from './pwa/notify.ts';
import { registerServiceWorker } from './pwa/register.ts';
import { navigate } from './router.ts';
import { browserStorage, LocalStore } from './store/local-store.ts';
import './styles/tokens.css';
import './styles/app.css';
import './styles/splash.css';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');

// The only Event_Source in this spec: recorded demo calls played in the
// browser. The return call that follows a saved route comes later, so for
// now both slots hold the first call.
const source = new ReplaySource({
  first: FIRST_RECORDING,
  returnCall: FIRST_RECORDING,
  clock: () => Date.now(),
  timers: {
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: (handle) => {
      window.clearTimeout(handle as number);
    },
  },
});

createRoot(root).render(
  <StrictMode>
    <App
      source={source}
      store={new LocalStore(browserStorage())}
      notifyEnv={browserNotifyEnv()}
      secureContext={window.isSecureContext}
    />
  </StrictMode>,
);

registerServiceWorker(window, () => navigate('/call'));
