// The Privacy page and its link from the Start screen.
import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRoute, routePath } from '../src/router.ts';
import { DELETION_EMAIL, PROCESSORS } from '../src/routes/PrivacyScreen.tsx';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('Privacy page', () => {
  it('has a route at /privacy', () => {
    expect(parseRoute('/privacy')).toEqual({ name: 'privacy' });
    expect(routePath({ name: 'privacy' })).toBe('/privacy');
  });

  it('renders its heading at /privacy', () => {
    renderApp({ path: '/privacy' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Privacy');
  });

  it('is linked from the Start screen and opens', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('link', { name: 'Privacy' }));
    expect(window.location.pathname).toBe('/privacy');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Privacy');
  });

  it('names the deletion email and the five processors', () => {
    renderApp({ path: '/privacy' });
    const mail = screen.getByRole('link', { name: DELETION_EMAIL });
    expect(mail.getAttribute('href')).toBe(`mailto:${DELETION_EMAIL}`);
    const who = screen.getByRole('heading', { name: 'Who handles your data' }).closest('section');
    if (who === null) throw new Error('no section');
    for (const name of ['Twilio', 'ElevenLabs', 'Anthropic', 'AWS', 'Cloudflare']) {
      expect(within(who).getByText(name), name).toBeTruthy();
    }
    expect(PROCESSORS).toHaveLength(5);
  });

  it('says On Hold keeps no call audio, ElevenLabs may, the 7-day transcript period, and US and Canada', () => {
    renderApp({ path: '/privacy' });
    const text = document.body.textContent ?? '';
    expect(text).toContain('On Hold keeps no call audio');
    expect(text).toContain('ElevenLabs, which may keep the audio it is sent under its own terms');
    expect(text).toContain('US and Canada');
    expect(text).toContain('7 days');
    expect(text).toContain('sells nothing');
  });

  it('carries no image and no phone number', () => {
    renderApp({ path: '/privacy' });
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });
});
