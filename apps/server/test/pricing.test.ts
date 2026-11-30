// Pricing a Call_Record from Twilio (call-engine Req 10.9): the Twilio
// Cost_Lines stay estimates until every leg is priced, then carry the billed
// values; the stream stays an estimate. A fake reads each leg by SID.
import { describe, expect, it } from 'vitest';
import { InboundLegs, pricedCostLines, watchPrice, PRICE_FIRST_CHECK_MS, type CallLegs } from '../src/calls/pricing.ts';
import { MemoryCallRecords } from '../src/calls/records.ts';
import type { CallRecord, CostLine } from '../src/calls/state.ts';
import type { CallInfo } from '../src/providers/twilio.ts';

const sid = (digit: string): string => `CA${digit.repeat(32)}`;
const OUT = sid('1');
const IN = sid('2');
const BROWSER = sid('3');

const estimate = (category: string, quantity: number, priceUsd: number): CostLine => ({ category, quantity, unit: 'min', priceUsd, estimate: true });

function record(lines: CostLine[]): CallRecord {
  return {
    callId: 'call-1',
    anonId: 'a'.repeat(32),
    companyId: 'demo-helpline',
    goalLabel: 'refunds',
    reason: 'refund',
    status: 'ended',
    holdSeconds: 30,
    transcript: [],
    summary: 'Pressed 2, then 1.',
    costLines: [...lines, { category: 'stt', quantity: 20, unit: 's', priceUsd: 0.0012, estimate: false }],
    createdAtMs: 1_000,
    endedAtMs: 150_000,
    retentionEndsMs: 1_000_000,
  };
}

const LINES = [estimate('twilio_outbound', 3, 0.042), estimate('twilio_stream', 3, 0.0132), estimate('twilio_demo_inbound', 3, 0.0255), estimate('twilio_browser_leg', 1, 0.004)];
const LEGS: CallLegs = { outbound: OUT, inbound: [IN], browser: [BROWSER] };

function fake(prices: Record<string, CallInfo>): (s: string) => Promise<CallInfo | null> {
  return async (s) => prices[s] ?? null;
}

const leg = (s: string, priceUsd: number | null, durationSeconds: number, status = 'completed'): CallInfo => ({ sid: s, status, priceUsd, durationSeconds });

describe('pricedCostLines', () => {
  it('waits while any leg is unpriced', async () => {
    const lines = await pricedCostLines(record(LINES), LEGS, fake({ [OUT]: leg(OUT, 0.028, 95), [IN]: leg(IN, null, 95), [BROWSER]: leg(BROWSER, 0.004, 40) }));
    expect(lines).toBeNull();
  });

  it("replaces each leg's estimate with Twilio's price, and keeps the stream an estimate", async () => {
    const lines = await pricedCostLines(record(LINES), LEGS, fake({ [OUT]: leg(OUT, 0.028, 95), [IN]: leg(IN, 0.017, 95), [BROWSER]: leg(BROWSER, 0.004, 40) }));
    expect(lines).toEqual([
      { category: 'twilio_outbound', quantity: 2, unit: 'min', priceUsd: 0.028, estimate: false },
      estimate('twilio_stream', 3, 0.0132),
      { category: 'twilio_demo_inbound', quantity: 2, unit: 'min', priceUsd: 0.017, estimate: false },
      { category: 'twilio_browser_leg', quantity: 1, unit: 'min', priceUsd: 0.004, estimate: false },
      { category: 'stt', quantity: 20, unit: 's', priceUsd: 0.0012, estimate: false },
    ]);
  });

  it('prices a Browser_Leg that rang but was never joined', async () => {
    const lines = await pricedCostLines(record(LINES.slice(0, 3)), LEGS, fake({ [OUT]: leg(OUT, 0.028, 95), [IN]: leg(IN, 0.017, 95), [BROWSER]: leg(BROWSER, 0, 0, 'no-answer') }));
    expect(lines?.at(-1)).toEqual({ category: 'twilio_browser_leg', quantity: 0, unit: 'min', priceUsd: 0, estimate: false });
  });

  it('prices a leg that was never made at nothing', async () => {
    const lines = await pricedCostLines(record(LINES.slice(0, 3)), { outbound: OUT, inbound: [], browser: [] }, fake({ [OUT]: leg(OUT, 0, 0, 'busy') }));
    expect(lines?.find((l) => l.category === 'twilio_demo_inbound')).toEqual({ ...estimate('twilio_demo_inbound', 0, 0), estimate: false });
  });
});

describe('watchPrice', () => {
  it('checks again until Twilio prices the call, then updates the record', async () => {
    const records = new MemoryCallRecords();
    const rec = record(LINES);
    records.write(rec);
    const timers: { run: () => void; ms: number }[] = [];
    const prices: Record<string, CallInfo> = { [OUT]: leg(OUT, null, 95), [IN]: leg(IN, 0.017, 95), [BROWSER]: leg(BROWSER, 0.004, 40) };
    const priced: number[] = [];
    watchPrice(rec, LEGS, {
      fetchLeg: fake(prices),
      update: (id, lines) => records.updateCostLines(id, lines),
      onPriced: (_id, usd) => priced.push(usd),
      setTimer: (run, ms) => timers.push({ run, ms }),
    });
    expect(timers.map((t) => t.ms)).toEqual([PRICE_FIRST_CHECK_MS]);
    timers.shift()?.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(records.get('call-1')?.costLines[0]?.estimate).toBe(true);
    expect(timers).toHaveLength(1);
    prices[OUT] = leg(OUT, 0.028, 95);
    timers.shift()?.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(records.get('call-1')?.costLines[0]).toEqual({ category: 'twilio_outbound', quantity: 2, unit: 'min', priceUsd: 0.028, estimate: false });
    expect(priced).toEqual([0.0622]);
    expect(timers).toHaveLength(0);
  });
});

describe('InboundLegs', () => {
  it("pairs a call with the demo helpline's leg answered nearest after it, once", () => {
    const legs = new InboundLegs();
    legs.note(sid('7'), 500); // before the call: someone else's
    legs.note(sid('8'), 4_000);
    legs.note(sid('9'), 90_000); // too late
    expect(legs.claim(1_000)).toEqual([sid('8')]);
    expect(legs.claim(1_000)).toEqual([]);
  });
});
