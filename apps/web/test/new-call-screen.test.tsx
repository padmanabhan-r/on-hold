// New call, the app's first page (Req 7, 2.6, 10.4).
import { DEMO_COMPANY_ID, DIAL_RULE_TEXT, START_CAPS, startRefusalText, type ListedCompany } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY, rememberCompanies } from '../src/companies.ts';
import { CONNECTING_TITLE } from '../src/routes/LiveCallScreen.tsx';
import { formatTime } from '../src/format.ts';
import {
  COVERAGE_TEXT,
  DEMO_FACTS,
  INSECURE_TEXT,
  OWN_BAD_NUMBER_TEXT,
  OWN_EMPTY_TEXT,
  OWN_NUMBER_TEXT,
  OWN_REASON_TEXT,
  REASON_ERROR,
  refusalText,
  NUMBER_WAY_OUT_TEXT,
  SIGN_IN_REQUIRED_TEXT,
} from '../src/routes/NewCallScreen.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  rememberCompanies([]);
});

function controls(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('main button, main a[href], main textarea, main input')];
}

describe('New call', () => {
  it('shows Call Cobweb Lane first, with the recorded, fictional, simulated, about-a-minute and no-sign-up facts, and a filled reason', () => {
    renderApp();
    const tryIt = screen.getByRole('button', { name: 'Call Cobweb Lane' });
    expect(controls()[0]).toBe(tryIt);
    expect(tryIt.getAttribute('aria-describedby')).toBeTruthy();
    const facts = document.getElementById(tryIt.getAttribute('aria-describedby') ?? '');
    expect(facts?.textContent).toBe(DEMO_FACTS);
    expect(DEMO_FACTS).toBe('Recorded demo · Fictional company · Simulated agent · About a minute · No sign-up');
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    expect((reason as HTMLTextAreaElement).value).toBe(DEMO_COMPANY.defaultReason);
    expect(DEMO_COMPANY.defaultReason.length).toBeGreaterThanOrEqual(1);
    expect(DEMO_COMPANY.defaultReason.length).toBeLessThanOrEqual(200);
  });

  it('lists every company as plain text with no image', () => {
    renderApp();
    const list = screen.getByRole('list', { name: 'On the list' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([`${DEMO_COMPANY.name} Fictional`]);
    expect(document.querySelector('img')).toBeNull();
  });

  it('disables Call Cobweb Lane and says why when the reason is empty or longer than 200 characters', async () => {
    const user = userEvent.setup();
    renderApp();
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    await user.clear(reason);
    await user.type(reason, '   ');
    expect(screen.getByRole('button', { name: 'Call Cobweb Lane' })).toHaveProperty('disabled', true);
    expect(screen.getByText(REASON_ERROR)).toBeTruthy();
    await user.clear(reason);
    await user.click(reason);
    await user.paste('x'.repeat(201));
    expect(screen.getByRole('button', { name: 'Call Cobweb Lane' })).toHaveProperty('disabled', true);
    await user.clear(reason);
    await user.paste(` ${'x'.repeat(200)} `);
    expect(screen.getByRole('button', { name: 'Call Cobweb Lane' })).toHaveProperty('disabled', false);
    expect(screen.queryByText(REASON_ERROR)).toBeNull();
  });

  it('starts a call with the Company_Id and the trimmed reason, then shows the Live call screen', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    await user.clear(reason);
    await user.type(reason, '  My bill is wrong  ');
    await user.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
    expect(source.requests).toEqual([{ companyId: DEMO_COMPANY_ID, reason: 'My bill is wrong' }]);
    expect(Object.keys(source.requests[0] ?? {})).toEqual(['companyId', 'reason']);
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${DEMO_COMPANY.name} Fictional`);
  });

  it('stays on New call, keeps the reason and names the cap and reset time when a cap is reached', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    const resetsAt = Date.UTC(2026, 10, 30, 21, 0, 0);
    source.result = { ok: false, refusal: { cap: 'calls_per_user_per_day', resetsAt } };
    renderApp({ source });
    const reason = screen.getByRole('textbox', { name: 'Why you’re calling' });
    await user.clear(reason);
    await user.type(reason, 'Refund please');
    await user.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
    expect(window.location.pathname).toBe('/app');
    expect((reason as HTMLTextAreaElement).value).toBe('Refund please');
    expect(screen.getByRole('alert').textContent).toContain(`You've used today's demo calls. They reset at ${formatTime(resetsAt)}.`);
  });

  it('offers Back to your call, and no way to start another, while a call is live', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    });
    await user.click(screen.getByRole('link', { name: 'On Hold' }));
    expect(window.location.pathname).toBe('/app');
    expect(screen.queryByRole('button', { name: 'Call Cobweb Lane' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to your call' }));
    expect(window.location.pathname).toBe('/app/call');
    expect(source.requests).toHaveLength(1);
  });

  it('says install and notifications are unavailable outside a secure context, and still starts the demo', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source, secure: false });
    expect(screen.getByText(INSECURE_TEXT)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
    expect(window.location.pathname).toBe('/app/call');
  });

  it('says beside the number field that it calls customer-service lines in the US and Canada', () => {
    renderApp();
    const field = screen.getByRole('textbox', { name: 'Company or customer-service number' });
    expect(document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent).toBe(COVERAGE_TEXT);
    expect(COVERAGE_TEXT).toBe('Customer-service lines in the US and Canada');
  });

  it('starts the demo from Your own call when the company is picked from the list', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(screen.getByRole('button', { name: `${DEMO_COMPANY.name} Fictional` }));
    await user.type(screen.getByRole('textbox', { name: 'What it’s about, in one line' }), 'Refund for October');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(source.requests).toEqual([{ companyId: DEMO_COMPANY_ID, reason: 'Refund for October' }]);
    expect(window.location.pathname).toBe('/app/call');
  });

  it('never sends a typed number: a +1 number waits for sign-up, any other shape is refused', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    const field = screen.getByRole('textbox', { name: 'Company or customer-service number' });
    // Digits built at run time, so no phone number sits in the source.
    const digits = ['2', '0', '2'].join('') + '5550' + '1' + '23';
    await user.type(field, digits);
    await user.type(screen.getByRole('textbox', { name: 'What it’s about, in one line' }), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(screen.getByText(OWN_NUMBER_TEXT)).toBeTruthy();
    await user.clear(field);
    await user.type(field, '9' + '11');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(screen.getByText(OWN_BAD_NUMBER_TEXT)).toBeTruthy();
    expect(source.requests).toEqual([]);
    expect(window.location.pathname).toBe('/app');
  });

  it('ties each own-call error to its field, says it above Start my call, and moves focus there', async () => {
    const user = userEvent.setup();
    renderApp();
    const field = screen.getByRole('textbox', { name: 'Company or customer-service number' });
    const reason = screen.getByRole('textbox', { name: 'What it’s about, in one line' });
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const described = (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain(OWN_EMPTY_TEXT);
    await user.type(field, 'Cobweb Lane');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(document.activeElement).toBe(reason);
    expect(reason.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(reason.getAttribute('aria-describedby') ?? '')?.textContent).toBe(OWN_REASON_TEXT);
    const note = screen.getByText(OWN_REASON_TEXT);
    const submit = screen.getByRole('button', { name: 'Start my call' });
    expect(note.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('refusalText (call-engine Req 10.3 to 10.5)', () => {
  it('names every Cap and the Off_Switch, with the reset time where there is one', () => {
    const at = Date.UTC(2026, 11, 3);
    const texts = START_CAPS.map((cap) => refusalText({ cap, resetsAt: cap === 'calls_per_user_per_day' ? at : null }));
    expect(new Set(texts).size).toBe(START_CAPS.length);
    expect(texts[1]).toContain(formatTime(at));
    expect(refusalText({ cap: 'off_switch', resetsAt: null })).toBe('On Hold has paused new calls for now. Try again later.');
    expect(refusalText({ cap: 'one_call_per_user', resetsAt: null })).toContain('already have a call');
  });
});

const LISTED: ListedCompany[] = [
  { id: DEMO_COMPANY_ID, name: DEMO_COMPANY.name, fictional: true, signInRequired: false },
  { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
];

describe('New call on a live build', () => {
  // Digits built at run time, so no phone number sits in the source.
  const tollFree = () => ['8', '0', '0'].join('') + '5550' + '1' + '23';

  it('offers the server’s companies by name, with the honest tag only on the fictional one', async () => {
    const source = new FakeEventSource();
    source.offerLive(LISTED);
    renderApp({ source });
    const list = screen.getByRole('list', { name: 'On the list' });
    expect(await within(list).findByRole('button', { name: 'Example Airline' })).toBeTruthy();
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([`${DEMO_COMPANY.name} Fictional`, 'Example Airline']);
    expect(document.querySelector('img')).toBeNull();
  });

  it('sends a typed number as {number, reason}, says it is starting, then shows the company the server named', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    source.offerLive(LISTED);
    renderApp({ source });
    await user.type(screen.getByRole('textbox', { name: 'Company or customer-service number' }), tollFree());
    await user.type(screen.getByRole('textbox', { name: 'What it’s about, in one line' }), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(source.numberRequests).toEqual([{ number: tollFree(), reason: 'A refund' }]);
    expect(source.requests).toEqual([]);
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(CONNECTING_TITLE);
    act(() => {
      source.emit({ type: 'call_started', companyId: 'example-airline', goalLabel: 'refunds' });
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Example Airline');
  });

  it('names the dial rule a typed number broke, and stays on New call', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    source.offerLive(LISTED);
    source.result = { ok: false, problem: { kind: 'dial_rule', rule: 'not_on_list' } };
    renderApp({ source });
    await user.type(screen.getByRole('textbox', { name: 'Company or customer-service number' }), tollFree());
    await user.type(screen.getByRole('textbox', { name: 'What it’s about, in one line' }), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    const field = screen.getByRole('textbox', { name: 'Company or customer-service number' });
    expect((await screen.findByRole('alert')).textContent).toBe(`${DIAL_RULE_TEXT.not_on_list} ${NUMBER_WAY_OUT_TEXT}`);
    // At the number field: marked, described and focused.
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(window.location.pathname).toBe('/app');
  });

  it('says a real helpline needs sign-in, and names a real-call cap with its reset time', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    source.offerLive(LISTED);
    source.result = { ok: false, problem: { kind: 'sign_in_required' } };
    renderApp({ source });
    await user.click(await screen.findByRole('button', { name: 'Example Airline' }));
    await user.type(screen.getByRole('textbox', { name: 'What it’s about, in one line' }), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(source.requests).toEqual([{ companyId: 'example-airline', reason: 'A refund' }]);
    expect(screen.getByRole('alert').textContent).toBe(SIGN_IN_REQUIRED_TEXT);
    const resetsAt = Date.UTC(2026, 11, 2);
    source.result = { ok: false, problem: { kind: 'cap', cap: 'daily_cost_limit', resetsAt } };
    await user.click(screen.getByRole('button', { name: 'Start my call' }));
    expect(screen.getByRole('alert').textContent).toBe(startRefusalText('daily_cost_limit', formatTime(resetsAt)));
  });
});

