// Regression, from the second design review (1 Dec 2026): the recorded sample
// claimed a conversation that never happened ("You joined. You're on the
// line", Past calls "Talked to a person"), its end card led to a page with
// nothing to start, and the sticker named judges. The sample now says what it
// is at every step, runs again in place, and offers itself in the page where
// nothing else can start.
import { DEMO_COMPANY_ID } from '@on-hold/protocol';
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { SAMPLE_JOINED_SUMMARY_END, sampleSummary } from '../../src/calls/sample.ts';
import { SAMPLE_JOINED_TEXT } from '../../src/components/StatusPanel.tsx';
import { SAMPLE_BUTTON, SAMPLE_CARD_TITLE } from '../../src/components/SampleSticker.tsx';
import {
  CALL_AGAIN_BUTTON,
  PATH_TAKEN,
  REAL_CALL_LINK,
  SAMPLE_AGAIN_BUTTON,
  SAMPLE_FEATURES_TEXT,
  START_ANOTHER_BUTTON,
} from '../../src/routes/LiveCallScreen.tsx';
import { LIVE_APP_URL } from '../../src/routes/NewCallScreen.tsx';
import { SAMPLE_REACHED_TEXT, SAMPLE_REACHED_WORD, SAMPLE_TAG } from '../../src/routes/PastCallsScreen.tsx';
import { LocalStore } from '../../src/store/local-store.ts';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function sampleToPerson(options: { live?: boolean } = {}) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  if (options.live === true) source.joinsInBrowser = true;
  const rendered = renderApp({ source });
  await user.click(screen.getByRole('button', { name: SAMPLE_BUTTON }));
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'on_hold' });
  });
  return { user, source, rendered };
}

describe('the recorded sample says what it is', () => {
  it('after Join it says where you would be, and keeps it honest on the end card, the summary and Past calls', async () => {
    const { user, source, rendered } = await sampleToPerson();
    expect(screen.getByText(SAMPLE_FEATURES_TEXT)).toBeTruthy();
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    await user.click(screen.getByRole('button', { name: 'Join' }));
    act(() => void source.emit({ type: 'user_joined' }));
    expect(screen.getByTestId('status-text').textContent).toBe(SAMPLE_JOINED_TEXT);
    act(() => {
      source.emit({ type: 'call_ended', status: 'ended' });
      source.emit({ type: 'summary', text: 'On Hold pressed 2, then 1, and waited until Morgan answered. You joined the call.' });
    });
    const summary = screen.getByTestId('summary').textContent ?? '';
    expect(summary).not.toContain('You joined the call');
    expect(summary).toContain(SAMPLE_JOINED_SUMMARY_END);
    expect(screen.getByRole('heading', { name: PATH_TAKEN })).toBeTruthy();
    // Two ways on, both buttons-sized; nothing dead-ends.
    expect(screen.getByRole('button', { name: SAMPLE_AGAIN_BUTTON })).toBeTruthy();
    expect(screen.getByRole('link', { name: REAL_CALL_LINK }).getAttribute('href')).toBe(LIVE_APP_URL);
    expect(screen.queryByRole('button', { name: START_ANOTHER_BUTTON })).toBeNull();

    const [saved] = new LocalStore(rendered.storage).readPastCalls().calls;
    expect(saved?.sample).toBe(true);
    expect(saved?.summary).toContain(SAMPLE_JOINED_SUMMARY_END);
    await user.click(screen.getByRole('link', { name: 'Past calls' }));
    expect(screen.getByText(SAMPLE_REACHED_WORD)).toBeTruthy();
    expect(screen.getByText(SAMPLE_TAG)).toBeTruthy();
    expect(screen.queryByText('Talked to a person')).toBeNull();
    expect(SAMPLE_REACHED_TEXT).toContain('In a real call');
  });

  it('runs again in place: Call again after a miss starts the sample once more', async () => {
    const { user, source } = await sampleToPerson();
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
      source.emit({ type: 'call_ended', status: 'missed' });
    });
    await user.click(screen.getByRole('button', { name: CALL_AGAIN_BUTTON }));
    expect(source.requests).toHaveLength(2);
    expect(window.location.pathname).toBe('/app/call');
  });

  it('keeps the real wording on a live call', async () => {
    const { user, source } = await sampleToPerson({ live: true });
    expect(screen.queryByText(SAMPLE_FEATURES_TEXT)).toBeNull();
    act(() => void source.emit({ type: 'call_ended', status: 'ended' }));
    expect(screen.getByRole('button', { name: START_ANOTHER_BUTTON })).toBeTruthy();
    expect(screen.queryByRole('button', { name: SAMPLE_AGAIN_BUTTON })).toBeNull();
    void user;
  });

  it('turns only the closing sentence of a joined recording, and leaves every other summary alone', () => {
    expect(sampleSummary('Waited, then Morgan answered. You joined the call.', true)).toBe(`Waited, then Morgan answered. ${SAMPLE_JOINED_SUMMARY_END}`);
    expect(sampleSummary('Waited, then nobody joined.', true)).toBe('Waited, then nobody joined.');
    expect(sampleSummary('You joined the call.', false)).toBe('You joined the call.');
    expect(sampleSummary(null, true)).toBeNull();
  });
});

describe('where a page has nothing else to start', () => {
  it('Past calls and Saved menus, when empty, offer the sample card, and the sticker steps aside', () => {
    for (const path of ['/app/calls', '/app/saved']) {
      const { unmount } = renderApp({ path });
      expect(screen.getByRole('heading', { name: SAMPLE_CARD_TITLE })).toBeTruthy();
      expect(screen.getAllByRole('button', { name: SAMPLE_BUTTON })).toHaveLength(1);
      expect(document.querySelector('.sticker')).toBeNull();
      unmount();
    }
  });

  it('never names judges anywhere a visitor reads', () => {
    for (const path of ['/', '/app', '/app/plans', '/app/calls']) {
      const { unmount } = renderApp({ path });
      expect(document.body.textContent?.toLowerCase() ?? '').not.toContain('judge');
      unmount();
    }
  });
});
