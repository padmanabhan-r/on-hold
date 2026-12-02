// The owner, 2 Dec 2026: before any real call, the user agrees that an AI runs
// the call, that the service is still improving, and that they can take over at
// any time. Asked afresh for every call; the sample needs no agreement.
import { DEMO_COMPANY_ID, type ListedCompany } from '@on-hold/protocol';
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_COMPANY } from '../../src/companies.ts';
import { AGREE_LABEL, AGREE_NEEDED_TEXT, AGREE_TEXT } from '../../src/routes/NewCallScreen.tsx';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

const LISTED: ListedCompany[] = [
  { id: DEMO_COMPANY_ID, name: DEMO_COMPANY.name, fictional: true, signInRequired: false },
  { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
];

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function form() {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  source.offerLive(LISTED);
  renderApp({ source, path: '/app#company' });
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Who should On Hold call?' }), 'Example Airline');
  await user.type(screen.getByRole('textbox', { name: 'What the call is about' }), 'A refund');
  return { user, source };
}

describe('the agreement before a real call', () => {
  it('says an AI runs the call, that it is still improving and that you can take over, unticked to start', async () => {
    await form();
    const box = screen.getByRole('checkbox', { name: AGREE_LABEL });
    expect((box as HTMLInputElement).checked).toBe(false);
    expect(document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent).toBe(AGREE_TEXT);
    expect(AGREE_TEXT).toMatch(/AI assistant runs this call/);
    expect(AGREE_TEXT).toMatch(/gets better with every call/);
    expect(AGREE_TEXT).toMatch(/take over at any time/);
  });

  it('starts no call until it is ticked, and says so at the box', async () => {
    const { user, source } = await form();
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(source.requests).toEqual([]);
    expect(screen.getByText(AGREE_NEEDED_TEXT)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: AGREE_LABEL }));
    await user.click(screen.getByRole('checkbox', { name: AGREE_LABEL }));
    await user.click(screen.getByRole('button', { name: 'Call Example Airline' }));
    expect(source.requests).toEqual([{ companyId: 'example-airline', reason: 'A refund' }]);
  });
});
