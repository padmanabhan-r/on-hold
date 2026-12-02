// Sign-in for real calls (call-engine task 15): number, code, signed in, the
// join choice and sign out; the live call when a real call rings your phone;
// and the client for the server's sign-in endpoints. The server is a fake.
import { DEMO_COMPANY_ID, type ListedCompany } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { httpAccountApi, type AccountApi, type AccountView, type CodeProblem, type JoinBy } from '../src/calls/account.ts';
import { DEMO_COMPANY, rememberCompanies } from '../src/companies.ts';
import { JOIN_PHONE_SOON_TEXT, JOIN_PHONE_TEXT } from '../src/components/JoinPanel.tsx';
import { codeProblemText, endingIn, REVIEWER_TEXT, RESEND_BUTTON, SEND_CODE_BUTTON, shortNumber, SIGN_IN_BUTTON, SIGN_IN_TITLE, WRONG_CODE_TEXT } from '../src/components/SignIn.tsx';
import { MIC_BUTTON, PHONE_RINGS_TEXT } from '../src/routes/LiveCallScreen.tsx';
import { AGREE_LABEL, COMPANY_INTRO_TEXT } from '../src/routes/NewCallScreen.tsx';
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

// Digits built at run time, so no phone number sits in the source.
const MOBILE = ['4', '1', '5'].join('') + '555' + '01' + '42';
const MASKED = '+**********42';

class FakeAccounts implements AccountApi {
  view: AccountView | null = null;
  offered = true;
  codeProblem: CodeProblem | null = null;
  readonly codes: string[] = [];
  readonly joinChoices: JoinBy[] = [];
  me(): Promise<AccountView | null> {
    return this.offered ? Promise.resolve(this.view) : Promise.reject(new Error('no sign-in'));
  }
  sendCode(phone: string) {
    this.codes.push(phone);
    return Promise.resolve(this.codeProblem === null ? { ok: true as const } : { ok: false as const, problem: this.codeProblem });
  }
  verify(_phone: string, code: string): Promise<AccountView | null> {
    if (code !== '123456') return Promise.resolve(null);
    this.view = { phone: MASKED, joinBy: 'phone', reviewer: false };
    return Promise.resolve(this.view);
  }
  signOut(): Promise<void> {
    this.view = null;
    return Promise.resolve();
  }
  setJoinBy(joinBy: JoinBy): Promise<AccountView | null> {
    this.joinChoices.push(joinBy);
    if (this.view === null) return Promise.resolve(null);
    this.view = { ...this.view, joinBy };
    return Promise.resolve(this.view);
  }
}

const section = () => screen.findByRole('region', { name: SIGN_IN_TITLE });

// Sign-in lives under "Call a company", on a build that places real calls.
const REAL: ListedCompany[] = [
  { id: DEMO_COMPANY_ID, name: DEMO_COMPANY.name, fictional: true, signInRequired: false },
  { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
];
function liveSource(): FakeEventSource {
  const source = new FakeEventSource();
  source.offerLive(REAL);
  return source;
}
function renderLive(accounts: FakeAccounts, source: FakeEventSource = liveSource()) {
  return renderApp({ source, account: accounts, path: '/app' });
}

describe('Sign-in for real calls', () => {
  it('shows no sign-in on the recorded demo, or where the server offers none', async () => {
    renderApp({ path: '/app' });
    expect(screen.queryByRole('region', { name: SIGN_IN_TITLE })).toBeNull();
    const accounts = new FakeAccounts();
    accounts.offered = false;
    renderLive(accounts);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('region', { name: SIGN_IN_TITLE })).toBeNull();
  });

  it('texts a code to the number, signs in with it, and refuses a wrong one', async () => {
    const user = userEvent.setup();
    const accounts = new FakeAccounts();
    renderLive(accounts);
    const region = within(await section());
    await user.type(region.getByRole('textbox', { name: 'Your mobile number' }), MOBILE);
    await user.click(region.getByRole('button', { name: SEND_CODE_BUTTON }));
    expect(accounts.codes).toEqual([MOBILE]);
    const code = await region.findByRole('textbox', { name: 'The code from the text' });
    expect(document.activeElement).toBe(code);
    expect(region.getByRole('status').textContent).toContain('the number ending in 42');
    await user.click(region.getByRole('button', { name: RESEND_BUTTON }));
    expect(accounts.codes).toEqual([MOBILE, MOBILE]);
    expect(region.getByRole('status').textContent).toContain('A new code is on its way');
    await user.type(code, '999999');
    await user.click(region.getByRole('button', { name: SIGN_IN_BUTTON }));
    expect(region.getByText(WRONG_CODE_TEXT)).toBeTruthy();
    await user.clear(code);
    await user.type(code, '123456');
    await user.click(region.getByRole('button', { name: SIGN_IN_BUTTON }));
    const who = await screen.findByText(/Signed in as/);
    expect(who.textContent).toContain('the number ending in 42');
    // The Sign in button is gone; focus lands on what replaced it.
    expect(document.activeElement).toBe(who);
    // Then the call form, with how a person picking up reaches you.
    expect(screen.getByRole('combobox', { name: 'Who should On Hold call?' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Ring my phone/ })).toHaveProperty('checked', true);
  });

  it('shows a number by its last two digits only', () => {
    expect(endingIn(MASKED)).toBe('the number ending in 42');
    expect(endingIn(MOBILE)).toBe('the number ending in 42');
    expect(endingIn('')).toBe('your number');
    expect(shortNumber(MASKED)).toBe('••••42');
  });

  it('signed out, says what calling a company takes and shows only the sign-in, not the call form', async () => {
    renderLive(new FakeAccounts());
    await section();
    expect(screen.getByText(COMPANY_INTRO_TEXT)).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Who should On Hold call?' })).toBeNull();
    // The sample call stays one tap away, on the sticker.
    expect(screen.getByRole('button', { name: 'Try a sample call' })).toBeTruthy();
  });

  it('names why a code could not be sent', async () => {
    const user = userEvent.setup();
    const accounts = new FakeAccounts();
    accounts.codeProblem = 'unsupported_country';
    renderLive(accounts);
    const region = within(await section());
    await user.type(region.getByRole('textbox', { name: 'Your mobile number' }), MOBILE);
    await user.click(region.getByRole('button', { name: SEND_CODE_BUTTON }));
    expect(region.getByText(codeProblemText('unsupported_country'))).toBeTruthy();
    expect(region.queryByRole('textbox', { name: 'The code from the text' })).toBeNull();
  });

  it('keeps the join choice, and signs out', async () => {
    const user = userEvent.setup();
    const accounts = new FakeAccounts();
    accounts.view = { phone: MASKED, joinBy: 'phone', reviewer: false };
    renderLive(accounts);
    await user.click(await screen.findByRole('radio', { name: /Ring this page/ }));
    expect(accounts.joinChoices).toEqual(['browser']);
    expect(screen.getByRole('radio', { name: /Ring this page/ })).toHaveProperty('checked', true);
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(within(await section()).getByRole('textbox', { name: 'Your mobile number' })).toBeTruthy();
  });

  it('says a reviewer’s account places sample calls only, with no call form or join choice', async () => {
    const accounts = new FakeAccounts();
    accounts.view = { phone: MASKED, joinBy: 'browser', reviewer: true };
    renderLive(accounts);
    expect(await screen.findByText(REVIEWER_TEXT)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Who should On Hold call?' })).toBeNull();
  });

  it('links a sign-in refusal to the sign-in form', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    const listed: ListedCompany[] = [
      { id: DEMO_COMPANY_ID, name: DEMO_COMPANY.name, fictional: true, signInRequired: false },
      { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
    ];
    source.offerLive(listed);
    source.result = { ok: false, problem: { kind: 'sign_in_required' } };
    // Signed in when the form was filled, but the session ran out at the server.
    const accounts = new FakeAccounts();
    accounts.view = { phone: MASKED, joinBy: 'browser', reviewer: false };
    renderLive(accounts, source);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Who should On Hold call?' }), 'Example Airline');
    await user.type(screen.getByRole('textbox', { name: 'What the call is about' }), 'A refund');
    await agree(user);
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(within(screen.getByRole('alert')).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('#sign-in');
  });
});

describe('A real call that rings your phone', () => {
  it('asks for no microphone, says the phone rings, and shows no Join button when a person answers', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    source.offerLive([{ id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true }]);
    const accounts = new FakeAccounts();
    accounts.view = { phone: MASKED, joinBy: 'phone', reviewer: false };
    renderLive(accounts, source);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Who should On Hold call?' }), 'Example Airline');
    await user.type(screen.getByRole('textbox', { name: 'What the call is about' }), 'A refund');
    await agree(user);
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    act(() => {
      source.emit({ type: 'call_started', companyId: 'example-airline', goalLabel: 'refunds' });
      source.emit({ type: 'on_hold' });
    });
    expect(document.querySelector('.foot__text')?.textContent).toBe(PHONE_RINGS_TEXT);
    expect(screen.queryByRole('button', { name: MIC_BUTTON })).toBeNull();
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    // The Notice plays first; the phone rings when the server opens the window.
    expect(screen.getByText(JOIN_PHONE_SOON_TEXT)).toBeTruthy();
    act(() => void source.emit({ type: 'join_window_opened', seconds: 30 }));
    expect(screen.getByText(JOIN_PHONE_TEXT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });

  it('keeps the demo ringing the page even when the account chose the phone', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    source.joinsInBrowser = true;
    const accounts = new FakeAccounts();
    accounts.view = { phone: MASKED, joinBy: 'phone', reviewer: false };
    renderApp({ source, account: accounts, path: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Try a sample call' }));
    act(() => void source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' }));
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    expect(screen.getByRole('button', { name: 'Join' })).toBeTruthy();
  });
});

describe('httpAccountApi', () => {
  function server(reply: (url: string, init: RequestInit) => Response) {
    const calls: { url: string; init: RequestInit }[] = [];
    const api = httpAccountApi('', (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(reply(url, init));
    });
    return { api, calls };
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('reads who is signed in, and treats a page in place of JSON as no sign-in', async () => {
    expect(await server(() => json(200, { signedIn: false })).api.me()).toBeNull();
    expect(await server(() => json(200, { signedIn: true, account: { phone: MASKED, joinBy: 'browser', reviewer: false } })).api.me()).toEqual({
      phone: MASKED,
      joinBy: 'browser',
      reviewer: false,
    });
    await expect(server(() => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })).api.me()).rejects.toThrow();
  });

  it('posts the number and the code with credentials, and maps each answer', async () => {
    const { api, calls } = server((url) => (url === '/api/auth/code' ? new Response(null, { status: 202 }) : json(401, { ok: false, error: 'wrong_code' })));
    expect(await api.sendCode(MOBILE)).toEqual({ ok: true });
    expect(calls[0]?.init.credentials).toBe('include');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ phone: MOBILE });
    expect(await api.verify(MOBILE, '000000')).toBeNull();
    expect(await server(() => new Response(null, { status: 429 })).api.sendCode(MOBILE)).toEqual({ ok: false, problem: 'rate_limit' });
    expect(await server(() => json(400, { ok: false, error: 'unsupported_country' })).api.sendCode(MOBILE)).toEqual({ ok: false, problem: 'unsupported_country' });
    expect(await server(() => json(503, { ok: false, error: 'unavailable' })).api.sendCode(MOBILE)).toEqual({ ok: false, problem: 'unavailable' });
  });
});
