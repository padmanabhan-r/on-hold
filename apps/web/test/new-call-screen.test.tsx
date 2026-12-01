// New call, the app's first page (Req 7, 2.6, 10.4): two ways in, as tabs.
// "Try a sample call" (the Cobweb Lane demo, no sign-in) leads on a first
// visit; "Call a company" holds calls to real companies.
import { DEMO_COMPANY_ID, DIAL_RULE_TEXT, START_CAPS, startRefusalText, type ListedCompany } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY, rememberCompanies } from '../src/companies.ts';
import { CONNECTING_TITLE } from '../src/routes/LiveCallScreen.tsx';
import { formatTime } from '../src/format.ts';
import {
  BUSY_TEXT,
  COVERAGE_TEXT,
  INSECURE_TEXT,
  OWN_BAD_NUMBER_TEXT,
  OWN_EMPTY_TEXT,
  OWN_REASON_TEXT,
  PREVIEW_TEXT,
  REASON_ERROR,
  refusalText,
  NUMBER_WAY_OUT_TEXT,
  SAMPLE_LIVE_TEXT,
  SAMPLE_RECORDED_TEXT,
  SIGN_IN_REQUIRED_TEXT,
} from '../src/routes/NewCallScreen.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  rememberCompanies([]);
});

const sampleButton = () => screen.getByRole('button', { name: 'Start the sample call' });
const reasonField = () => screen.getByRole('textbox', { name: 'What the call is about' });
const targetField = () => screen.getByRole('textbox', { name: 'Who should On Hold call?' });

describe('New call', () => {
  it('leads with the sample call on a first visit: its tab chosen, what it is, a filled reason, then its button', () => {
    renderApp();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Call a company', 'Try a sample call']);
    expect(screen.getByRole('tab', { name: 'Try a sample call' }).getAttribute('aria-selected')).toBe('true');
    expect(within(screen.getByRole('tabpanel')).getByRole('heading', { level: 2 }).textContent).toBe(`${DEMO_COMPANY.name} Fictional`);
    const about = document.getElementById(sampleButton().getAttribute('aria-describedby') ?? '');
    expect(about?.textContent).toBe(SAMPLE_RECORDED_TEXT);
    expect(SAMPLE_RECORDED_TEXT).toContain('simulated agent');
    expect(SAMPLE_RECORDED_TEXT).toContain('No sign-in');
    expect((reasonField() as HTMLInputElement).value).toBe(DEMO_COMPANY.defaultReason);
    // The reason comes before the button that sends it.
    expect(reasonField().compareDocumentPosition(sampleButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('says on the recorded preview that calls to real companies run in the full app, with the way back to the sample', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('tab', { name: 'Call a company' }));
    expect(window.location.hash).toBe('#company');
    expect(screen.getByText(PREVIEW_TEXT)).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Who should On Hold call?' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try a sample call' }));
    expect(screen.getByRole('tab', { name: 'Try a sample call' }).getAttribute('aria-selected')).toBe('true');
  });

  it('moves between the two tabs with the arrow keys, and opens on the one the address names', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/app#company' });
    const company = screen.getByRole('tab', { name: 'Call a company' });
    expect(company.getAttribute('aria-selected')).toBe('true');
    company.focus();
    await user.keyboard('{ArrowRight}');
    const sample = screen.getByRole('tab', { name: 'Try a sample call' });
    expect(sample.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(sample);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(sample.id);
  });

  it('disables the sample call and says why when the reason is empty or longer than 200 characters', async () => {
    const user = userEvent.setup();
    renderApp();
    const reason = reasonField();
    await user.clear(reason);
    await user.type(reason, '   ');
    expect(sampleButton()).toHaveProperty('disabled', true);
    expect(screen.getByText(REASON_ERROR)).toBeTruthy();
    await user.clear(reason);
    await user.click(reason);
    await user.paste('x'.repeat(201));
    expect(sampleButton()).toHaveProperty('disabled', true);
    await user.clear(reason);
    await user.paste(` ${'x'.repeat(200)} `);
    expect(sampleButton()).toHaveProperty('disabled', false);
    expect(screen.queryByText(REASON_ERROR)).toBeNull();
  });

  it('starts a call with the Company_Id and the trimmed reason, then shows the Live call screen', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    const reason = reasonField();
    await user.clear(reason);
    await user.type(reason, '  My bill is wrong  ');
    await user.click(sampleButton());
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
    const reason = reasonField();
    await user.clear(reason);
    await user.type(reason, 'Refund please');
    await user.click(sampleButton());
    expect(window.location.pathname).toBe('/app');
    expect((reason as HTMLInputElement).value).toBe('Refund please');
    expect(screen.getByRole('alert').textContent).toContain(`You've used today's demo calls. They reset at ${formatTime(resetsAt)}.`);
  });

  it('offers Back to your call, and no way to start another, while a call is live', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(sampleButton());
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    });
    await user.click(screen.getByRole('link', { name: 'On Hold' }));
    expect(window.location.pathname).toBe('/app');
    expect(screen.getByText(BUSY_TEXT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start the sample call' })).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to your call' }));
    expect(window.location.pathname).toBe('/app/call');
    expect(source.requests).toHaveLength(1);
  });

  it('says install and notifications are unavailable outside a secure context, and still starts the sample call', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source, secure: false });
    expect(screen.getByText(INSECURE_TEXT)).toBeTruthy();
    await user.click(sampleButton());
    expect(window.location.pathname).toBe('/app/call');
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

  function liveSource(): FakeEventSource {
    const source = new FakeEventSource();
    source.offerLive(LISTED);
    return source;
  }

  it('says the sample call is a real phone call to a made-up company', () => {
    renderApp({ source: liveSource() });
    expect(document.getElementById(sampleButton().getAttribute('aria-describedby') ?? '')?.textContent).toBe(SAMPLE_LIVE_TEXT);
  });

  it('lists only real companies under Call a company, by name, with the coverage beside the field', async () => {
    renderApp({ source: liveSource(), path: '/app#company' });
    const list = await screen.findByRole('list', { name: 'Companies' });
    expect(await within(list).findByRole('button', { name: 'Example Airline' })).toBeTruthy();
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Example Airline']);
    expect(document.getElementById(targetField().getAttribute('aria-describedby') ?? '')?.textContent).toBe(COVERAGE_TEXT);
    expect(document.querySelector('img')).toBeNull();
  });

  it('names the company on the call button once one is picked', async () => {
    const user = userEvent.setup();
    renderApp({ source: liveSource(), path: '/app#company' });
    expect(screen.getByRole('button', { name: 'Start the call' })).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Example Airline' }));
    expect(screen.getByRole('button', { name: 'Call Example Airline' })).toBeTruthy();
  });

  it('takes Cobweb Lane typed under Call a company to the sample call', async () => {
    const user = userEvent.setup();
    const source = liveSource();
    renderApp({ source, path: '/app#company' });
    await user.type(targetField(), 'Cobweb Lane');
    await user.click(screen.getByRole('button', { name: `Call ${DEMO_COMPANY.name}` }));
    expect(screen.getByRole('tab', { name: 'Try a sample call' }).getAttribute('aria-selected')).toBe('true');
    expect(source.requests).toEqual([]);
  });

  it('sends a typed number as {number, reason}, says it is starting, then shows the company the server named', async () => {
    const user = userEvent.setup();
    const source = liveSource();
    renderApp({ source, path: '/app#company' });
    await user.type(targetField(), tollFree());
    await user.type(reasonField(), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Start the call' }));
    expect(source.numberRequests).toEqual([{ number: tollFree(), reason: 'A refund' }]);
    expect(source.requests).toEqual([]);
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(CONNECTING_TITLE);
    act(() => {
      source.emit({ type: 'call_started', companyId: 'example-airline', goalLabel: 'refunds' });
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Example Airline');
  });

  it('refuses a number of the wrong shape at its field, and sends nothing', async () => {
    const user = userEvent.setup();
    const source = liveSource();
    renderApp({ source, path: '/app#company' });
    await user.type(targetField(), '9' + '11');
    await user.click(screen.getByRole('button', { name: 'Start the call' }));
    expect(screen.getByText(OWN_BAD_NUMBER_TEXT)).toBeTruthy();
    expect(document.activeElement).toBe(targetField());
    expect(source.requests).toEqual([]);
    expect(source.numberRequests).toEqual([]);
  });

  it('ties each error to its field, says it above the call button, and moves focus there', async () => {
    const user = userEvent.setup();
    renderApp({ source: liveSource(), path: '/app#company' });
    const field = targetField();
    await user.click(screen.getByRole('button', { name: 'Start the call' }));
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const described = (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain(OWN_EMPTY_TEXT);
    await user.click(await screen.findByRole('button', { name: 'Example Airline' }));
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    const reason = reasonField();
    expect(document.activeElement).toBe(reason);
    expect(reason.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(reason.getAttribute('aria-describedby') ?? '')?.textContent).toBe(OWN_REASON_TEXT);
    const note = screen.getByText(OWN_REASON_TEXT);
    expect(note.compareDocumentPosition(screen.getByRole('button', { name: 'Call Example Airline' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('names the dial rule a typed number broke, and stays on New call', async () => {
    const user = userEvent.setup();
    const source = liveSource();
    source.result = { ok: false, problem: { kind: 'dial_rule', rule: 'not_on_list' } };
    renderApp({ source, path: '/app#company' });
    await user.type(targetField(), tollFree());
    await user.type(reasonField(), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Start the call' }));
    const field = targetField();
    expect((await screen.findByRole('alert')).textContent).toBe(`${DIAL_RULE_TEXT.not_on_list} ${NUMBER_WAY_OUT_TEXT}`);
    // At the number field: marked, described and focused.
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(window.location.pathname).toBe('/app');
  });

  it('says a real company needs sign-in, and names a real-call cap with its reset time', async () => {
    const user = userEvent.setup();
    const source = liveSource();
    source.result = { ok: false, problem: { kind: 'sign_in_required' } };
    renderApp({ source, path: '/app#company' });
    await user.click(await screen.findByRole('button', { name: 'Example Airline' }));
    await user.type(reasonField(), 'A refund');
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(source.requests).toEqual([{ companyId: 'example-airline', reason: 'A refund' }]);
    expect(screen.getByRole('alert').textContent).toBe(SIGN_IN_REQUIRED_TEXT);
    const resetsAt = Date.UTC(2026, 11, 2);
    source.result = { ok: false, problem: { kind: 'cap', cap: 'daily_cost_limit', resetsAt } };
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(screen.getByRole('alert').textContent).toBe(startRefusalText('daily_cost_limit', formatTime(resetsAt)));
  });
});
