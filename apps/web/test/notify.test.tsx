// Notify me and the person-answered notification (Req 6.5, 6.6, 6.8).
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, DEMO_JOIN_WINDOW_SECONDS } from '@on-hold/protocol';
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATIONS_OFF } from '../src/components/NotifyControl.tsx';
import { focusJoin } from '../src/components/JoinPanel.tsx';
import { JOIN_ACTION, LIVE_CALL_PATH, PERSON_ANSWERED_TAG, PERSON_ANSWERED_VIBRATION } from '../src/pwa/notify.ts';
import { navigate } from '../src/router.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { fakeNotify, renderApp, type FakeNotify } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function onLiveCall(notify: FakeNotify) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  const rendered = renderApp({ source, notify });
  await user.click(screen.getByRole('button', { name: 'Start the sample call' }));
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'on_hold' });
  });
  return { user, source, unmount: rendered.unmount };
}

describe('Notify me', () => {
  it('asks for permission only when tapped, then says notifications are on', async () => {
    const notify = fakeNotify();
    const { user } = await onLiveCall(notify);
    const button = await screen.findByRole('button', { name: 'Notify me' });
    expect(notify.requestPermission).not.toHaveBeenCalled();
    await user.click(button);
    expect(notify.requestPermission).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Notifications are on')).toBeTruthy();
  });

  it('says notifications are off when permission is refused at the tap', async () => {
    const notify = fakeNotify({ answer: 'denied' });
    const { user } = await onLiveCall(notify);
    await user.click(await screen.findByRole('button', { name: 'Notify me' }));
    expect(await screen.findByText(NOTIFICATIONS_OFF)).toBeTruthy();
  });

  it('offers no Notify me when permission was denied, the connection is insecure or no worker is registered', async () => {
    for (const options of [{ permission: 'denied' as const }, { secure: false }, { registered: false }]) {
      const notify = fakeNotify(options);
      const { unmount } = await onLiveCall(notify);
      expect(await screen.findByText(NOTIFICATIONS_OFF)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Notify me' })).toBeNull();
      expect(notify.requestPermission).not.toHaveBeenCalled();
      unmount();
    }
  });
});

describe('The person-answered notification', () => {
  it('shows one notification naming the company and the Join_Window, with no phone number', async () => {
    const notify = fakeNotify({ permission: 'granted' });
    const { source } = await onLiveCall(notify);
    await screen.findByText('Notifications are on');
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
      source.emit({ type: 'transcript_line', speaker: 'assistant', text: 'Notice' });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(notify.showNotification).toHaveBeenCalledTimes(1);
    const [title, options] = notify.showNotification.mock.calls[0] as [string, NotificationOptions];
    expect(title).toBe('A person answered');
    expect(options.body).toBe(`${DEMO_COMPANY_NAME} (fictional): join within ${String(DEMO_JOIN_WINDOW_SECONDS)} seconds.`);
    expect(options.tag).toBe(PERSON_ANSWERED_TAG);
    expect(`${title} ${options.body ?? ''}`).not.toMatch(/\d{4,}/);
  });

  it('stays until dealt with, buzzes again under its tag, and offers Join to the live call', async () => {
    const notify = fakeNotify({ permission: 'granted' });
    const { source } = await onLiveCall(notify);
    await screen.findByText('Notifications are on');
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    await act(async () => {
      await Promise.resolve();
    });
    const [, options] = notify.showNotification.mock.calls[0] as [string, Record<string, unknown>];
    expect(options).toMatchObject({
      tag: PERSON_ANSWERED_TAG,
      renotify: true,
      requireInteraction: true,
      vibrate: PERSON_ANSWERED_VIBRATION,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      actions: [{ action: JOIN_ACTION, title: 'Join' }],
      data: { path: LIVE_CALL_PATH },
    });
    expect(LIVE_CALL_PATH).toBe('/app/call');
    expect(PERSON_ANSWERED_VIBRATION.length).toBeGreaterThan(1);
  });

  it('brings a tap on it to the live call with Join in focus, from any page', async () => {
    const notify = fakeNotify({ permission: 'granted' });
    const { source } = await onLiveCall(notify);
    act(() => navigate('/app/plans'));
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    // What main.tsx does when the service worker passes on the tap.
    act(() => {
      navigate(LIVE_CALL_PATH);
      focusJoin();
    });
    const join = screen.getByRole('button', { name: 'Join' });
    expect(document.activeElement).toBe(join);
    join.blur();
    act(() => focusJoin());
    expect(document.activeElement).toBe(join);
  });

  it('buzzes a phone once when a person answers, after the page has been tapped', async () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    try {
      const { source } = await onLiveCall(fakeNotify());
      act(() => {
        source.emit({ type: 'person_detected', confidence: 0.97 });
      });
      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(vibrate).toHaveBeenCalledWith([...PERSON_ANSWERED_VIBRATION]);
      act(() => {
        source.emit({ type: 'transcript_line', speaker: 'assistant', text: 'Notice' });
      });
      expect(vibrate).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, 'vibrate');
    }
  });

  it('falls back to the page alert and says notifications are off when the notification fails', async () => {
    const notify = fakeNotify({ permission: 'granted', showFails: true });
    const { source, user } = await onLiveCall(notify);
    await screen.findByText('Notifications are on');
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    expect(screen.getByRole('button', { name: 'Join' })).toBeTruthy();
    expect(screen.getByTestId('alert-frame')).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
    expect(notify.showNotification).toHaveBeenCalledTimes(1);
    // The footer is back on the next call, saying notifications are off.
    act(() => {
      source.emit({ type: 'call_ended', status: 'missed' });
    });
    await user.click(screen.getByRole('button', { name: 'Start another call' }));
    await user.click(screen.getByRole('button', { name: 'Start the sample call' }));
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    });
    expect(screen.getByText(NOTIFICATIONS_OFF)).toBeTruthy();
  });
});
