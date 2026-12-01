// Renders the whole app at a path with a test Event_Source, a fake Storage and
// a notification environment the test controls.
import { render, type RenderResult } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/App.tsx';
import type { AccountApi } from '../../src/calls/account.ts';
import type { PlayerContext } from '../../src/calls/listen-player.ts';
import type { EventSource } from '../../src/calls/event-source.ts';
import type { NotifyEnv } from '../../src/pwa/notify.ts';
import { LocalStore } from '../../src/store/local-store.ts';
import { FakeEventSource } from './fake-source.ts';
import { FakeStorage } from './fake-storage.ts';

export interface FakeNotify {
  readonly env: NotifyEnv;
  readonly requestPermission: ReturnType<typeof vi.fn>;
  readonly showNotification: ReturnType<typeof vi.fn>;
}

export interface NotifyOptions {
  readonly secure?: boolean;
  readonly permission?: NotificationPermission;
  readonly answer?: NotificationPermission; // what requestPermission resolves to
  readonly registered?: boolean;
  readonly showFails?: boolean;
}

export function fakeNotify(options: NotifyOptions = {}): FakeNotify {
  const state = { permission: options.permission ?? 'default' };
  const requestPermission = vi.fn(() => {
    state.permission = options.answer ?? 'granted';
    return Promise.resolve(state.permission);
  });
  const showNotification = vi.fn(() =>
    options.showFails === true ? Promise.reject(new TypeError('No active worker')) : Promise.resolve(),
  );
  const registration = { showNotification } as unknown as ServiceWorkerRegistration;
  const env: NotifyEnv = {
    isSecureContext: options.secure ?? true,
    notification: {
      get permission() {
        return state.permission;
      },
      requestPermission,
    },
    serviceWorker: {
      getRegistration: () => Promise.resolve(options.registered === false ? undefined : registration),
    },
  };
  return { env, requestPermission, showNotification };
}

export interface RenderAppOptions {
  readonly path?: string;
  readonly source?: EventSource;
  readonly storage?: FakeStorage;
  readonly notify?: FakeNotify;
  readonly secure?: boolean;
  readonly account?: AccountApi;
  readonly playerContext?: () => PlayerContext | null;
}

export interface RenderedApp extends RenderResult {
  readonly source: EventSource;
  readonly storage: FakeStorage;
  readonly notify: FakeNotify;
}

export function renderApp(options: RenderAppOptions = {}): RenderedApp {
  window.history.replaceState(null, '', options.path ?? '/app');
  const source = options.source ?? new FakeEventSource();
  const storage = options.storage ?? new FakeStorage();
  const notify = options.notify ?? fakeNotify();
  const result = render(
    <App
      source={source}
      store={new LocalStore(storage)}
      notifyEnv={notify.env}
      secureContext={options.secure ?? true}
      account={options.account ?? null}
      {...(options.playerContext === undefined ? {} : { playerContext: options.playerContext })}
    />,
  );
  return { ...result, source, storage, notify };
}
