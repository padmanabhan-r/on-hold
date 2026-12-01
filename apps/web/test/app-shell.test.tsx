// The app shell: tabs along the bottom on a phone, a sidebar on a laptop, the
// live call taking the whole phone screen, and a person answering turning the
// live call's item green wherever you are in the app.
import { DEMO_COMPANY_ID } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ANSWERED_TEXT, CONTACT_EMAIL } from '../src/components/AppShell.tsx';
import { navigate } from '../src/router.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(window, 'matchMedia');
});

function laptop() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query === '(min-width: 960px)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

const appNav = () => within(screen.getByRole('navigation', { name: 'App' }));

async function onHold(source: FakeEventSource) {
  await userEvent.click(screen.getByRole('button', { name: 'Start the sample call' }));
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'on_hold' });
  });
}

describe('On a phone', () => {
  it('has four tabs, marks the current one and moves between pages', async () => {
    renderApp({ path: '/app' });
    const links = appNav().getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Call', '/app'],
      ['Saved', '/app/saved'],
      ['Past calls', '/app/calls'],
      ['Plans', '/app/plans'],
    ]);
    expect(appNav().getByRole('link', { name: 'Call' }).getAttribute('aria-current')).toBe('page');
    await userEvent.click(appNav().getByRole('link', { name: 'Past calls' }));
    expect(window.location.pathname).toBe('/app/calls');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Past calls');
    expect(appNav().getByRole('link', { name: 'Past calls' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
    expect(screen.getByRole('link', { name: CONTACT_EMAIL }).getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`);
  });

  it('gives the live call the whole screen, with no tabs under Join, and a way back', async () => {
    const source = new FakeEventSource();
    renderApp({ source, path: '/app' });
    await onHold(source);
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: 'On Hold' }));
    expect(window.location.pathname).toBe('/app');
    // Back in the app, the Call tab leads to the call under way.
    expect(appNav().getAllByRole('link')[0]?.getAttribute('href')).toBe('/app/call');
  });

  it('turns the Call tab green with "A person answered" on any page of the app', async () => {
    const source = new FakeEventSource();
    renderApp({ source, path: '/app' });
    await onHold(source);
    act(() => navigate('/app/saved'));
    const call = appNav().getAllByRole('link')[0];
    expect(call?.getAttribute('data-answered')).toBe('no');
    expect(call?.textContent).toMatch(/^Live \d+:\d\d$/);
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    expect(call?.getAttribute('data-answered')).toBe('yes');
    expect(call?.textContent).toBe(ANSWERED_TEXT);
    expect(screen.getByTestId('alert-frame')).toBeTruthy();
    await userEvent.click(call as HTMLElement);
    expect(window.location.pathname).toBe('/app/call');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Join' }));
  });
});

describe('On a laptop', () => {
  it('has a sidebar with the wordmark to the landing page, the pages, Privacy and the contact address', () => {
    laptop();
    renderApp({ path: '/app/plans' });
    const sidebar = screen.getByRole('complementary');
    expect(within(sidebar).getByRole('link', { name: 'On Hold' }).getAttribute('href')).toBe('/');
    expect(appNav().getAllByRole('link').map((link) => link.textContent)).toEqual(['New call', 'Saved menus', 'Past calls', 'Plans']);
    expect(appNav().getByRole('link', { name: 'Plans' }).getAttribute('aria-current')).toBe('page');
    expect(within(sidebar).getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
    expect(within(sidebar).getByRole('link', { name: CONTACT_EMAIL }).getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`);
  });

  it('shows Live call with its light and hold time only while a call runs, green once a person answers', async () => {
    laptop();
    const source = new FakeEventSource();
    renderApp({ source, path: '/app' });
    expect(appNav().queryByRole('link', { name: /Live call/ })).toBeNull();
    await onHold(source);
    // The sidebar stays beside the live call on a laptop.
    const live = appNav().getByRole('link', { name: /^Live call/ });
    expect(live.getAttribute('href')).toBe('/app/call');
    expect(live.getAttribute('aria-current')).toBe('page');
    expect(live.querySelector('.side-nav__time')?.textContent).toMatch(/^\d+:\d\d$/);
    act(() => navigate('/app/calls'));
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    const answered = appNav().getByRole('link', { name: ANSWERED_TEXT });
    expect(answered.getAttribute('data-answered')).toBe('yes');
    act(() => void source.emit({ type: 'call_ended', status: 'missed' }));
    expect(appNav().queryByRole('link', { name: ANSWERED_TEXT })).toBeNull();
    expect(appNav().queryByRole('link', { name: /Live call/ })).toBeNull();
  });
});
