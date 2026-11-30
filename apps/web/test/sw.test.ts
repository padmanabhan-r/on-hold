// The service worker in public/sw.js, run in the harness (Req 6.7, 10.3).
import { describe, expect, it } from 'vitest';
import {
  createSwHarness,
  fakeNotification,
  FakeWindowClient,
  jsonResponse,
  notFound,
  ORIGIN,
  textResponse,
  type Network,
} from './support/sw-harness.ts';

const SHELL = '<!doctype html><title>On Hold</title>';
const SCRIPT = 'console.log("app")';

function build(version: string): Network {
  const files: Record<string, () => Response> = {
    '/precache.json': () => jsonResponse({ version, files: ['/', '/assets/index-abc.js', '/manifest.webmanifest'] }),
    '/': () => textResponse(SHELL, 'text/html'),
    '/assets/index-abc.js': () => textResponse(SCRIPT, 'text/javascript'),
    '/manifest.webmanifest': () => jsonResponse({ name: 'On Hold' }),
  };
  return (url) => files[new URL(url).pathname]?.() ?? notFound();
}

const offline: Network = () => 'offline';

describe('install', () => {
  it('caches every file in precache.json under on-hold-<version>', async () => {
    const sw = createSwHarness(build('v1'));
    await sw.fire('install');
    expect(await sw.caches.keys()).toEqual(['on-hold-v1']);
    const cache = sw.caches.caches.get('on-hold-v1');
    expect([...(cache?.entries.keys() ?? [])].sort()).toEqual(
      [`${ORIGIN}/`, `${ORIGIN}/assets/index-abc.js`, `${ORIGIN}/manifest.webmanifest`].sort(),
    );
  });

  it('makes no cache when there is no precache.json, and then passes requests through', async () => {
    const sw = createSwHarness((url) =>
      new URL(url).pathname === '/precache.json' ? notFound() : textResponse('from network'),
    );
    await sw.fire('install');
    expect(await sw.caches.keys()).toEqual([]);
    const fired = await sw.fetchEvent('/src/main.tsx');
    expect(await fired.response?.text()).toBe('from network');
  });

  it('treats an HTML answer for precache.json (a dev server fallback) as no precache', async () => {
    const sw = createSwHarness(() => textResponse(SHELL, 'text/html'));
    await sw.fire('install');
    expect(await sw.caches.keys()).toEqual([]);
  });
});

describe('offline after one load', () => {
  it('opens the cached app shell for any navigation and serves assets from the cache', async () => {
    const sw = createSwHarness(build('v1'));
    await sw.fire('install');
    await sw.fire('activate');
    sw.setNetwork(offline);
    for (const path of ['/', '/app', '/app/call', '/app/saved/demo-helpline', '/app/calls/replay-1', '/privacy']) {
      const fired = await sw.fetchEvent(path, 'navigate');
      expect(await fired.response?.text(), path).toBe(SHELL);
    }
    const asset = await sw.fetchEvent('/assets/index-abc.js');
    expect(await asset.response?.text()).toBe(SCRIPT);
  });

  it('goes to the network first for a navigation while online', async () => {
    const sw = createSwHarness(build('v1'));
    await sw.fire('install');
    sw.setNetwork((url) => (new URL(url).pathname === '/app/call' ? textResponse('fresh', 'text/html') : build('v1')(url)));
    const fired = await sw.fetchEvent('/app/call', 'navigate');
    expect(await fired.response?.text()).toBe('fresh');
  });

  it('leaves other origins and non-GET requests to the browser', async () => {
    const sw = createSwHarness(build('v1'));
    expect((await sw.fire('fetch', { request: { url: 'https://elsewhere.test/a.js', mode: 'cors', method: 'GET' } })).respondedWith).toBe(false);
    expect((await sw.fetchEvent('/api', 'cors', 'POST')).respondedWith).toBe(false);
  });
});

describe('activate and later builds', () => {
  it('deletes older On Hold caches, keeps other caches, and claims open pages', async () => {
    const sw = createSwHarness(build('v1'));
    await sw.fire('install');
    await sw.caches.open('someone-else');
    sw.setNetwork(build('v2'));
    await sw.fire('activate');
    expect((await sw.caches.keys()).sort()).toEqual(['on-hold-v2', 'someone-else']);
    expect(sw.clients.claimed).toBe(true);
  });

  it('moves to a new build on the next online navigation', async () => {
    const sw = createSwHarness(build('v1'));
    await sw.fire('install');
    await sw.fire('activate');
    sw.setNetwork(build('v2'));
    await sw.fetchEvent('/', 'navigate');
    expect(await sw.caches.keys()).toEqual(['on-hold-v2']);
  });
});

describe('notificationclick', () => {
  it('closes the notification, then focuses an open window and tells it to show the Live call screen with Join in focus', async () => {
    const sw = createSwHarness(build('v1'));
    const open = new FakeWindowClient();
    sw.clients.windows.push(open, new FakeWindowClient());
    const notification = fakeNotification({ path: '/app/call' });
    await sw.fire('notificationclick', { notification });
    expect(notification.closed).toBe(true);
    expect(open.focused).toBe(true);
    expect(open.messages).toEqual([{ type: 'open-live-call', focus: 'join', action: 'open' }]);
    expect(sw.clients.windows[1]?.messages).toEqual([]);
    expect(sw.clients.opened).toEqual([]);
    expect(sw.clients.matchAllOptions).toEqual([{ type: 'window', includeUncontrolled: true }]);
  });

  it('does the same for the Join action: the live call, Join in focus, and never a join on its own', async () => {
    const sw = createSwHarness(build('v1'));
    const open = new FakeWindowClient();
    sw.clients.windows.push(open);
    const notification = fakeNotification({ path: '/app/call' });
    await sw.fire('notificationclick', { notification, action: 'join' });
    expect(notification.closed).toBe(true);
    expect(open.focused).toBe(true);
    expect(open.messages).toEqual([{ type: 'open-live-call', focus: 'join', action: 'join' }]);
  });

  it('opens a new window at the Live call screen when no window is open', async () => {
    const sw = createSwHarness(build('v1'));
    const notification = fakeNotification({ path: '/app/call' });
    await sw.fire('notificationclick', { notification });
    expect(notification.closed).toBe(true);
    expect(sw.clients.opened).toEqual(['/app/call']);
  });
});
