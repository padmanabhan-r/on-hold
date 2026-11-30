// Dates use the device's own time zone (Saved screen, Past_Call list, map nodes).
import { afterEach, describe, expect, it } from 'vitest';
import { DATE_OPTIONS, formatDate, formatDateTime, formatTime, TIME_OPTIONS } from '../src/format.ts';
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});
// 20:00 UTC on 29 Nov 2026 is 01:30 on 30 Nov in India and still 29 Nov in Los Angeles.
const NEAR_MIDNIGHT = Date.UTC(2026, 10, 29, 20, 0, 0);
describe('format', () => {
  it('shows the day it is in India for an instant just after midnight there', () => {
    process.env.TZ = 'Asia/Kolkata';
    expect(formatDate(NEAR_MIDNIGHT)).toBe(new Intl.DateTimeFormat(undefined, DATE_OPTIONS).format(NEAR_MIDNIGHT));
    expect(formatDate(NEAR_MIDNIGHT)).toMatch(/\b30\b/);
    expect(formatTime(NEAR_MIDNIGHT)).toBe(new Intl.DateTimeFormat(undefined, TIME_OPTIONS).format(NEAR_MIDNIGHT));
    expect(formatDateTime(NEAR_MIDNIGHT)).toBe(`${formatDate(NEAR_MIDNIGHT)}, ${formatTime(NEAR_MIDNIGHT)}`);
  });
  it('shows the earlier day for the same instant in Los Angeles', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(formatDate(NEAR_MIDNIGHT)).toMatch(/\b29\b/);
    expect(formatDate(NEAR_MIDNIGHT)).not.toMatch(/\b30\b/);
  });
  it('follows the zone as it changes, with no zone fixed in the formatter', () => {
    process.env.TZ = 'Asia/Kolkata';
    const india = formatDateTime(NEAR_MIDNIGHT);
    process.env.TZ = 'America/Los_Angeles';
    expect(formatDateTime(NEAR_MIDNIGHT)).not.toBe(india);
  });
});
