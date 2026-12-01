// The opening splash: once per visit, a tap or key skips it without doing
// anything else, reduced motion shows a still frame, and the start screen is
// there behind it from the first frame.
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SPLASH_KEY,
  SPLASH_LEAVE_MS,
  SPLASH_MS,
  SPLASH_STILL_MS,
  SPLASH_TEXT,
  shouldShowSplash,
} from '../src/components/Splash.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

const splash = () => document.querySelector('[data-testid="splash"]');

function reduceMotion() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('Opening splash', () => {
  it('plays once per visit over a start screen that is already there, and is gone by the time the motion ends', async () => {
    const first = renderApp({ path: '/' });
    expect(splash()).toBeTruthy();
    expect(splash()?.getAttribute('data-motion')).toBe('on');
    expect(screen.getByText(SPLASH_TEXT)).toBeTruthy();
    // The landing page and its demo button are rendered behind it.
    expect(screen.getAllByRole('button', { name: 'Try a sample call' }).length).toBeGreaterThan(0);
    expect(SPLASH_MS).toBeLessThanOrEqual(3000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_MS);
    });
    expect(splash()).toBeNull();
    first.unmount();
    renderApp({ path: '/' });
    expect(splash()).toBeNull();
    expect(window.sessionStorage.getItem(SPLASH_KEY)).toBe('1');
  });

  it('is skipped by a tap, and the tap does nothing else', () => {
    const source = new FakeEventSource();
    renderApp({ source, path: '/' });
    const overlay = splash();
    expect(overlay).toBeTruthy();
    fireEvent.click(overlay as Element);
    expect(splash()).toBeNull();
    expect(source.requests).toEqual([]);
    expect(window.location.pathname).toBe('/');
  });

  it('lets taps through to the start screen once the fade begins', async () => {
    renderApp({ path: '/' });
    expect(splash()?.getAttribute('data-leaving')).toBe('no');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_LEAVE_MS);
    });
    expect(splash()?.getAttribute('data-leaving')).toBe('yes');
    expect(SPLASH_LEAVE_MS).toBeLessThan(SPLASH_MS);
  });

  it('is skipped by a key press', () => {
    renderApp({ path: '/' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(splash()).toBeNull();
  });

  it('shows the final frame still under reduced motion, briefly', async () => {
    reduceMotion();
    renderApp({ path: '/' });
    expect(splash()?.getAttribute('data-motion')).toBe('off');
    expect(document.querySelectorAll('[data-motion="on"]')).toHaveLength(0);
    expect(SPLASH_STILL_MS).toBeLessThan(SPLASH_MS);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_STILL_MS);
    });
    expect(splash()).toBeNull();
  });

  it('never shows on a deep link, and only when storage can remember it', () => {
    renderApp({ path: '/app' });
    expect(splash()).toBeNull();
    renderApp({ path: '/app/saved' });
    expect(splash()).toBeNull();
    expect(shouldShowSplash('/app/call', window.sessionStorage)).toBe(false);
    expect(shouldShowSplash('/', null)).toBe(false);
    const refusing = { getItem: () => { throw new Error('denied'); } } as unknown as Storage;
    expect(shouldShowSplash('/', refusing)).toBe(false);
  });
});
