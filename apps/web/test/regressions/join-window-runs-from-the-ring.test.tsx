// Regression, from the Costco Member Services call (1 Dec 2026, 15:15 UTC):
// Joseph answered, the Notice played for 13 s, then the server rang the page
// and opened its 30 s Join_Window. The page counted its 30 s from the person,
// so it disabled Join about 13 s before the server's window closed: "After 30
// seconds I was trying to join. The join button just disappeared."
//
// Now the page counts down on the server's join_window_opened Call_Event, Join
// works before the ring (held and accepted the moment the leg rings) and
// after the count reaches 0 (the server, not the page, closes the window),
// and the page rings like a phone while the window is open.
import { DEMO_BILLING_MENU, DEMO_COMPANY_ID, DEMO_MAIN_MENU, JOIN_WINDOW_SECONDS } from '@on-hold/protocol';
import { emptyTree } from '@on-hold/menu-map';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCallState, joinSecondsLeft, reduceCall, type CallState } from '../../src/calls/call-state.ts';
import { BASE_TITLE, RING_EVERY_MS } from '../../src/components/AnswerAlert.tsx';
import { JOIN_NOW_TEXT, JOIN_TELLING_TEXT } from '../../src/components/JoinPanel.tsx';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

const T0 = Date.UTC(2026, 11, 1, 15, 17, 33);
const NOTICE_MS = 13_000; // person_detected 15:17:33, rung 15:17:46

const ev = (seq: number, at: number, body: Record<string, unknown>) => ({ kind: 'event' as const, event: { callId: 'c1', seq, at, ...body } as never });

function costcoState(): CallState {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) throw new Error('no tree');
  let s = createCallState({ callId: 'c1', startTree: tree.value, now: T0 - 120_000 });
  s = reduceCall(s, ev(0, T0 - 120_000, { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'membership' }));
  s = reduceCall(s, ev(1, T0 - 60_000, { type: 'on_hold' }));
  s = reduceCall(s, ev(2, T0, { type: 'person_detected', confidence: 0.95 }));
  return s;
}

describe('the page counts down on the server’s window', () => {
  it('shows no count while the Notice plays, and counts from the ring, not from the person', () => {
    let s = reduceCall(costcoState(), { kind: 'tick', now: T0 + 10_000 });
    expect(joinSecondsLeft(s)).toBeNull();
    s = reduceCall(s, ev(3, T0 + NOTICE_MS, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS }));
    s = reduceCall(s, { kind: 'tick', now: T0 + 20_000 });
    expect(joinSecondsLeft(s)).toBe(23);
    // 30 s after the person: the old page had disabled Join here; 13 s are left.
    s = reduceCall(s, { kind: 'tick', now: T0 + 30_000 });
    expect(joinSecondsLeft(s)).toBe(13);
    s = reduceCall(s, { kind: 'tick', now: T0 + NOTICE_MS + JOIN_WINDOW_SECONDS * 1000 + 2_000 });
    expect(joinSecondsLeft(s)).toBe(0);
  });

  it('takes Join before the ring and after the count, until the server ends the call', () => {
    const before = reduceCall(reduceCall(costcoState(), { kind: 'tick', now: T0 + 5_000 }), { kind: 'join_requested' });
    expect(before.joinRequested).toBe(true);

    let late = reduceCall(costcoState(), ev(3, T0 + NOTICE_MS, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS }));
    late = reduceCall(late, { kind: 'tick', now: T0 + 60_000 });
    expect(reduceCall(late, { kind: 'join_requested' }).joinRequested).toBe(true);

    const over = reduceCall(late, ev(4, T0 + 61_000, { type: 'call_ended', status: 'missed' }));
    expect(reduceCall(over, { kind: 'join_requested' }).joinRequested).toBe(false);
  });
});

// A stand-in AudioContext that counts the tones the page starts.
class FakeAudio {
  static tones = 0;
  currentTime = 0;
  destination = {};
  resume() {
    return Promise.resolve();
  }
  createGain() {
    return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n: unknown) => n };
  }
  createOscillator() {
    return {
      type: 'sine',
      frequency: { value: 0 },
      connect: (n: unknown) => n,
      start: () => {
        FakeAudio.tones += 1;
      },
      stop() {},
    };
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('the live call screen', () => {
  const vibrate = vi.fn(() => true);

  beforeEach(() => {
    vi.useFakeTimers({ now: T0 - 120_000, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    FakeAudio.tones = 0;
    vibrate.mockClear();
    vi.stubGlobal('AudioContext', FakeAudio);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
    document.title = BASE_TITLE;
  });

  async function toPerson(source: FakeEventSource): Promise<void> {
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
      { type: 'person_detected', confidence: 0.95 },
    ] as const) {
      act(() => void source.emit(body as Parameters<FakeEventSource['emit']>[0]));
    }
    await advance(10);
  }

  it('says the person is being told while the Notice plays, with Join ready, then counts down from the ring', async () => {
    const source = new FakeEventSource();
    await toPerson(source);
    expect(screen.queryByText(JOIN_TELLING_TEXT)).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Join' }).getAttribute('aria-disabled')).toBe('false');

    await advance(NOTICE_MS);
    act(() => void source.emit({ type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS }));
    await advance(10);
    expect(screen.getByText(/Join within/).textContent).toBe(`Join within ${String(JOIN_WINDOW_SECONDS)} s`);

    // Past the count: Join now, and Join still works until the server ends the call.
    await advance(JOIN_WINDOW_SECONDS * 1000 + 2_000);
    expect(screen.queryByText(JOIN_NOW_TEXT)).not.toBeNull();
    const join = screen.getByRole('button', { name: 'Join' });
    expect(join.getAttribute('aria-disabled')).toBe('false');
    await act(async () => {
      fireEvent.click(join);
      await Promise.resolve();
    });
    expect(source.joins).toBe(1);
  });

  it('holds a Join tapped before the ring, so the call is accepted the moment it rings', async () => {
    const source = new FakeEventSource();
    await toPerson(source);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Join' }));
      await Promise.resolve();
    });
    expect(source.joins).toBe(1);
    expect(screen.queryByText('Joining…')).not.toBeNull();
  });

  it('rings like a phone and buzzes while the window is open, and stops at Join', async () => {
    const source = new FakeEventSource();
    await toPerson(source);
    // The page's audio is unlocked by the user's own tap.
    fireEvent.pointerDown(document.body);
    const afterChime = FakeAudio.tones;
    act(() => void source.emit({ type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS }));
    await advance(10);
    expect(FakeAudio.tones).toBeGreaterThan(afterChime);
    expect(vibrate).toHaveBeenCalled();
    const firstRing = FakeAudio.tones;
    await advance(RING_EVERY_MS);
    expect(FakeAudio.tones).toBeGreaterThan(firstRing);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Join' }));
      await Promise.resolve();
    });
    const atJoin = FakeAudio.tones;
    await advance(RING_EVERY_MS * 3);
    expect(FakeAudio.tones).toBe(atJoin);
  });
});
