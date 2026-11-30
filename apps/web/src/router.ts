// The app's routes on the History API. A handful of screens need no router library.
import { useSyncExternalStore, type MouseEvent } from 'react';

export type Route =
  | { readonly name: 'start' }
  | { readonly name: 'call' }
  | { readonly name: 'saved' }
  | { readonly name: 'saved-company'; readonly companyId: string }
  | { readonly name: 'privacy' }
  | { readonly name: 'plans' }
  | { readonly name: 'not-found' };

// The characters a Company_Id may hold; menu-map's loader checks the rest.
const COMPANY_ID = /^[a-z0-9-]{1,200}$/;

export function parseRoute(pathname: string): Route {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (path === '/') return { name: 'start' };
  if (path === '/call') return { name: 'call' };
  if (path === '/saved') return { name: 'saved' };
  if (path === '/privacy') return { name: 'privacy' };
  if (path === '/plans') return { name: 'plans' };
  const saved = /^\/saved\/([^/]+)$/.exec(path);
  if (saved?.[1] !== undefined && COMPANY_ID.test(saved[1])) return { name: 'saved-company', companyId: saved[1] };
  return { name: 'not-found' };
}

export function routePath(route: Exclude<Route, { name: 'not-found' }>): string {
  switch (route.name) {
    case 'start':
      return '/';
    case 'call':
      return '/call';
    case 'saved':
      return '/saved';
    case 'saved-company':
      return `/saved/${route.companyId}`;
    case 'privacy':
      return '/privacy';
    case 'plans':
      return '/plans';
  }
}

// pushState fires no event, so navigate() tells subscribers itself.
const NAVIGATE_EVENT = 'on-hold:navigate';

export function navigate(path: string): void {
  if (path === window.location.pathname) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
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
