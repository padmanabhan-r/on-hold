// The routes: the landing page and Privacy at the top, the app under /app,
// old links redirected, and the App showing each page.
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { navigate, parseRoute, routePath, type PageRoute } from '../src/router.ts';
import { renderApp } from './support/render-app.tsx';

const LANDING = 'Companies put a robot between you and their people. On Hold hands you the person.';
const NO_CALL = 'No call right now';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('parseRoute and routePath', () => {
  it('maps each page path to its route and back', () => {
    const routes: Record<string, PageRoute> = {
      '/': { name: 'landing' },
      '/privacy': { name: 'privacy' },
      '/app': { name: 'new-call' },
      '/app/call': { name: 'call' },
      '/app/saved': { name: 'saved' },
      '/app/saved/demo-helpline': { name: 'saved-company', companyId: 'demo-helpline' },
      '/app/calls': { name: 'calls' },
      '/app/calls/replay-abc_1': { name: 'call-detail', callId: 'replay-abc_1' },
      '/app/plans': { name: 'plans' },
    };
    for (const [path, route] of Object.entries(routes)) {
      expect(parseRoute(path), path).toEqual(route);
      expect(parseRoute(`${path}/`), path).toEqual(route);
      expect(routePath(route)).toBe(path);
    }
  });

  it('sends the old links to their new pages under /app', () => {
    expect(parseRoute('/call')).toEqual({ name: 'redirect', to: '/app/call' });
    expect(parseRoute('/saved')).toEqual({ name: 'redirect', to: '/app/saved' });
    expect(parseRoute('/saved/demo-helpline')).toEqual({ name: 'redirect', to: '/app/saved/demo-helpline' });
    expect(parseRoute('/plans')).toEqual({ name: 'redirect', to: '/app/plans' });
  });

  it('gives not-found for unknown paths and ids with other characters', () => {
    for (const path of ['/calls', '/start', '/app/nowhere', '/saved/Demo', '/app/saved/a%20b', '/app/saved/a/b', '/app/calls/a%20b', '/app/calls/a/b']) {
      expect(parseRoute(path), path).toEqual({ name: 'not-found' });
    }
  });
});

describe('App', () => {
  it('shows a heading for each page at its path', () => {
    const headings: Record<string, string> = {
      '/': LANDING,
      '/privacy': 'Privacy',
      '/app': 'New call',
      '/app/call': NO_CALL,
      '/app/saved': 'Saved menus',
      '/app/calls': 'Past calls',
      '/app/calls/nothing-here': 'Call not found',
      '/app/plans': 'Plans',
    };
    for (const [path, heading] of Object.entries(headings)) {
      const { unmount } = renderApp({ path });
      expect(screen.getByRole('heading', { level: 1 }).textContent, path).toBe(heading);
      unmount();
    }
  });

  it('redirects each old link in place, without a new history entry', () => {
    const moved: Record<string, [string, string]> = {
      '/call': ['/app/call', NO_CALL],
      '/saved': ['/app/saved', 'Saved menus'],
      '/plans': ['/app/plans', 'Plans'],
    };
    for (const [from, [to, heading]] of Object.entries(moved)) {
      const before = window.history.length;
      const { unmount } = renderApp({ path: from });
      expect(window.location.pathname, from).toBe(to);
      expect(window.history.length, from).toBe(before);
      expect(screen.getByRole('heading', { level: 1 }).textContent, from).toBe(heading);
      unmount();
    }
  });

  it('keeps the company when an old saved-menu link redirects', () => {
    renderApp({ path: '/saved/demo-helpline' });
    expect(window.location.pathname).toBe('/app/saved/demo-helpline');
    expect(screen.getByRole('link', { name: 'Saved menus' })).toBeTruthy();
  });

  it('follows navigate() and the back button', async () => {
    renderApp({ path: '/' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(LANDING);
    act(() => navigate('/app/call'));
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(NO_CALL);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(LANDING);
  });

  it('offers a way back to the start from an unknown path', async () => {
    renderApp({ path: '/nowhere' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
    await userEvent.click(screen.getByRole('link', { name: 'Go to the start' }));
    expect(window.location.pathname).toBe('/');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(LANDING);
  });
});
