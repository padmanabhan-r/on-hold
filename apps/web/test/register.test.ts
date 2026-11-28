// Service worker registration only in a secure context (Req 10.2, 10.4).
import { describe, expect, it } from 'vitest';
import { registerServiceWorker, type RegisterWindow } from '../src/pwa/register.ts';

class TestContainer {
  readonly registered: { url: string; options: RegistrationOptions | undefined }[] = [];
  private readonly listeners: ((event: MessageEvent) => void)[] = [];

  register(url: string | URL, options?: RegistrationOptions): Promise<ServiceWorkerRegistration> {
    this.registered.push({ url: String(url), options });
    return Promise.resolve({} as ServiceWorkerRegistration);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void): void {
    if (type === 'message') this.listeners.push(listener);
  }

  post(data: unknown): void {
    for (const listener of this.listeners) listener(new MessageEvent('message', { data }));
  }
}

function testWindow(isSecureContext: boolean, container: TestContainer | undefined): RegisterWindow {
  return {
    isSecureContext,
    navigator: container === undefined ? {} : { serviceWorker: container as unknown as ServiceWorkerContainer },
  };
}

describe('registerServiceWorker', () => {
  it('registers /sw.js with scope / in a secure context, and opens the Live call screen when asked', () => {
    const container = new TestContainer();
    let opened = 0;
    expect(registerServiceWorker(testWindow(true, container), () => opened++)).toBe('registered');
    expect(container.registered).toEqual([{ url: '/sw.js', options: { scope: '/' } }]);
    container.post({ type: 'something-else' });
    container.post('open-live-call');
    expect(opened).toBe(0);
    container.post({ type: 'open-live-call' });
    expect(opened).toBe(1);
  });

  it('registers nothing outside a secure context', () => {
    const container = new TestContainer();
    expect(registerServiceWorker(testWindow(false, container), () => undefined)).toBe('insecure');
    expect(container.registered).toEqual([]);
  });

  it('reports a browser with no service worker support', () => {
    expect(registerServiceWorker(testWindow(true, undefined), () => undefined)).toBe('unsupported');
  });
});
