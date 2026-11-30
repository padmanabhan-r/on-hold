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
export const LIVE_CALL_PATH = '/app/call';
export const JOIN_ACTION = 'join';
// Long, short, long: it reads as a call, not a message.
export const PERSON_ANSWERED_VIBRATION: readonly number[] = [400, 150, 400, 150, 800];

// The options the notification is shown with. Some (actions, renotify,
// vibrate) are newer than TypeScript's NotificationOptions, so the type is
// widened here; browsers that lack one ignore it.
export interface PersonAnsweredOptions extends NotificationOptions {
  readonly renotify: boolean;
  readonly requireInteraction: boolean;
  readonly vibrate: readonly number[];
  readonly actions: readonly { readonly action: string; readonly title: string }[];
  readonly data: { readonly path: string };
}

// Names the company and the Join_Window; never a phone number (Req 6.6).
export function personAnsweredText(companyName: string, fictional: boolean): { title: string; body: string } {
  const name = fictional ? `${companyName} (fictional)` : companyName;
  return { title: 'A person answered', body: `${name}: join within ${String(DEMO_JOIN_WINDOW_SECONDS)} seconds.` };
}

// It stays until it is dealt with, buzzes again even if an older one with the
// same tag is still showing, and offers Join, which opens the live call with
// Join ready to tap (the service worker handles the click).
export function personAnsweredOptions(companyName: string, fictional: boolean): { title: string; options: PersonAnsweredOptions } {
  const { title, body } = personAnsweredText(companyName, fictional);
  return {
    title,
    options: {
      body,
      tag: PERSON_ANSWERED_TAG,
      renotify: true,
      requireInteraction: true,
      vibrate: PERSON_ANSWERED_VIBRATION,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      actions: [{ action: JOIN_ACTION, title: 'Join' }],
      data: { path: LIVE_CALL_PATH },
    },
  };
}

// Shows the notification. False when it couldn't be shown, so the page says
// notifications are off (Req 6.8).
export async function showPersonAnswered(env: NotifyEnv, companyName: string, fictional: boolean): Promise<boolean> {
  if (env.serviceWorker === null || env.notification?.permission !== 'granted') return false;
  try {
    const registration = await env.serviceWorker.getRegistration();
    if (registration === undefined) return false;
    const { title, options } = personAnsweredOptions(companyName, fictional);
    // No `navigate`: it would skip the worker's notificationclick handler.
    await registration.showNotification(title, options);
    return true;
  } catch {
    return false;
  }
}
