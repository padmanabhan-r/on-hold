// The routes for the three screens, and the App showing each one.
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { navigate, parseRoute, routePath } from '../src/router.ts';
import { renderApp } from './support/render-app.tsx';

const START = 'Companies put a robot between you and their people. On Hold hands you the person.';
const NO_CALL = 'No call right now';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('parseRoute and routePath', () => {
  it('maps each screen path to its route and back', () => {
    expect(parseRoute('/')).toEqual({ name: 'start' });
    expect(parseRoute('/call')).toEqual({ name: 'call' });
    expect(parseRoute('/call/')).toEqual({ name: 'call' });
    expect(parseRoute('/saved')).toEqual({ name: 'saved' });
    expect(parseRoute('/saved/demo-helpline')).toEqual({ name: 'saved-company', companyId: 'demo-helpline' });
    expect(parseRoute('/plans')).toEqual({ name: 'plans' });
    for (const path of ['/', '/call', '/saved', '/saved/demo-helpline', '/plans']) {
      const route = parseRoute(path);
      if (route.name === 'not-found') throw new Error(path);
      expect(routePath(route)).toBe(path);
    }
  });

  it('gives not-found for unknown paths and company ids with other characters', () => {
    for (const path of ['/calls', '/saved/Demo', '/saved/a%20b', '/saved/a/b', '/start']) {
      expect(parseRoute(path), path).toEqual({ name: 'not-found' });
    }
  });
});

describe('App', () => {
  it('shows a heading for each screen at its path', () => {
    const headings: Record<string, string> = {
      '/': START,
      '/call': NO_CALL,
      '/saved': 'Saved menus and past calls',
      '/saved/demo-helpline': 'Saved menus and past calls',
      '/plans': 'Plans',
    };
    for (const [path, heading] of Object.entries(headings)) {
      const { unmount } = renderApp({ path });
      expect(screen.getByRole('heading', { level: 1 }).textContent, path).toBe(heading);
      unmount();
    }
  });

  it('follows navigate() and the back button', async () => {
    renderApp();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(START);
    act(() => navigate('/call'));
    expect(window.location.pathname).toBe('/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(NO_CALL);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(START);
  });

  it('offers a way back to the start from an unknown path', async () => {
    renderApp({ path: '/nowhere' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
    await userEvent.click(screen.getByRole('link', { name: 'Go to the start' }));
    expect(window.location.pathname).toBe('/');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(START);
  });
});
