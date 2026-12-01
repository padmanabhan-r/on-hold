// Keyboard-only use (Req 9.5): Tab reaches every control and the Map_List in
// on-screen order, and Enter or Space activates Call Cobweb Lane, End call, its
// confirmation and Join.
import { DEMO_COMPANY_ID, DEMO_MAIN_MENU } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function liveOnHold() {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  renderApp({ source });
  // New call on a phone: the wordmark comes first on screen, then the chosen
  // tab (the sample call), its reason and its button; the app tabs follow the page.
  await user.tab();
  expect(document.activeElement).toBe(within(screen.getByRole('banner')).getByRole('link', { name: 'On Hold' }));
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Try a sample call' }));
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'What the call is about' }));
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Start the sample call' }));
  await user.keyboard('{Enter}');
  expect(window.location.pathname).toBe('/app/call');
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 });
    source.emit({ type: 'key_pressed', keys: '2', reason: 'Billing' });
    source.emit({ type: 'on_hold' });
  });
  // The Notify me check resolves after render.
  await screen.findByRole('button', { name: 'Notify me' });
  return { user, source };
}

describe('Keyboard', () => {
  it('tabs through the Live call screen in on-screen order and back with Shift+Tab', async () => {
    const { user } = await liveOnHold();
    (document.activeElement as HTMLElement | null)?.blur();
    const order: Element[] = [];
    for (let i = 0; i < 12; i += 1) {
      await user.tab();
      if (document.activeElement !== null && !order.includes(document.activeElement)) order.push(document.activeElement);
    }
    const brand = screen.getByRole('link', { name: 'On Hold' });
    const endCall = screen.getByRole('button', { name: 'End call' });
    const zoom = document.querySelector('.react-flow__controls-button');
    const list = document.querySelector('.map-list__steps');
    const notify = screen.getByRole('button', { name: 'Notify me' });
    const at = (element: Element | null) => (element === null ? -1 : order.indexOf(element));
    expect(at(brand)).toBe(0);
    expect(at(endCall)).toBe(1);
    expect(at(zoom)).toBeGreaterThan(at(endCall));
    expect(at(list)).toBeGreaterThan(at(zoom));
    expect(at(notify)).toBeGreaterThan(at(list));
    notify.focus();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(list);
  });

  it('opens, cancels and confirms End call with Enter and Space', async () => {
    const { user, source } = await liveOnHold();
    const endCall = screen.getByRole('button', { name: 'End call' });
    endCall.focus();
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep waiting' }));
    await user.keyboard(' ');
    expect(screen.queryByRole('button', { name: 'Keep waiting' })).toBeNull();
    expect(document.activeElement).toBe(endCall);
    await user.keyboard(' ');
    await user.tab({ shift: true });
    expect(document.activeElement?.textContent).toBe('End call');
    expect(document.activeElement).not.toBe(endCall);
    await user.keyboard('{Enter}');
    expect(source.ends).toBe(1);
  });

  it('puts focus on Join when a person answers, so Enter joins', async () => {
    const { user, source } = await liveOnHold();
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Join' }));
    await user.keyboard('{Enter}');
    expect(source.joins).toBe(1);
  });
});
