// The optional Account_Number on the Call a company form (safety.md, "The account or
// reference number"): sent only when typed, refused at its own field when it
// looks like a card, phone or Social Security number, and never sent then.
import { ACCOUNT_NUMBER_PROBLEM_TEXT, DEMO_COMPANY_ID, type ListedCompany } from '@on-hold/protocol';
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY } from '../../src/companies.ts';
import { AGREE_LABEL, ACCOUNT_HINT_TEXT, ADD_ACCOUNT_BUTTON } from '../../src/routes/NewCallScreen.tsx';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

// The agreement before every real call (owner, 2 Dec 2026).
async function agree(user: { click: (element: Element) => Promise<void> }): Promise<void> {
  const box = screen.getByRole('checkbox', { name: AGREE_LABEL });
  if (!(box as HTMLInputElement).checked) await user.click(box);
}

const LISTED: ListedCompany[] = [
  { id: DEMO_COMPANY_ID, name: DEMO_COMPANY.name, fictional: true, signInRequired: false },
  { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
];

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function fill(account: string) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  source.offerLive(LISTED);
  renderApp({ source, path: '/app#company' });
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Who should On Hold call?' }), 'Example Airline');
  await user.type(screen.getByRole('textbox', { name: 'What the call is about' }), 'A refund');
  // Optional, so it waits behind a link until wanted.
  expect(screen.queryByRole('textbox', { name: /Your account number with them/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: ADD_ACCOUNT_BUTTON }));
  const field = screen.getByRole('textbox', { name: /Your account number with them/ });
  expect(document.activeElement).toBe(field);
  const hint = document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent;
  if (account !== '') await user.type(field, account);
  await agree(user);
  await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
  return { source, field, hint };
}

describe('the Account_Number field', () => {
  it('is optional and explains when it is used: nothing is sent when it is empty', async () => {
    const { source, hint } = await fill('');
    expect(source.requests).toEqual([{ companyId: 'example-airline', reason: 'A refund' }]);
    expect(hint).toBe(ACCOUNT_HINT_TEXT);
  });

  it('sends a typed account number with the start request, trimmed', async () => {
    const { source } = await fill(' 4471-2290 ');
    expect(source.requests).toEqual([{ companyId: 'example-airline', reason: 'A refund', accountNumber: '4471-2290' }]);
  });

  it('refuses a card number at its own field, sends nothing and moves focus there', async () => {
    const { source, field } = await fill('4111 1111 1111 1111');
    expect(source.requests).toEqual([]);
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const described = (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain(ACCOUNT_NUMBER_PROBLEM_TEXT.card);
  });

  it('refuses a phone number the same way', async () => {
    // Digits built at run time, so no phone number sits in the source.
    const { source, field } = await fill(['41' + '5', '55' + '5', '26' + '71'].join(''));
    expect(source.requests).toEqual([]);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(ACCOUNT_NUMBER_PROBLEM_TEXT.phone)).toBeTruthy();
  });
});
