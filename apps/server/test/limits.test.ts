// The daily Caps and the endpoint rate limits (call-engine Req 10.3, 10.6):
// each refusal names its Cap and when it resets, and the daily counters reset
// at 00:00 UTC. In memory, with the clock passed in.
import { describe, expect, it } from 'vitest';
import {
  CALLS_PER_IP_PER_DAY,
  CALLS_PER_USER_PER_DAY,
  DailyCaps,
  nextUtcMidnight,
  SERVICE_MINUTES_PER_DAY,
} from '../src/limits/caps.ts';
import { RateLimiter } from '../src/limits/rate-limit.ts';

const NOON = Date.UTC(2026, 11, 2, 12, 0, 0);
const MIDNIGHT = Date.UTC(2026, 11, 3);

describe('DailyCaps', () => {
  it('refuses the call after the per-user cap, naming it and 00:00 UTC', () => {
    let now = NOON;
    const caps = new DailyCaps(() => now);
    for (let i = 0; i < CALLS_PER_USER_PER_DAY; i++) {
      expect(caps.check('anon-a', `ip-${i}`)).toBeNull();
      caps.started(`call-${i}`, 'anon-a', `ip-${i}`);
      caps.ended(`call-${i}`, 30_000);
    }
    expect(caps.check('anon-a', 'ip-new')).toEqual({ cap: 'calls_per_user_per_day', resetsAt: MIDNIGHT });
    expect(caps.check('anon-b', 'ip-new')).toBeNull();
    now = MIDNIGHT;
    expect(caps.check('anon-a', 'ip-new')).toBeNull();
  });

  it('refuses the call after the per-IP cap', () => {
    const caps = new DailyCaps(() => NOON);
    for (let i = 0; i < CALLS_PER_IP_PER_DAY; i++) {
      caps.started(`call-${i}`, `anon-${i}`, 'ip-shared');
      caps.ended(`call-${i}`, 10_000);
    }
    expect(caps.check('anon-new', 'ip-shared')).toEqual({ cap: 'calls_per_ip_per_day', resetsAt: MIDNIGHT });
  });

  it('holds the Call_Length_Cap for a live call and counts the minutes it lasted once it ends', () => {
    const caps = new DailyCaps(() => NOON);
    caps.started('call-1', 'anon-a', 'ip-a');
    expect(caps.minutesToday).toBe(4);
    caps.ended('call-1', 61_000);
    expect(caps.minutesToday).toBe(2);
    caps.started('call-2', 'anon-a', 'ip-a');
    caps.released('call-2');
    expect(caps.minutesToday).toBe(2);
  });

  it("refuses a call that could pass the service's daily minutes", () => {
    const caps = new DailyCaps(() => NOON);
    // Each call lasts 4 minutes, so 29 of them leave 4 minutes: one more fits, then none.
    for (let i = 0; i < SERVICE_MINUTES_PER_DAY / 4 - 1; i++) {
      caps.started(`call-${i}`, `anon-${i}`, `ip-${i}`);
      caps.ended(`call-${i}`, 240_000);
    }
    expect(caps.check('anon-x', 'ip-x')).toBeNull();
    caps.started('call-x', 'anon-x', 'ip-x');
    expect(caps.check('anon-y', 'ip-y')).toEqual({ cap: 'service_minutes_per_day', resetsAt: MIDNIGHT });
  });

  it('gives the next 00:00 UTC', () => {
    expect(nextUtcMidnight(Date.UTC(2026, 11, 31, 23, 59, 59))).toBe(Date.UTC(2027, 0, 1));
  });
});

describe('RateLimiter', () => {
  it('allows the limit in a minute, then refuses until the window resets', () => {
    let now = NOON;
    const limiter = new RateLimiter(5, () => now);
    for (let i = 0; i < 5; i++) expect(limiter.hit('ip-a')).toEqual({ ok: true });
    expect(limiter.hit('ip-a')).toEqual({ ok: false, resetsAt: NOON + 60_000 });
    expect(limiter.hit('ip-b')).toEqual({ ok: true });
    now = NOON + 60_000;
    expect(limiter.hit('ip-a')).toEqual({ ok: true });
  });
});
