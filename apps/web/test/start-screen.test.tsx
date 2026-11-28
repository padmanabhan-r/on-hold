// The Start screen (Req 7, 2.6, 10.4).
import { DEMO_COMPANY_ID } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY } from '../src/companies.ts';
import { formatTime } from '../src/format.ts';
import { INSECURE_TEXT, REASON_ERROR } from '../src/routes/StartScreen.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function controls(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('main button, main a[href], main textarea, main input')];
}

describe('Start screen', () => {
  it('shows Try it first, with the fictional, simulated and about-a-minute facts, and a filled reason', () => {
    renderApp();
    const tryIt = screen.getByRole('button', { name: 'Try it' });
    expect(controls()[0]).toBe(tryIt);
    expect(tryIt.getAttribute('aria-describedby')).toBeTruthy();
    const facts = document.getElementById(tryIt.getAttribute('aria-describedby') ?? '');
    expect(facts?.textContent).toBe('Fictional company · Simulated agent · About a minute');
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    expect((reason as HTMLTextAreaElement).value).toBe(DEMO_COMPANY.defaultReason);
    expect(DEMO_COMPANY.defaultReason.length).toBeGreaterThanOrEqual(1);
    expect(DEMO_COMPANY.defaultReason.length).toBeLessThanOrEqual(200);
  });

  it('lists every company as plain text with no image', () => {
    renderApp();
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([`${DEMO_COMPANY.name} Fictional`]);
    expect(document.querySelector('img')).toBeNull();
  });

  it('disables Try it and says why when the reason is empty or longer than 200 characters', async () => {
    const user = userEvent.setup();
    renderApp();
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    await user.clear(reason);
    await user.type(reason, '   ');
    expect(screen.getByRole('button', { name: 'Try it' })).toHaveProperty('disabled', true);
    expect(screen.getByText(REASON_ERROR)).toBeTruthy();
    await user.clear(reason);
    await user.click(reason);
    await user.paste('x'.repeat(201));
    expect(screen.getByRole('button', { name: 'Try it' })).toHaveProperty('disabled', true);
    await user.clear(reason);
    await user.paste(` ${'x'.repeat(200)} `);
    expect(screen.getByRole('button', { name: 'Try it' })).toHaveProperty('disabled', false);
    expect(screen.queryByText(REASON_ERROR)).toBeNull();
  });

  it('starts a call with the Company_Id and the trimmed reason, then shows the Live call screen', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    await user.clear(reason);
    await user.type(reason, '  My bill is wrong  ');
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    expect(source.requests).toEqual([{ companyId: DEMO_COMPANY_ID, reason: 'My bill is wrong' }]);
    expect(Object.keys(source.requests[0] ?? {})).toEqual(['companyId', 'reason']);
    expect(window.location.pathname).toBe('/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${DEMO_COMPANY.name} Fictional`);
  });

  it('stays on Start, keeps the reason and names the cap and reset time when a cap is reached', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    const resetsAt = Date.UTC(2026, 10, 30, 21, 0, 0);
    source.result = { ok: false, refusal: { cap: 'calls_per_user_per_day', resetsAt } };
    renderApp({ source });
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    await user.clear(reason);
    await user.type(reason, 'Refund please');
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    expect(window.location.pathname).toBe('/');
    expect((reason as HTMLTextAreaElement).value).toBe('Refund please');
    expect(screen.getByRole('alert').textContent).toContain(`You've used today's demo calls. They reset at ${formatTime(resetsAt)}.`);
  });

  it('offers Back to your call, and no way to start another, while a call is live', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    });
    await user.click(screen.getByRole('link', { name: 'On Hold' }));
    expect(window.location.pathname).toBe('/');
    expect(screen.queryByRole('button', { name: 'Try it' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to your call' }));
    expect(window.location.pathname).toBe('/call');
    expect(source.requests).toHaveLength(1);
  });

  it('says install and notifications are unavailable outside a secure context, and still starts the demo', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source, secure: false });
    expect(screen.getByText(INSECURE_TEXT)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    expect(window.location.pathname).toBe('/call');
  });
});
