// Pricing a Call_Record from what Twilio billed (call-engine Req 10.9). Until
// Twilio prices a call's legs, its Twilio Cost_Lines are list-price estimates
// (cost.ts). Twilio prices each leg on its Call resource, often an hour or
// more after the call, so the record is checked again until every leg has a
// price, then its Twilio lines are replaced with the billed values.
//
// Legs, each read by its own SID (never by listing calls or numbers):
// - the Live_Call's own outbound leg;
// - for the demo helpline, its inbound leg of the same call, found by time:
//   the demo helpline notes each call it answers from the Assistant_Line;
// - every Browser_Leg or phone ring the call made, from its status callbacks.
// The Media Stream has no price on the Call resource (Twilio bills stream
// minutes only in its account-wide usage totals), so that line stays an
// estimate and says so.
import type { CallInfo } from '../providers/twilio.ts';
import type { CallRecord, CostLine } from './state.ts';

export interface CallLegs {
  readonly outbound: string | null;
  readonly inbound: readonly string[];
  readonly browser: readonly string[];
}

export type FetchLeg = (sid: string) => Promise<CallInfo | null>;

const FINAL = new Set(['completed', 'busy', 'failed', 'no-answer', 'canceled']);

function round(usd: number): number {
  return Math.round(usd * 1e6) / 1e6;
}

// One priced line for a set of legs, or null while any of them is unpriced.
async function pricedLine(category: string, sids: readonly string[], fetchLeg: FetchLeg): Promise<CostLine | null> {
  let minutes = 0;
  let usd = 0;
  for (const sid of sids) {
    const leg = await fetchLeg(sid);
    if (leg === null || !FINAL.has(leg.status) || leg.priceUsd === null) return null;
    minutes += Math.ceil(leg.durationSeconds / 60);
    usd += leg.priceUsd;
  }
  return { category, quantity: minutes, unit: 'min', priceUsd: round(usd), estimate: false };
}

// The record's Cost_Lines with every Twilio leg line priced, or null while
// Twilio has not priced them all yet.
export async function pricedCostLines(record: CallRecord, legs: CallLegs, fetchLeg: FetchLeg): Promise<CostLine[] | null> {
  const lines: CostLine[] = [];
  for (const line of record.costLines) {
    let sids: readonly string[] | null = null;
    if (line.category === 'twilio_outbound') sids = legs.outbound === null ? [] : [legs.outbound];
    else if (line.category === 'twilio_demo_inbound') sids = legs.inbound;
    else if (line.category === 'twilio_browser_leg' || line.category === 'twilio_phone_leg') sids = legs.browser;
    if (sids === null || !line.estimate) {
      lines.push(line);
      continue;
    }
    if (sids.length === 0) {
      // The leg was never made (the call wasn't answered, or nobody joined): Twilio bills nothing for it.
      lines.push({ ...line, quantity: 0, priceUsd: 0, estimate: false });
      continue;
    }
    const priced = await pricedLine(line.category, sids, fetchLeg);
    if (priced === null) return null;
    lines.push(priced);
  }
  // A Browser_Leg that rang but was never joined has no estimate line; add its price.
  if (legs.browser.length > 0 && !record.costLines.some((l) => l.category === 'twilio_browser_leg' || l.category === 'twilio_phone_leg')) {
    const priced = await pricedLine('twilio_browser_leg', legs.browser, fetchLeg);
    if (priced === null) return null;
    lines.push(priced);
  }
  return lines;
}

// The demo helpline's inbound legs from the Assistant_Line, as it answers
// them, paired to a Live_Call by time: the one answered nearest after the
// call's create-call request, within a minute, and not paired before.
export class InboundLegs {
  private readonly legs: { sid: string; atMs: number; claimed: boolean }[] = [];

  note(sid: string, atMs: number): void {
    if (/^CA[0-9a-f]{32}$/.test(sid)) this.legs.push({ sid, atMs, claimed: false });
    // Keep a day of legs at most.
    while (this.legs.length > 0 && (this.legs[0]?.atMs ?? atMs) < atMs - 24 * 60 * 60 * 1000) this.legs.shift();
  }

  claim(createdAtMs: number): string[] {
    const leg = this.legs
      .filter((l) => !l.claimed && l.atMs >= createdAtMs && l.atMs - createdAtMs <= 60_000)
      .sort((a, b) => a.atMs - b.atMs)[0];
    if (leg === undefined) return [];
    leg.claimed = true;
    return [leg.sid];
  }
}

export interface PricerDeps {
  readonly fetchLeg: FetchLeg;
  readonly update: (callId: string, costLines: readonly CostLine[]) => void;
  readonly onPriced?: (callId: string, totalUsd: number) => void;
  readonly setTimer?: (run: () => void, ms: number) => void;
}

// First check 5 minutes after the call, then every 15 minutes, for 4 hours.
export const PRICE_FIRST_CHECK_MS = 5 * 60_000;
export const PRICE_CHECK_EVERY_MS = 15 * 60_000;
export const PRICE_GIVE_UP_MS = 4 * 60 * 60_000;

export function watchPrice(record: CallRecord, legs: CallLegs, deps: PricerDeps): void {
  const setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms).unref());
  let waited = 0;
  const check = (): void => {
    pricedCostLines(record, legs, deps.fetchLeg)
      .then((lines) => {
        if (lines !== null) {
          deps.update(record.callId, lines);
          deps.onPriced?.(record.callId, round(lines.filter((l) => l.category.startsWith('twilio_')).reduce((s, l) => s + l.priceUsd, 0)));
          return;
        }
        waited += PRICE_CHECK_EVERY_MS;
        if (waited <= PRICE_GIVE_UP_MS) setTimer(check, PRICE_CHECK_EVERY_MS);
      })
      .catch(() => {
        waited += PRICE_CHECK_EVERY_MS;
        if (waited <= PRICE_GIVE_UP_MS) setTimer(check, PRICE_CHECK_EVERY_MS);
      });
  };
  setTimer(check, PRICE_FIRST_CHECK_MS);
}
