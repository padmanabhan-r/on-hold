// Notify me (Req 6.5, 6.8). Permission is asked for only in the tap handler,
// never on load. When notifications can't work, the page says to keep it open.
import { useCall } from '../calls/CallProvider.tsx';

export const NOTIFICATIONS_OFF = 'Notifications are off; keep this page open';
// On a live call the footer already says to keep the page open.
export const NOTIFICATIONS_OFF_LIVE = 'Notifications are off';

export function NotifyControl({ live = false }: { readonly live?: boolean }) {
  const { notify, requestNotify } = useCall();
  switch (notify) {
    case 'checking':
      return null;
    case 'ask':
      return (
        <button type="button" className="bar-button" onClick={() => void requestNotify()}>
          Notify me
        </button>
      );
    case 'on':
      return <p className="notify-note">Notifications are on</p>;
    case 'off':
      return <p className="notify-note">{live ? NOTIFICATIONS_OFF_LIVE : NOTIFICATIONS_OFF}</p>;
  }
}
