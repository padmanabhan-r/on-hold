// The routes for the three screens, and the App showing each one.
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App.tsx';
import { navigate, parseRoute, routePath } from '../src/router.ts';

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
    for (const path of ['/', '/call', '/saved', '/saved/demo-helpline']) {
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
      '/': 'Start',
      '/call': 'Live call',
      '/saved': 'Saved menus and past calls',
      '/saved/demo-helpline': 'Saved menus and past calls',
    };
    for (const [path, heading] of Object.entries(headings)) {
      window.history.replaceState(null, '', path);
      const { unmount } = render(<App />);
      expect(screen.getByRole('heading', { level: 1 }).textContent, path).toBe(heading);
      unmount();
    }
  });

  it('follows navigate() and the back button', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Start');
    act(() => navigate('/call'));
    expect(window.location.pathname).toBe('/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Live call');
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Start');
  });

  it('offers a way back to the start from an unknown path', async () => {
    window.history.replaceState(null, '', '/nowhere');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
    await userEvent.click(screen.getByRole('link', { name: 'Go to the start' }));
    expect(window.location.pathname).toBe('/');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Start');
  });
});
