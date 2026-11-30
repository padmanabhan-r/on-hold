// The app's routes on the History API. A handful of screens need no router library.
// The landing page and Privacy sit at the top; the app itself lives under /app.
import { useSyncExternalStore, type MouseEvent } from 'react';

export type Route =
  | { readonly name: 'landing' }
  | { readonly name: 'new-call' }
  | { readonly name: 'call' }
  | { readonly name: 'saved' }
  | { readonly name: 'saved-company'; readonly companyId: string }
  | { readonly name: 'calls' }
  | { readonly name: 'call-detail'; readonly callId: string }
  | { readonly name: 'plans' }
  | { readonly name: 'privacy' }
  | { readonly name: 'redirect'; readonly to: string } // an old link, moved under /app
  | { readonly name: 'not-found' };

export type PageRoute = Exclude<Route, { name: 'not-found' } | { name: 'redirect' }>;

// The characters a Company_Id may hold; menu-map's loader checks the rest.
const COMPANY_ID = /^[a-z0-9-]{1,200}$/;
// A call identifier as the replay and the call server make them.
const CALL_ID = /^[A-Za-z0-9_-]{1,200}$/;

// The app's own pages: the screens that sit in the app shell.
export const APP_ROUTES: ReadonlySet<Route['name']> = new Set([
  'new-call',
  'call',
  'saved',
  'saved-company',
  'calls',
  'call-detail',
  'plans',
]);

export function parseRoute(pathname: string): Route {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  switch (path) {
    case '/':
      return { name: 'landing' };
    case '/privacy':
      return { name: 'privacy' };
    case '/app':
      return { name: 'new-call' };
    case '/app/call':
      return { name: 'call' };
    case '/app/saved':
      return { name: 'saved' };
    case '/app/calls':
      return { name: 'calls' };
    case '/app/plans':
      return { name: 'plans' };
    // Links from before the app moved under /app.
    case '/call':
      return { name: 'redirect', to: '/app/call' };
    case '/saved':
      return { name: 'redirect', to: '/app/saved' };
    case '/plans':
      return { name: 'redirect', to: '/app/plans' };
  }
  const saved = /^(\/app)?\/saved\/([^/]+)$/.exec(path);
  if (saved?.[2] !== undefined && COMPANY_ID.test(saved[2])) {
    return saved[1] === undefined
      ? { name: 'redirect', to: `/app/saved/${saved[2]}` }
      : { name: 'saved-company', companyId: saved[2] };
  }
  const call = /^\/app\/calls\/([^/]+)$/.exec(path);
  if (call?.[1] !== undefined && CALL_ID.test(call[1])) return { name: 'call-detail', callId: call[1] };
  return { name: 'not-found' };
}

export function routePath(route: PageRoute): string {
  switch (route.name) {
    case 'landing':
      return '/';
    case 'privacy':
      return '/privacy';
    case 'new-call':
      return '/app';
    case 'call':
      return '/app/call';
    case 'saved':
      return '/app/saved';
    case 'saved-company':
      return `/app/saved/${route.companyId}`;
    case 'calls':
      return '/app/calls';
    case 'call-detail':
      return `/app/calls/${route.callId}`;
    case 'plans':
      return '/app/plans';
  }
}

// pushState fires no event, so navigate() tells subscribers itself.
const NAVIGATE_EVENT = 'on-hold:navigate';

function announce(): void {
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

// Goes to an app path, which may carry a #fragment for a section of the page.
export function navigate(path: string): void {
  const here = window.location.pathname + window.location.hash;
  if (path === here) return;
  window.history.pushState(null, '', path);
  announce();
}

// Swaps the address for another without a new history entry (an old link).
export function redirect(path: string): void {
  window.history.replaceState(null, '', path + window.location.search + window.location.hash);
  announce();
}

// A click handler for an in-app <a href>: a plain click navigates without a
// page load; a modified or middle click keeps the browser's own behaviour.
export function followLink(path: string): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate(path);
  };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
}

function currentPath(): string {
  return window.location.pathname;
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, currentPath));
}

function currentHash(): string {
  return window.location.hash;
}

// The #fragment of the address, for pages that scroll to a section.
export function useHash(): string {
  return useSyncExternalStore(subscribe, currentHash);
}
