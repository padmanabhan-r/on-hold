// The spend gate (call-engine Req 12.6–12.8, tasks.md Notes). Before a run
// call is placed: the Twilio-priced cost of the run's calls so far, plus the
// Worst_Case_Cost for each placed call Twilio hasn't priced yet, plus the
// Worst_Case_Cost for the call about to be placed, must be at most the run's cap.
// Pure: the caller fetches each leg from Twilio by its SID first.

// $4.00 and 30 calls (owner: $1.00 and 10 calls at first, $3.00 on 2 Dec 2026 so
// test calls to real helplines can go on, $4.00 on 3 Dec 2026; a call ended at the
// hold costs about 5 cents).
export const RUN_CAP_USD = 4.0;
export const RUN_MAX_CALLS = 30;
// Worst_Case_Cost. design.md's Chosen values table gives $0.57 a call, while
// its note and tasks.md say $0.40; the gate uses the higher figure.
export const WORST_CASE_COST_USD = 0.57;
// Media Stream minutes are billed apart from the call's own price, at $0.004
// a started minute (US voice pricing), so they are added as an estimate.
// https://www.twilio.com/en-us/voice/pricing/us
export const STREAM_USD_PER_MINUTE = 0.004;

const FINAL = new Set(['completed', 'busy', 'failed', 'no-answer', 'canceled']);

export interface LegFacts {
  readonly status: string;
  readonly priceUsd: number | null; // null until Twilio prices the leg
  readonly durationSeconds: number;
}

export interface RunCallFacts {
  readonly id: string;
  readonly refused: boolean; // Twilio refused the create-call request: no call, no cost
  readonly outbound: LegFacts | null; // null when there is no SID or Twilio couldn't be read
  readonly inbound: readonly LegFacts[]; // the demo helpline's leg(s), found by SID
  // False for a call to a real company: there is no inbound leg to wait for.
  readonly expectsInbound?: boolean;
  // The owner's price for a call Twilio leaves unpriced (ledger `settled`).
  readonly settled?: { readonly usd: number; readonly reason: string };
}

export interface CallCost {
  readonly id: string;
  readonly usd: number;
  readonly priced: boolean;
  readonly note: string;
}

export function callCost(call: RunCallFacts): CallCost {
  const worst = (note: string): CallCost => ({ id: call.id, usd: WORST_CASE_COST_USD, priced: false, note });
  if (call.refused) return { id: call.id, usd: 0, priced: true, note: 'refused by Twilio, not placed' };
  const out = call.outbound;
  if (out === null) return worst('no Twilio record yet');
  if (!FINAL.has(out.status)) return worst(`still ${out.status}`);
  if (out.priceUsd === null) {
    // Only a call that never connected may be settled; anything Twilio is still pricing counts at its worst case.
    if (call.settled !== undefined && out.status !== 'completed' && out.durationSeconds === 0) {
      return { id: call.id, usd: call.settled.usd, priced: true, note: `${out.status}, 0 s, settled by the owner: ${call.settled.reason}` };
    }
    return worst('outbound leg not priced yet');
  }
  if (out.status !== 'completed') {
    // Never answered, so no inbound leg and no stream.
    return { id: call.id, usd: out.priceUsd, priced: true, note: `${out.status}, outbound leg priced` };
  }
  if (call.expectsInbound === false) {
    const streamUsd = Math.ceil(out.durationSeconds / 60) * STREAM_USD_PER_MINUTE;
    return { id: call.id, usd: out.priceUsd + streamUsd, priced: true, note: `outbound ${usd(out.priceUsd)} + stream ${usd(streamUsd)} (a real company's line; stream is an estimate)` };
  }
  if (call.inbound.length === 0) return worst('inbound leg not found yet');
  if (call.inbound.some((leg) => leg.priceUsd === null)) return worst('inbound leg not priced yet');
  const inboundUsd = call.inbound.reduce((sum, leg) => sum + (leg.priceUsd ?? 0), 0);
  const streamUsd = Math.ceil(out.durationSeconds / 60) * STREAM_USD_PER_MINUTE;
  return {
    id: call.id,
    usd: out.priceUsd + inboundUsd + streamUsd,
    priced: true,
    note: `outbound ${usd(out.priceUsd)} + inbound ${usd(inboundUsd)} + stream ${usd(streamUsd)} (stream is an estimate)`,
  };
}

export interface GateResult {
  readonly allowed: boolean;
  readonly totalUsd: number; // so far, plus this call at its worst case
  readonly parts: readonly CallCost[];
  readonly reason: string;
}

export function spendGate(calls: readonly RunCallFacts[], opts: { scriptCalls: number; scriptLimit: number }): GateResult {
  const parts = calls.map(callCost);
  const soFar = parts.reduce((sum, p) => sum + p.usd, 0);
  // Rounded to a hundredth of a cent so float error can't tip the comparison.
  const totalUsd = Math.round((soFar + WORST_CASE_COST_USD) * 10_000) / 10_000;
  const placed = calls.filter((c) => !c.refused).length;
  let reason = '';
  if (placed >= RUN_MAX_CALLS) reason = `the run has placed ${placed} of its ${RUN_MAX_CALLS} calls`;
  else if (opts.scriptCalls >= opts.scriptLimit) reason = `this script has placed ${opts.scriptCalls} of its ${opts.scriptLimit} calls`;
  else if (totalUsd > RUN_CAP_USD) reason = `the total ${usd(totalUsd)} would pass the run's cap of ${usd(RUN_CAP_USD)}`;
  return { allowed: reason === '', totalUsd, parts, reason: reason === '' ? `total ${usd(totalUsd)} is within ${usd(RUN_CAP_USD)}` : reason };
}

export function usd(value: number): string {
  return `$${value.toFixed(4)}`;
}
