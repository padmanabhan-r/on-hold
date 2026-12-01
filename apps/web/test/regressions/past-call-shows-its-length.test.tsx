// Regression, from the first call to a real company (Apple Support, 1 Dec
// 2026): the call ran about two minutes and never reached a hold, yet its
// page said "Hold time 0:00", and the company showed as its id because this
// build's list didn't hold it. A past call now shows how long it ran, shows
// time on hold only when there was a hold, says when you were the one who
// ended it, and keeps the company's name with the call.
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { YOU_ENDED_TEXT } from '../../src/routes/PastCallsScreen.tsx';
import { LocalStore } from '../../src/store/local-store.ts';
import { parsePastCall, type PastCall } from '../../src/store/past-calls.ts';
import { FakeStorage } from '../support/fake-storage.ts';
import { renderApp } from '../support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

const APPLE: PastCall = {
  id: 'call-apple',
  date: Date.UTC(2026, 11, 1, 11, 3, 58),
  companyId: 'apple-support',
  reason: 'A question about AppleCare+',
  goalLabel: 'applecare support',
  status: 'ended',
  holdSeconds: 0,
  summary: 'Reached an automated assistant; ended before a person answered.',
  answered: false,
  joined: false,
  lengthSeconds: 132,
  endedByYou: true,
  companyName: 'Apple Support',
};

function storageWith(calls: readonly PastCall[]): FakeStorage {
  const storage = new FakeStorage();
  const store = new LocalStore(storage);
  for (const call of calls) store.savePastCall(call);
  return storage;
}

function facts(): string[][] {
  return [...screen.getByRole('main').querySelectorAll('.call-detail__fact')].map((fact) => [fact.querySelector('dt')?.textContent ?? '', fact.querySelector('dd')?.textContent ?? '']);
}

describe('a past call', () => {
  it('shows its length and who ended it, and no time on hold when there was none', () => {
    renderApp({ path: '/app/calls/call-apple', storage: storageWith([APPLE]) });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Apple Support');
    expect(facts()).toEqual([
      ['How it ended', YOU_ENDED_TEXT],
      ['Call length', '2:12'],
      ['Why you called', 'A question about AppleCare+'],
    ]);
    expect(screen.getByRole('main').textContent).not.toContain('0:00');
  });

  it('shows time on hold beside the length when there was a hold, and lists both', () => {
    const held: PastCall = { ...APPLE, holdSeconds: 36, answered: true, joined: true, endedByYou: false };
    renderApp({ path: '/app/calls', storage: storageWith([held]) });
    const row = within(document.querySelector('.past-calls') as HTMLElement).getByRole('listitem');
    expect(row.textContent).toContain('2:12 call');
    expect(row.textContent).toContain('0:36 on hold');
    expect(row.textContent).toContain('Apple Support');
  });

  it('still reads a call kept before these fields existed', () => {
    const { lengthSeconds: _length, endedByYou: _you, companyName: _name, ...old } = APPLE;
    expect(parsePastCall(old)).not.toBeNull();
    expect(parsePastCall({ ...APPLE, lengthSeconds: -1 })).toBeNull();
    expect(parsePastCall({ ...APPLE, companyName: 'x'.repeat(81) })).toBeNull();
  });
});
