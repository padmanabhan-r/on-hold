// The Real_Call_Run's spend gate arithmetic (call-engine Req 12.6–12.8).
import { describe, expect, it } from 'vitest';
import { pairInboundLegs, type LedgerCall } from '../src/real-call-run/ledger.ts';
import {
  callCost,
  RUN_CAP_USD,
  spendGate,
  STREAM_USD_PER_MINUTE,
  WORST_CASE_COST_USD,
  type RunCallFacts,
} from '../src/real-call-run/spend-gate.ts';

const leg = (priceUsd: number | null, status = 'completed', durationSeconds = 90) => ({ status, priceUsd, durationSeconds });
const priced = (id: string, out: number, inbound: number): RunCallFacts => ({
  id,
  refused: false,
  outbound: leg(out),
  inbound: [leg(inbound)],
});
const gate = (calls: RunCallFacts[], scriptCalls = 0) => spendGate(calls, { scriptCalls, scriptLimit: 3 });

describe('spend gate', () => {
  it('allows the first call: only its own worst case counts', () => {
    const result = gate([]);
    expect(result.allowed).toBe(true);
    expect(result.totalUsd).toBe(WORST_CASE_COST_USD);
  });

  it('adds both priced legs and the stream estimate of each finished call', () => {
    const cost = callCost(priced('a', 0.028, 0.017));
    expect(cost.priced).toBe(true);
    expect(cost.usd).toBeCloseTo(0.028 + 0.017 + 2 * STREAM_USD_PER_MINUTE, 10);
    expect(gate([priced('a', 0.028, 0.017)]).totalUsd).toBeCloseTo(0.028 + 0.017 + 0.008 + WORST_CASE_COST_USD, 4);
  });

  it('counts a placed call at its worst case until Twilio prices every leg', () => {
    for (const facts of [
      { id: 'a', refused: false, outbound: null, inbound: [] },
      { id: 'a', refused: false, outbound: leg(null, 'in-progress'), inbound: [] },
      { id: 'a', refused: false, outbound: leg(null), inbound: [leg(0.01)] },
      { id: 'a', refused: false, outbound: leg(0.02), inbound: [] },
      { id: 'a', refused: false, outbound: leg(0.02), inbound: [leg(null)] },
    ] satisfies RunCallFacts[]) {
      expect(callCost(facts)).toMatchObject({ usd: WORST_CASE_COST_USD, priced: false });
    }
  });

  it('stops when the total would pass the cap, and reports it', () => {
    // One unpriced call (worst case) plus this one at its worst case.
    const result = gate([{ id: 'a', refused: false, outbound: leg(null), inbound: [] }]);
    expect(result.totalUsd).toBeCloseTo(2 * WORST_CASE_COST_USD, 4);
    expect(result.allowed).toBe(2 * WORST_CASE_COST_USD <= RUN_CAP_USD);
    expect(result.reason).toMatch(result.allowed ? /within/ : /would pass the run's cap of \$3\.0000/);
  });

  it('allows a call that lands exactly on the cap and refuses one a cent over', () => {
    const rest = RUN_CAP_USD - WORST_CASE_COST_USD;
    const exact = { id: 'a', refused: false, outbound: leg(rest, 'busy'), inbound: [] };
    expect(gate([exact]).allowed).toBe(true);
    expect(gate([{ ...exact, outbound: leg(rest + 0.01, 'busy') }]).allowed).toBe(false);
  });

  it("prices a real company's call by its outbound leg and stream, with no inbound leg to wait for", () => {
    const real: RunCallFacts = { id: 'r', refused: false, outbound: leg(0.028, 'completed', 71), inbound: [], expectsInbound: false };
    expect(callCost(real)).toMatchObject({ usd: 0.028 + 2 * 0.004, priced: true });
    // A demo call still waits for its inbound leg.
    expect(callCost({ ...real, expectsInbound: true })).toMatchObject({ usd: WORST_CASE_COST_USD, priced: false });
  });

  it('counts a call Twilio refused as nothing, and an unanswered one at its outbound price', () => {
    expect(callCost({ id: 'a', refused: true, outbound: null, inbound: [] }).usd).toBe(0);
    expect(callCost({ id: 'a', refused: false, outbound: leg(0, 'no-answer', 0), inbound: [] })).toMatchObject({ usd: 0, priced: true });
  });

  it("counts a never-connected call at the owner's settled price, and nothing else that way", () => {
    const settled = { usd: 0, reason: 'busy, never connected' };
    const busy: RunCallFacts = { id: 'b', refused: false, outbound: leg(null, 'busy', 0), inbound: [], settled };
    expect(callCost(busy)).toMatchObject({ usd: 0, priced: true });
    // A settled price never stands in for a call that connected or is still running.
    const answered: RunCallFacts = { id: 'c', refused: false, outbound: leg(null, 'completed', 60), inbound: [], settled };
    expect(callCost(answered)).toMatchObject({ usd: WORST_CASE_COST_USD, priced: false });
    const ringing: RunCallFacts = { id: 'd', refused: false, outbound: leg(null, 'ringing', 0), inbound: [], settled };
    expect(callCost(ringing)).toMatchObject({ usd: WORST_CASE_COST_USD, priced: false });
    // Without the owner's settlement the busy call still counts at its worst case.
    const { settled: _owner, ...unsettled } = busy;
    expect(callCost(unsettled)).toMatchObject({ usd: WORST_CASE_COST_USD, priced: false });
  });

  it('stops at the script limit and at the run limit of 30 calls', () => {
    expect(gate([], 3)).toMatchObject({ allowed: false, reason: 'this script has placed 3 of its 3 calls' });
    const all = Array.from({ length: 30 }, (_, i) => ({ id: String(i), refused: false, outbound: leg(0, 'no-answer', 0), inbound: [] }));
    expect(gate(all)).toMatchObject({ allowed: false, reason: 'the run has placed 30 of its 30 calls' });
  });

  it('pairs each inbound leg with the latest run call placed before it', () => {
    const calls: LedgerCall[] = [
      { id: 'one', script: 'call-demo', placedAtMs: 1000, sid: null, refused: false },
      { id: 'two', script: 'call-demo', placedAtMs: 500_000, sid: null, refused: false },
    ];
    const pairs = pairInboundLegs(calls, [
      { sid: 'CA1', atMs: 4000 },
      { sid: 'CA2', atMs: 505_000 },
      { sid: 'CA3', atMs: 900_000 }, // more than 5 minutes after the last call
    ]);
    expect(Object.fromEntries(pairs)).toEqual({ one: ['CA1'], two: ['CA2'] });
  });
});
