// Dates and times as the screens show them, in the browser's time zone.
import type { TimeValue } from '@on-hold/menu-map';

const DATE = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

export function formatDate(at: TimeValue): string {
  return DATE.format(at);
}

export function formatTime(at: TimeValue): string {
  return TIME.format(at);
}

// For a Past_Call: the date and the time it started.
export function formatDateTime(at: TimeValue): string {
  return `${formatDate(at)}, ${formatTime(at)}`;
}
