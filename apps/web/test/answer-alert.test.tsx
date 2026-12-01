// When a person answers, the alert reaches past the page: the tab title flips
// between the news and the seconds left, and is restored once the moment passes.
import { DEMO_BILLING_MENU, DEMO_COMPANY_ID, DEMO_MAIN_MENU } from '@on-hold/protocol';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { titleFor } from '../src/App.tsx';
import { ANSWERED_TITLE, BASE_TITLE, joinTitle } from '../src/components/AnswerAlert.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
  document.title = BASE_TITLE;
});

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('Answer alert', () => {
  it('flips the tab title while a person waits, and restores it after Join', async () => {
    const source = new FakeEventSource();
    renderApp({ source });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try a sample call' }));
      await Promise.resolve();
    });
    for (const body of [
      { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' },
      { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 },
      { type: 'key_pressed', keys: '2', reason: 'Billing' },
      { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 0.9 },
      { type: 'on_hold' },
    ] as const) {
      act(() => void source.emit(body as Parameters<FakeEventSource['emit']>[0]));
    }
    await advance(10);
    // The live call's own title, restored after the alert.
    expect(document.title).toBe(titleFor('call'));
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    // The user's leg rings once the Notice has played: the server's window opens.
    act(() => void source.emit({ type: 'join_window_opened', seconds: 30 }));
    await advance(10);
    const seen = new Set<string>([document.title]);
    for (let i = 0; i < 3; i += 1) {
      await advance(1000);
      seen.add(document.title);
    }
    expect(seen.has(ANSWERED_TITLE)).toBe(true);
    expect([...seen].some((title) => /^Join within \d+ s · On Hold$/.test(title))).toBe(true);
    expect(joinTitle(27)).toBe('Join within 27 s · On Hold');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Join' }));
      await Promise.resolve();
    });
    await advance(10);
    expect(document.title).toBe(titleFor('call'));
  });
});
