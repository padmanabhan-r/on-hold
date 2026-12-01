// The Caps, their counter stores and the endpoint rate limits (call-engine
// Req 10.3, 10.6; task 13): each refusal names its Cap and when it resets,
// and the daily counters reset at 00:00 UTC. The clock is passed in. The
// DynamoDB store runs against a fake that keeps items the way DynamoDB's
// UpdateItem, GetItem and PutItem do for these requests.
import { GetItemCommand, PutItemCommand, UpdateItemCommand, type AttributeValue } from '@aws-sdk/client-dynamodb';
import { describe, expect, it } from 'vitest';
import {
  Caps,
  DEFAULT_CAPS,
  DEMO_CALLS_PER_BROWSER_PER_DAY,
  DEMO_CALLS_PER_IP_PER_DAY,
  FREE_REAL_CALLS_PER_NUMBER,
  nextUtcMidnight,
  OFF_SWITCH_KEY,
  SERVICE_MINUTES_PER_DAY,
  type CapSubject,
} from '../src/limits/caps.ts';
import { clientIpFor } from '../src/limits/client-ip.ts';
import { MemoryCounterStore, type CounterStore } from '../src/limits/counters.ts';
import { RateLimiter } from '../src/limits/rate-limit.ts';
import { DynamoCounterStore, type DynamoSend } from '../src/providers/dynamo-counters.ts';

const NOON = Date.UTC(2026, 11, 2, 12, 0, 0);
const MIDNIGHT = Date.UTC(2026, 11, 3);
const demo = (anonId: string, ip: string): CapSubject => ({ kind: 'demo', anonId, ip });
const clock = { now: NOON };

// DynamoDB's behaviour for the three requests the store makes, in memory.
class FakeDynamo implements DynamoSend {
  readonly items = new Map<string, Record<string, AttributeValue>>();
  calls = 0;
  send = (async (command: unknown) => {
    this.calls += 1;
    if (command instanceof UpdateItemCommand) {
      const { Key, UpdateExpression, ExpressionAttributeValues, TableName } = command.input;
      expect(TableName).toBe('on-hold-counters');
      expect(UpdateExpression).toBe('ADD #v :by SET #ttl = :ttl');
      const pk = Key?.pk?.S ?? '';
      const before = Number(this.items.get(pk)?.v?.N ?? '0');
      const v = before + Number(ExpressionAttributeValues?.[':by']?.N);
      this.items.set(pk, { pk: { S: pk }, v: { N: String(v) }, ttl: { N: ExpressionAttributeValues?.[':ttl']?.N ?? '0' } });
      return { Attributes: { v: { N: String(v) }, ttl: { N: ExpressionAttributeValues?.[':ttl']?.N ?? '0' } } };
    }
    if (command instanceof GetItemCommand) {
      expect(command.input.ConsistentRead).toBe(true);
      return { Item: this.items.get(command.input.Key?.pk?.S ?? '') };
    }
    if (command instanceof PutItemCommand) {
      const item = command.input.Item ?? {};
      this.items.set(item.pk?.S ?? '', item);
      return {};
    }
    throw new Error('unexpected command');
  }) as DynamoSend['send'];
}

function stores(now: () => number): [string, () => CounterStore][] {
  return [
    ['in memory', () => new MemoryCounterStore(now)],
    ['in DynamoDB (fake)', () => new DynamoCounterStore(new FakeDynamo(), 'on-hold-counters', now)],
  ];
}

describe.each(stores(() => clock.now))('Caps with the counters %s', (_, makeStore) => {
  it('refuses a demo call after 3 a day from one browser, naming the cap and 00:00 UTC', async () => {
    clock.now = NOON;
    const caps = new Caps(makeStore(), () => clock.now);
    for (let i = 0; i < DEMO_CALLS_PER_BROWSER_PER_DAY; i++) {
      expect(await caps.check(demo('anon-a', `ip-${i}`), 4)).toBeNull();
      await caps.started(`call-${i}`, demo('anon-a', `ip-${i}`), 4);
      await caps.ended(`call-${i}`, 30_000);
    }
    expect(DEMO_CALLS_PER_BROWSER_PER_DAY).toBe(3);
    expect(await caps.check(demo('anon-a', 'ip-new'), 4)).toEqual({ cap: 'calls_per_user_per_day', resetsAt: MIDNIGHT });
    expect(await caps.check(demo('anon-b', 'ip-new'), 4)).toBeNull();
    clock.now = MIDNIGHT;
    expect(await caps.check(demo('anon-a', 'ip-new'), 4)).toBeNull();
  });

  it('refuses a demo call after 6 a day from one IP address', async () => {
    clock.now = NOON;
    const caps = new Caps(makeStore(), () => clock.now);
    for (let i = 0; i < DEMO_CALLS_PER_IP_PER_DAY; i++) {
      await caps.started(`call-${i}`, demo(`anon-${i}`, 'ip-shared'), 4);
      await caps.ended(`call-${i}`, 10_000);
    }
    expect(DEMO_CALLS_PER_IP_PER_DAY).toBe(6);
    expect(await caps.check(demo('anon-new', 'ip-shared'), 4)).toEqual({ cap: 'calls_per_ip_per_day', resetsAt: MIDNIGHT });
  });

  it('holds a live call\'s minutes and counts the minutes it lasted once it ends', async () => {
    clock.now = NOON;
    const caps = new Caps(makeStore(), () => clock.now);
    await caps.started('call-1', demo('anon-a', 'ip-a'), 4);
    expect(await caps.minutesToday()).toBe(4);
    await caps.ended('call-1', 61_000);
    expect(await caps.minutesToday()).toBe(2);
    await caps.started('call-2', demo('anon-a', 'ip-a'), 4);
    await caps.released('call-2');
    expect(await caps.minutesToday()).toBe(2);
  });

  it("refuses a call that could pass the service's 60 minutes a day", async () => {
    clock.now = NOON;
    const caps = new Caps(makeStore(), () => clock.now, { ...DEFAULT_CAPS, demoPerBrowserPerDay: 99, demoPerIpPerDay: 99 });
    expect(SERVICE_MINUTES_PER_DAY).toBe(60);
    // 14 demo calls of 4 minutes leave 4 minutes: one more fits, then none, and a 45-minute real call never did.
    for (let i = 0; i < SERVICE_MINUTES_PER_DAY / 4 - 1; i++) await caps.started(`call-${i}`, demo(`anon-${i}`, `ip-${i}`), 4);
    expect(await caps.check({ kind: 'real', accountId: 'acct-1', exempt: false }, 45)).toEqual({ cap: 'service_minutes_per_day', resetsAt: MIDNIGHT });
    expect(await caps.check(demo('anon-x', 'ip-x'), 4)).toBeNull();
    await caps.started('call-x', demo('anon-x', 'ip-x'), 4);
    expect(await caps.check(demo('anon-y', 'ip-y'), 4)).toEqual({ cap: 'service_minutes_per_day', resetsAt: MIDNIGHT });
  });

  it('gives each verified number one free real call, gives it back if no call was placed, and exempts the owner', async () => {
    clock.now = NOON;
    const caps = new Caps(makeStore(), () => clock.now);
    const user: CapSubject = { kind: 'real', accountId: 'acct-1', exempt: false };
    expect(FREE_REAL_CALLS_PER_NUMBER).toBe(1);
    expect(await caps.check(user, 45)).toBeNull();
    await caps.started('call-1', user, 45);
    await caps.released('call-1');
    expect(await caps.check(user, 45)).toBeNull();
    await caps.started('call-2', user, 45);
    await caps.ended('call-2', 20 * 60_000);
    expect(await caps.check(user, 45)).toEqual({ cap: 'free_call_used', resetsAt: null });
    clock.now = MIDNIGHT + 7 * 24 * 60 * 60 * 1000;
    expect(await caps.check(user, 45)).toEqual({ cap: 'free_call_used', resetsAt: null });
    const owner: CapSubject = { kind: 'real', accountId: 'acct-owner', exempt: true };
    await caps.started('call-3', owner, 45);
    await caps.ended('call-3', 60_000);
    expect(await caps.check(owner, 45)).toBeNull();
  });

  it("turns every new call off once the day's Twilio cost reaches the daily dollar limit, until 00:00 UTC", async () => {
    clock.now = NOON;
    const caps = new Caps(makeStore(), () => clock.now, { ...DEFAULT_CAPS, dailyTwilioLimitUsd: 0.5 });
    await caps.addTwilioCost(NOON - 60_000, 0.3);
    expect(await caps.check(demo('anon-a', 'ip-a'), 4)).toBeNull();
    // The estimate, then Twilio's price for the same call, 0.02 more.
    await caps.addTwilioCost(NOON - 30_000, 0.18);
    await caps.addTwilioCost(NOON - 30_000, 0.02);
    expect(await caps.twilioUsdToday()).toBeCloseTo(0.5, 6);
    expect(await caps.check(demo('anon-a', 'ip-a'), 4)).toEqual({ cap: 'daily_cost_limit', resetsAt: MIDNIGHT });
    expect(await caps.check({ kind: 'real', accountId: 'acct-owner', exempt: true }, 45)).toEqual({ cap: 'daily_cost_limit', resetsAt: MIDNIGHT });
    clock.now = MIDNIGHT;
    expect(await caps.check(demo('anon-a', 'ip-a'), 4)).toBeNull();
  });

  it("refuses every new call while the admin's off switch is set", async () => {
    clock.now = NOON;
    const store = makeStore();
    const caps = new Caps(store, () => clock.now);
    await store.set(OFF_SWITCH_KEY, 1, NOON + 3_600_000);
    expect(await caps.check(demo('anon-a', 'ip-a'), 4)).toEqual({ cap: 'off_switch', resetsAt: null });
    await store.set(OFF_SWITCH_KEY, 0, NOON + 3_600_000);
    expect(await caps.check(demo('anon-a', 'ip-a'), 4)).toBeNull();
  });
});

describe('the DynamoDB counter store', () => {
  it('adds atomically with ADD, keeps a TTL in seconds, and reads an expired item as 0', async () => {
    let now = NOON;
    const dynamo = new FakeDynamo();
    const store = new DynamoCounterStore(dynamo, 'on-hold-counters', () => now);
    expect(await store.add('k', 2, NOON + 10_000)).toBe(2);
    expect(await store.add('k', -1, NOON + 10_000)).toBe(1);
    expect(dynamo.items.get('k')?.ttl?.N).toBe(String((NOON + 10_000) / 1000));
    expect(await store.get('k')).toBe(1);
    expect(await store.get('missing')).toBe(0);
    now = NOON + 10_000;
    expect(await store.get('k')).toBe(0);
  });
});

it('gives the next 00:00 UTC', () => {
  expect(nextUtcMidnight(Date.UTC(2026, 11, 31, 23, 59, 59))).toBe(Date.UTC(2027, 0, 1));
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

describe("the caller's IP address", () => {
  const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: '127.0.0.1' } }) as never;

  it('trusts only the tunnel header behind Cloudflare', () => {
    const ip = clientIpFor('cloudflare');
    expect(ip(req({ 'cf-connecting-ip': '198.51.100.4', 'x-forwarded-for': '203.0.113.9' }))).toBe('198.51.100.4');
    expect(ip(req({ 'x-forwarded-for': '203.0.113.9' }))).toBe('127.0.0.1');
  });

  it('trusts only the entry the proxy added behind the deployed proxy', () => {
    const ip = clientIpFor('proxy');
    // A caller who sends their own X-Forwarded-For can't choose the address counted.
    expect(ip(req({ 'x-forwarded-for': '203.0.113.9, 198.51.100.4', 'cf-connecting-ip': '203.0.113.10' }))).toBe('198.51.100.4');
  });
});
