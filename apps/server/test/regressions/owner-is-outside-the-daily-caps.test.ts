// Regression, from the owner's own testing on 1 Dec 2026: after a day of test
// calls the service's daily minutes ran out and the owner's next real call was
// refused ("On Hold has used all of today's call minutes"). Owner's decision:
// the owner's account is outside the daily caps, and their calls use none of
// the service's daily minutes or dollars, so everyone else keeps their allowance.
import { describe, expect, it } from 'vitest';
import { Caps, DEFAULT_CAPS, OFF_SWITCH_KEY, type CapSubject } from '../../src/limits/caps.ts';
import { MemoryCounterStore } from '../../src/limits/counters.ts';

const NOON = Date.UTC(2026, 11, 1, 12, 0, 0);
const owner: CapSubject = { kind: 'owner', accountId: 'acct-owner' };
const judge: CapSubject = { kind: 'demo', anonId: 'anon-j', ip: 'ip-j' };

describe('the owner and the daily caps', () => {
  it('starts the owner past the service minutes and the daily dollar limit', async () => {
    const caps = new Caps(new MemoryCounterStore(() => NOON), () => NOON, { ...DEFAULT_CAPS, serviceMinutesPerDay: 60, dailyTwilioLimitUsd: 1 });
    await caps.started('used-up', { kind: 'real', accountId: 'acct-1', exempt: false }, 60);
    await caps.addTwilioCost(NOON, 1.2);
    expect(await caps.check(judge, 4)).not.toBeNull();
    expect(await caps.check(owner, 45)).toBeNull();
  });

  it("leaves the service's minutes and dollars untouched by the owner's calls", async () => {
    const caps = new Caps(new MemoryCounterStore(() => NOON), () => NOON);
    await caps.started('owner-1', owner, 45);
    await caps.addTwilioCost(NOON, 0.9, 'owner-1');
    await caps.ended('owner-1', 20 * 60_000);
    expect(await caps.minutesToday()).toBe(0);
    expect(await caps.twilioUsdToday()).toBe(0);
    expect(await caps.check(judge, 4)).toBeNull();
  });

  it('still stops the owner when the off switch is set', async () => {
    const store = new MemoryCounterStore(() => NOON);
    const caps = new Caps(store, () => NOON);
    await store.set(OFF_SWITCH_KEY, 1, NOON + 3_600_000);
    expect(await caps.check(owner, 45)).toEqual({ cap: 'off_switch', resetsAt: null });
  });
});
