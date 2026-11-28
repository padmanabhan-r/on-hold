// The "a person answered" notification (Req 6.5 to 6.8), shown through the
// service worker's registration. Permission is asked only from a tap on
// Notify me. The parts of the browser used are passed in, so tests give their own.
import { DEMO_JOIN_WINDOW_SECONDS } from '@on-hold/protocol';

// ask: Notify me can be offered. on: permission granted. off: denied,
// unsupported, an insecure connection or no service worker.
export type NotifyState = 'ask' | 'on' | 'off';

export interface NotifyEnv {
  readonly isSecureContext: boolean;
  readonly notification: {
    readonly permission: NotificationPermission;
    requestPermission(): Promise<NotificationPermission>;
  } | null;
  readonly serviceWorker: {
    getRegistration(): Promise<Pick<ServiceWorkerRegistration, 'showNotification'> | undefined>;
  } | null;
}

export function browserNotifyEnv(): NotifyEnv {
  const hasNotification = typeof window.Notification === 'function';
  const container = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  return {
    isSecureContext: window.isSecureContext,
    notification: hasNotification ? window.Notification : null,
    serviceWorker: container,
  };
}

async function hasRegistration(env: NotifyEnv): Promise<boolean> {
  if (env.serviceWorker === null) return false;
  try {
    return (await env.serviceWorker.getRegistration()) !== undefined;
  } catch {
    return false;
  }
}

// What the Notify me control can offer now, without asking for anything.
export async function checkNotifications(env: NotifyEnv): Promise<NotifyState> {
  if (!env.isSecureContext || env.notification === null) return 'off';
  if (env.notification.permission === 'denied') return 'off';
  if (!(await hasRegistration(env))) return 'off';
  return env.notification.permission === 'granted' ? 'on' : 'ask';
}

// Called only from the Notify me tap (Req 6.5). `default` counts as denied.
export async function requestNotifications(env: NotifyEnv): Promise<NotifyState> {
  if (env.notification === null) return 'off';
  try {
    const answer = await env.notification.requestPermission();
    if (answer !== 'granted') return 'off';
  } catch {
    return 'off';
  }
  return (await hasRegistration(env)) ? 'on' : 'off';
}

export const PERSON_ANSWERED_TAG = 'person-answered';

// Names the company and the Join_Window; never a phone number (Req 6.6).
export function personAnsweredText(companyName: string, fictional: boolean): { title: string; body: string } {
  const name = fictional ? `${companyName} (fictional)` : companyName;
  return { title: 'A person answered', body: `${name}: join within ${String(DEMO_JOIN_WINDOW_SECONDS)} seconds.` };
}

// Shows the notification. False when it couldn't be shown, so the page says
// notifications are off (Req 6.8).
export async function showPersonAnswered(env: NotifyEnv, companyName: string, fictional: boolean): Promise<boolean> {
  if (env.serviceWorker === null || env.notification?.permission !== 'granted') return false;
  try {
    const registration = await env.serviceWorker.getRegistration();
    if (registration === undefined) return false;
    const { title, body } = personAnsweredText(companyName, fictional);
    // No `navigate`: it would skip the worker's notificationclick handler.
    await registration.showNotification(title, { body, tag: PERSON_ANSWERED_TAG, data: { path: '/call' } });
    return true;
  } catch {
    return false;
  }
}
