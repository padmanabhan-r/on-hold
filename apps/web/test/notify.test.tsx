// Notify me and the person-answered notification (Req 6.5, 6.6, 6.8).
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, DEMO_JOIN_WINDOW_SECONDS } from '@on-hold/protocol';
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTIFICATIONS_OFF } from '../src/components/NotifyControl.tsx';
import { PERSON_ANSWERED_TAG } from '../src/pwa/notify.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { fakeNotify, renderApp, type FakeNotify } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function onLiveCall(notify: FakeNotify) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  const rendered = renderApp({ source, notify });
  await user.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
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
    await user.click(screen.getByRole('button', { name: 'Call Cobweb Lane' }));
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    });
    expect(screen.getByText(NOTIFICATIONS_OFF)).toBeTruthy();
  });
});
