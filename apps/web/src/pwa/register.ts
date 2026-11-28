// Registers the service worker, only in a secure context (Req 10.2, 10.4),
// and follows its request to show the Live call screen after a notification
// tap (Req 6.7).

export type RegisterOutcome = 'registered' | 'insecure' | 'unsupported';

// The parts of `window` this module uses, so tests can pass their own.
export interface RegisterWindow {
  readonly isSecureContext: boolean;
  readonly navigator: { readonly serviceWorker?: Pick<ServiceWorkerContainer, 'register' | 'addEventListener'> };
}

export function isOpenLiveCallMessage(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { type?: unknown }).type === 'open-live-call';
}

export function registerServiceWorker(win: RegisterWindow, onOpenLiveCall: () => void): RegisterOutcome {
  if (!win.isSecureContext) return 'insecure';
  const container = win.navigator.serviceWorker;
  if (container === undefined) return 'unsupported';
  container.addEventListener('message', (event: MessageEvent) => {
    if (isOpenLiveCallMessage(event.data)) onOpenLiveCall();
  });
  // A failed registration leaves the app working without install or
  // notifications; the screens check for a registration before using one.
  container.register('/sw.js', { scope: '/' }).catch(() => undefined);
  return 'registered';
}
