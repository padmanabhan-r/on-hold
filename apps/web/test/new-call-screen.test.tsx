// New call, the app's first page (Req 7, 2.6, 10.4): the real-call flow
// only. The sample call (the Cobweb Lane demo, no sign-in) is the sticker on
// the app's frame, one tap from every page; the recorded preview sends calls
// to real companies to the live app.
import { DEMO_COMPANY_ID, DIAL_RULE_TEXT, START_CAPS, startRefusalText, type ListedCompany } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY, rememberCompanies } from '../src/companies.ts';
import { SAMPLE_BUTTON, SAMPLE_CARD_TITLE, sampleFacts, STICKER_LEAD } from '../src/components/SampleSticker.tsx';
import { CONNECTING_TITLE } from '../src/routes/LiveCallScreen.tsx';
import { formatTime } from '../src/format.ts';
import { AGREE_LABEL, BUSY_TEXT,
  COVERAGE_TEXT,
  INSECURE_TEXT,
  LIVE_APP_BUTTON,
  LIVE_APP_URL,
  OWN_BAD_NUMBER_TEXT,
  OWN_EMPTY_TEXT,
  OWN_REASON_TEXT,
  PREVIEW_TEXT,
  refusalText,
  NUMBER_WAY_OUT_TEXT,
  SIGN_IN_REQUIRED_TEXT, CHOOSE_TEXT, NUMBER_CHOICE, NUMBER_LABEL } from '../src/routes/NewCallScreen.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

// The agreement before every real call (owner, 2 Dec 2026).
async function agree(user: { click: (element: Element) => Promise<void> }): Promise<void> {
  const box = screen.getByRole('checkbox', { name: AGREE_LABEL });
  if (!(box as HTMLInputElement).checked) await user.click(box);
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
  rememberCompanies([]);
});

const sticker = () => screen.getByRole('button', { name: SAMPLE_BUTTON });
const reasonField = () => screen.getByRole('textbox', { name: 'What the call is about' });
const chooser = () => screen.getByRole('combobox', { name: 'Who should On Hold call?' });
const targetField = () => screen.getByRole('textbox', { name: NUMBER_LABEL });
const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => user.selectOptions(await screen.findByRole('combobox', { name: 'Who should On Hold call?' }), name);

describe('New call', () => {
  it('has no tabs: on the recorded build New call offers the sample card, and every other page the sticker', () => {
    renderApp();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    // New call here has nothing else to start: the sample card, and no second offer.
    expect(screen.getByRole('heading', { name: SAMPLE_CARD_TITLE })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: SAMPLE_BUTTON })).toHaveLength(1);
    expect(document.querySelector('.sticker')).toBeNull();
    expect(document.querySelector('img')).toBeNull();
  });

  it('puts the sticker on a page with something else to do, saying what it is, with no word for judges', () => {
    renderApp({ path: '/app/plans' });
    const button = sticker();
    expect(button.textContent).toContain(STICKER_LEAD);
    expect(button.textContent).toContain(SAMPLE_BUTTON);
    expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toBe(sampleFacts(false));
    expect(sampleFacts(false)).toBe('No sign-in · about a minute');
    expect(sampleFacts(true)).toBe('No sign-in · about 2 minutes');
    expect(document.body.textContent?.toLowerCase()).not.toContain('judge');
  });

  it('starts the sample in one tap from the sticker, with the sample’s own reason', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(sticker());
    expect(source.requests).toEqual([{ companyId: DEMO_COMPANY_ID, reason: DEMO_COMPANY.defaultReason }]);
    expect(window.location.pathname).toBe('/app/call');
    expect(screen.getByRole('heading', { level: 1, name: DEMO_COMPANY.name })).toBeTruthy();
  });

  it('on the recorded preview, sends calls to real companies to the live app: no dead end', () => {
    renderApp();
    expect(screen.getByText(PREVIEW_TEXT)).toBeTruthy();
    expect(screen.getByRole('link', { name: LIVE_APP_BUTTON }).getAttribute('href')).toBe(LIVE_APP_URL);
    expect(screen.queryByRole('combobox', { name: 'Who should On Hold call?' })).toBeNull();
  });

  it('keeps the sample’s refusal beside the sticker and stays on New call when a cap is reached', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    const resetsAt = Date.UTC(2026, 10, 30, 21, 0, 0);
    source.result = { ok: false, refusal: { cap: 'calls_per_user_per_day', resetsAt } };
    renderApp({ source });
    await user.click(sticker());
    expect(window.location.pathname).toBe('/app');
    expect(screen.getByRole('alert').textContent).toContain(`You've used today's demo calls. They reset at ${formatTime(resetsAt)}.`);
  });

  it('offers Back to your call, and no way to start another, while a call is live', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(sticker());
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    });
    await user.click(screen.getByRole('link', { name: 'On Hold' }));
    expect(window.location.pathname).toBe('/app');
    expect(screen.getByText(BUSY_TEXT)).toBeTruthy();
    // The sticker steps aside while a call runs.
    expect(screen.queryByRole('button', { name: SAMPLE_BUTTON })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to your call' }));
    expect(window.location.pathname).toBe('/app/call');
    expect(source.requests).toHaveLength(1);
  });

  it('says install and notifications are unavailable outside a secure context, and still starts the sample call', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source, secure: false });
    expect(screen.getByText(INSECURE_TEXT)).toBeTruthy();
    await user.click(sticker());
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

  it('lists only real companies in a dropdown, A to Z, with typing a number as the last choice', async () => {
    renderApp({ source: liveSource(), path: '/app' });
    const select = await screen.findByRole('combobox', { name: 'Who should On Hold call?' });
    await within(select).findByRole('option', { name: 'Example Airline' });
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual([CHOOSE_TEXT, 'Example Airline', NUMBER_CHOICE]);
    expect(document.getElementById(select.getAttribute('aria-describedby') ?? '')?.textContent).toBe(COVERAGE_TEXT);
    expect(screen.queryByRole('textbox', { name: NUMBER_LABEL })).toBeNull();
    expect(document.querySelector('img')).toBeNull();
  });

  it('names the company on the call button once one is picked', async () => {
    const user = userEvent.setup();
    renderApp({ source: liveSource(), path: '/app' });
    expect(screen.getByRole('button', { name: 'Start the call' })).toBeTruthy();
    await choose(user, 'Example Airline');
    expect(screen.getByRole('button', { name: 'Call Example Airline' })).toBeTruthy();
  });

  it('opens the number field, focused, when typing a number is chosen', async () => {
    const user = userEvent.setup();
    renderApp({ source: liveSource(), path: '/app' });
    await choose(user, NUMBER_CHOICE);
    expect(document.activeElement).toBe(targetField());
  });

  it('sends a typed number as {number, reason}, says it is starting, then shows the company the server named', async () => {
    const user = userEvent.setup();
    const source = liveSource();
    renderApp({ source, path: '/app' });
    await choose(user, NUMBER_CHOICE);
    await user.type(targetField(), tollFree());
    await user.type(reasonField(), 'A refund');
    await agree(user);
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
    renderApp({ source, path: '/app' });
    await choose(user, NUMBER_CHOICE);
    await user.type(targetField(), '9' + '11');
    await agree(user);
    await user.click(screen.getByRole('button', { name: 'Start the call' }));
    expect(screen.getByText(OWN_BAD_NUMBER_TEXT)).toBeTruthy();
    expect(document.activeElement).toBe(targetField());
    expect(source.requests).toEqual([]);
    expect(source.numberRequests).toEqual([]);
  });

  it('ties each error to its field, says it above the call button, and moves focus there', async () => {
    const user = userEvent.setup();
    renderApp({ source: liveSource(), path: '/app' });
    const field = await screen.findByRole('combobox', { name: 'Who should On Hold call?' });
    await agree(user);
    await user.click(screen.getByRole('button', { name: 'Start the call' }));
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const described = (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain(OWN_EMPTY_TEXT);
    await choose(user, 'Example Airline');
    await agree(user);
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
    renderApp({ source, path: '/app' });
    await choose(user, NUMBER_CHOICE);
    await user.type(targetField(), tollFree());
    await user.type(reasonField(), 'A refund');
    await agree(user);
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
    renderApp({ source, path: '/app' });
    await choose(user, 'Example Airline');
    await user.type(reasonField(), 'A refund');
    await agree(user);
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(source.requests).toEqual([{ companyId: 'example-airline', reason: 'A refund' }]);
    expect(screen.getByRole('alert').textContent).toBe(SIGN_IN_REQUIRED_TEXT);
    const resetsAt = Date.UTC(2026, 11, 2);
    source.result = { ok: false, problem: { kind: 'cap', cap: 'daily_cost_limit', resetsAt } };
    await agree(user);
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(screen.getByRole('alert').textContent).toBe(startRefusalText('daily_cost_limit', formatTime(resetsAt)));
  });
});
