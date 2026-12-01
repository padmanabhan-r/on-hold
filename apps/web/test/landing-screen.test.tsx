// The landing page at /: the promise, one tap into the demo call, the preview
// drawing the map, how it works, what the person is told and what is kept,
// the plans, and the frame's links and footer.
import { DEMO_APOLOGY, DEMO_COMPANY_ID, DEMO_NOTICE } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY } from '../src/companies.ts';
import { CONTACT_EMAIL } from '../src/components/AppShell.tsx';
import { PAUSE_LABEL, PLAY_LABEL, PREVIEW_NOTE, previewHoldSeconds } from '../src/components/MapPreview.tsx';
import { HEADLINE_LEAD, HEADLINE_TURN, TRY_BUTTON, tryFacts } from '../src/routes/LandingScreen.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

const tryButtons = () => screen.getAllByRole('button', { name: TRY_BUTTON });

describe('Landing page', () => {
  it('leads with the promise, then Try a sample call and its facts, before any other control in the page', () => {
    renderApp({ path: '/' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${HEADLINE_LEAD} ${HEADLINE_TURN}`);
    const first = document.querySelector<HTMLElement>('main button, main a[href]');
    expect(first).toBe(tryButtons()[0]);
    const facts = document.getElementById(first?.getAttribute('aria-describedby') ?? '');
    // The recording plays in about a minute; a real sample call on the live site takes about two.
    expect(facts?.textContent).toBe(tryFacts(false));
    expect(tryFacts(false)).toBe('Cobweb Lane, a made-up company · about a minute · no sign-in');
    expect(tryFacts(true)).toBe('Cobweb Lane, a made-up company · about 2 minutes · no sign-in');
  });

  it('starts the demo call in one tap, with today’s reason, and opens it in the app', async () => {
    const source = new FakeEventSource();
    renderApp({ path: '/', source });
    await userEvent.click(tryButtons()[0] as HTMLElement);
    expect(source.requests).toEqual([{ companyId: DEMO_COMPANY_ID, reason: DEMO_COMPANY.defaultReason }]);
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${DEMO_COMPANY.name} Fictional`);
  });

  it('offers Back to your call instead while a call is live', async () => {
    const source = new FakeEventSource();
    renderApp({ path: '/', source });
    await userEvent.click(tryButtons()[0] as HTMLElement);
    act(() => void source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' }));
    act(() => window.history.pushState(null, '', '/'));
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.queryByRole('button', { name: TRY_BUTTON })).toBeNull();
    await userEvent.click(screen.getAllByRole('button', { name: 'Back to your call' })[0] as HTMLElement);
    expect(window.location.pathname).toBe('/app/call');
    expect(source.requests).toHaveLength(1);
  });

  it('names a cap that refuses the demo call, and stays on the page', async () => {
    const source = new FakeEventSource();
    source.result = { ok: false, refusal: { cap: 'off_switch', resetsAt: null } };
    renderApp({ path: '/', source });
    await userEvent.click(tryButtons()[0] as HTMLElement);
    expect(window.location.pathname).toBe('/');
    expect(screen.getByRole('alert').textContent).toBe('On Hold has paused new calls for now. Try again later.');
  });

  it('labels the preview a recorded demo, lets it be paused, and counts the recording’s own hold time', async () => {
    renderApp({ path: '/' });
    expect(screen.getByText(PREVIEW_NOTE)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: PAUSE_LABEL }));
    expect(screen.getByRole('button', { name: PLAY_LABEL })).toBeTruthy();
    expect(document.querySelectorAll('.preview .signal')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: PLAY_LABEL }));
    expect(screen.getByRole('button', { name: PAUSE_LABEL })).toBeTruthy();
    expect(previewHoldSeconds('in_menu', 99_999)).toBe(0);
    expect(previewHoldSeconds('on_hold', 0)).toBe(0);
    expect(previewHoldSeconds('person_answered', 0)).toBe(36);
    expect(previewHoldSeconds('on_hold', 14_800)).toBe(36);
  });

  it('says how it works in three stages, word for word what the person who answers hears, and what is kept', () => {
    renderApp({ path: '/' });
    const how = screen.getByRole('region', { name: 'How it works' });
    expect(within(how).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'It works the menu',
      'It waits on hold',
      'You talk to the person',
    ]);
    const honest = screen.getByRole('region', { name: 'The person who answers hears the truth first' });
    expect(honest.textContent).toContain(DEMO_NOTICE);
    expect(honest.textContent).toContain(DEMO_APOLOGY);
    expect(honest.textContent).toContain('On Hold keeps none');
    expect(honest.textContent).toContain('7 days');
    expect(within(honest).getByRole('link', { name: 'Read the privacy page' }).getAttribute('href')).toBe('/privacy');
  });

  it('lists the five plans, each Coming soon, with nothing to buy', () => {
    renderApp({ path: '/' });
    const plans = screen.getByRole('region', { name: 'Plans' });
    const rows = [...plans.querySelectorAll('.offer__plan')].map((plan) => [
      plan.querySelector('.offer__name')?.textContent,
      plan.querySelector('.offer__price')?.textContent,
      plan.querySelector('.offer__status')?.textContent,
    ]);
    expect(rows).toEqual([
      ['First call', 'Free', 'Coming soon'],
      ['One call', '$3.99', 'Coming soon'],
      ['3 calls', '$9.99', 'Coming soon'],
      ['10 calls', '$29.99', 'Coming soon'],
      ['Plus', '$8.99 a month', 'Coming soon'],
    ]);
    expect(within(plans).queryAllByRole('button')).toHaveLength(0);
    expect(plans.textContent).toContain('A credit covers up to 60 minutes on hold');
  });

  it('has the site links and Open the app in its bar, and the contact address, Privacy and Plans in its footer', () => {
    renderApp({ path: '/' });
    const bar = within(screen.getByRole('navigation', { name: 'Site' }));
    expect(bar.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['How it works', '/#how'],
      ['Plans', '/#plans'],
      ['Privacy', '/privacy'],
    ]);
    expect(screen.getByRole('link', { name: 'Open the app' }).getAttribute('href')).toBe('/app');
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.queryByRole('link', { name: CONTACT_EMAIL })).toBeNull();
    expect(footer.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
    expect(footer.getByRole('link', { name: 'Plans' }).getAttribute('href')).toBe('/#plans');
    expect(document.querySelector('img')).toBeNull();
  });

  it('opens the app from Open the app', async () => {
    renderApp({ path: '/' });
    await userEvent.click(screen.getByRole('link', { name: 'Open the app' }));
    expect(window.location.pathname).toBe('/app');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('New call');
  });
});
