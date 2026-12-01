// The call looks alive: what moves on the Live call screen in each state, and
// that nothing moves under reduced motion (Req 9.4).
import { DEMO_BILLING_MENU, DEMO_COMPANY_ID, DEMO_MAIN_MENU } from '@on-hold/protocol';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(window, 'matchMedia');
});

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function start(): Promise<FakeEventSource> {
  const source = new FakeEventSource();
  renderApp({ source });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start the sample call' }));
    await Promise.resolve();
  });
  await advance(0);
  return source;
}

function emit(source: FakeEventSource, body: Parameters<FakeEventSource['emit']>[0]): void {
  act(() => void source.emit(body));
}

const signals = () => [...document.querySelectorAll<SVGGElement>('.signal')].map((group) => group.dataset.tone);
const activeLines = () => document.querySelectorAll('.kedge[data-state="active"]').length;

describe('Live call motion', () => {
  it('pulses from Call start while dialling', async () => {
    const source = await start();
    emit(source, { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    await advance(10);
    expect(document.querySelector('.mnode[data-kind="start"] .dial[data-motion="on"]')).toBeTruthy();
  });

  it('lights the option being taken when a key is pressed, before the next menu is heard', async () => {
    const source = await start();
    emit(source, { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    emit(source, { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 });
    await advance(10);
    expect(document.querySelectorAll('.stub[data-chosen="yes"]')).toHaveLength(0);
    emit(source, { type: 'key_pressed', keys: '2', reason: 'Billing' });
    await advance(10);
    expect([...document.querySelectorAll<HTMLElement>('.stub[data-chosen="yes"]')].map((stub) => stub.dataset.stubKey)).toEqual(['2']);
    expect(document.querySelectorAll('.stub-edge__key[data-chosen="yes"][data-motion="on"]')).toHaveLength(1);
    expect(signals()).toEqual(['amber']);
    emit(source, { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 0.9 });
    await advance(10);
    expect(document.querySelectorAll('.stub[data-chosen="yes"]')).toHaveLength(0);
    // The new line carries the signal down to the menu just heard.
    expect(signals()).toEqual(['amber']);
  });

  it('streams amber along the whole path on hold with the waveform moving, then green when a person answers, and stops when the call ends', async () => {
    const source = await start();
    emit(source, { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    emit(source, { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 });
    emit(source, { type: 'key_pressed', keys: '2', reason: 'Billing' });
    emit(source, { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 0.9 });
    emit(source, { type: 'key_pressed', keys: '1', reason: 'Refund' });
    emit(source, { type: 'on_hold' });
    await advance(10);
    expect(activeLines()).toBe(3);
    expect(signals()).toEqual(['amber', 'amber', 'amber']);
    expect(document.querySelector('.wave')?.getAttribute('data-motion')).toBe('on');
    emit(source, { type: 'person_detected', confidence: 0.97 });
    await advance(10);
    expect(signals()).toEqual(['green', 'green', 'green']);
    expect(document.querySelector('.wave')?.getAttribute('data-motion')).toBe('off');
    expect(document.querySelector('.pager-ring')?.getAttribute('data-mode')).toBe('lit');
    emit(source, { type: 'user_joined' });
    emit(source, { type: 'call_ended', status: 'ended' });
    await advance(10);
    expect(signals()).toEqual([]);
    expect(activeLines()).toBe(3);
  });

  it('moves nothing under reduced motion, and the path still shows its direction', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });
    const source = await start();
    emit(source, { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    emit(source, { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 });
    emit(source, { type: 'key_pressed', keys: '2', reason: 'Billing' });
    emit(source, { type: 'on_hold' });
    await advance(10);
    expect(signals()).toEqual([]);
    expect(document.querySelectorAll('[data-motion="on"]')).toHaveLength(0);
    expect(document.querySelectorAll('.kedge__head')).toHaveLength(activeLines());
  });
});
