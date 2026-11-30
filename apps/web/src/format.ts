// Dates and times as the screens show them, on the device's own clock and in
// its own locale and time zone: no locale or timeZone is fixed here. A formatter
// is built per call so it reads the zone the device has now.
import type { TimeValue } from '@on-hold/menu-map';
export const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
export const TIME_OPTIONS: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
export function formatDate(at: TimeValue): string {
  return new Intl.DateTimeFormat(undefined, DATE_OPTIONS).format(at);
}
export function formatTime(at: TimeValue): string {
  return new Intl.DateTimeFormat(undefined, TIME_OPTIONS).format(at);
}
// For a Past_Call: the date and the time it started.
export function formatDateTime(at: TimeValue): string {
  return `${formatDate(at)}, ${formatTime(at)}`;
}
