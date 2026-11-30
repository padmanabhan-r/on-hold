// On Hold service worker, served from /sw.js with scope /.
//
// install:           cache every file listed in /precache.json (Req 10.3).
// activate:          delete older On Hold caches and take control of open pages.
// fetch:             same-origin GETs come from the cache first; a navigation
//                    tries the network and falls back to the cached app shell.
// notificationclick: close the notification, then bring an open window to the
//                    Live call screen with Join ready to tap, or open one
//                    there (Req 6.7). A tap on the notification and a tap on
//                    its Join action do the same: the page never joins for
//                    you, a person must still tap Join.
//
// The build writes /precache.json. The dev server has none, so there no cache
// is made and every request goes to the network.

const CACHE_PREFIX = 'on-hold-';
const PRECACHE_URL = '/precache.json';
const SHELL_URL = '/';
const LIVE_CALL_PATH = '/app/call';

// The latest precache list, or null when there is none (the dev server).
async function readPrecache() {
  const response = await fetch(PRECACHE_URL, { cache: 'no-store' });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.includes('json')) return null;
  try {
    const manifest = await response.json();
    if (typeof manifest.version !== 'string' || !Array.isArray(manifest.files)) return null;
    return manifest;
  } catch {
    return null;
  }
}

// Caches the files of the latest build, unless that cache already exists.
// Returns the cache's name, or null when there is nothing to cache.
async function precache() {
  const manifest = await readPrecache();
  if (manifest === null) return null;
  const name = CACHE_PREFIX + manifest.version;
  if (!(await caches.has(name))) {
    const cache = await caches.open(name);
    try {
      await cache.addAll(manifest.files);
    } catch (error) {
      await caches.delete(name);
      throw error;
    }
  }
  return name;
}

async function deleteCachesOtherThan(keep) {
  for (const name of await caches.keys()) {
    if (name.startsWith(CACHE_PREFIX) && name !== keep) await caches.delete(name);
  }
}

async function onInstall() {
  await precache();
}

async function onActivate() {
  try {
    const current = await precache();
    if (current !== null) await deleteCachesOtherThan(current);
  } catch {
    // Offline while activating: keep every cache until the next navigation.
  }
  await self.clients.claim();
}

async function fromCacheFirst(request) {
  const cached = await caches.match(request);
  return cached ?? fetch(request);
}

// A navigation goes to the network so an online page is always the latest
// build. Each one also refreshes the cache, because this file never changes
// between builds and so the browser never installs a new worker. Offline, the
// cached app shell opens and its router shows the right screen.
async function navigate(event) {
  try {
    const response = await fetch(event.request);
    event.waitUntil(
      precache()
        .then((current) => (current === null ? undefined : deleteCachesOtherThan(current)))
        .catch(() => undefined),
    );
    return response;
  } catch {
    const shell = await caches.match(SHELL_URL);
    return shell ?? Response.error();
  }
}

function onFetch(event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === 'navigate' ? navigate(event) : fromCacheFirst(request));
}

// WindowClient.url doesn't change on single-page navigation, so windows are
// not matched by URL: the first one is told to show the Live call screen and
// put Join in focus.
async function openLiveCall(action) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = windows[0];
  if (open === undefined) {
    await self.clients.openWindow(LIVE_CALL_PATH);
    return;
  }
  open.postMessage({ type: 'open-live-call', focus: 'join', action: action === 'join' ? 'join' : 'open' });
  await open.focus();
}

function onNotificationClick(event) {
  event.notification.close();
  event.waitUntil(openLiveCall(event.action));
}

self.addEventListener('install', (event) => event.waitUntil(onInstall()));
self.addEventListener('activate', (event) => event.waitUntil(onActivate()));
self.addEventListener('fetch', onFetch);
self.addEventListener('notificationclick', onNotificationClick);
