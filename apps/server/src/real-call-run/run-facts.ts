// What Twilio billed for each call in the run ledger, read one call at a time
// by its SID (never by listing calls or numbers), for the spend gate.
import type { CallApi } from '../providers/twilio.ts';
import { pairInboundLegs, readInboundLegs, type LedgerCall } from './ledger.ts';
import type { LegFacts, RunCallFacts } from './spend-gate.ts';

export async function legFacts(api: CallApi, sid: string): Promise<LegFacts | null> {
  try {
    const call = await api.fetchCall(sid);
    return { status: call.status, priceUsd: call.priceUsd, durationSeconds: call.durationSeconds };
  } catch {
    return null;
  }
}

export async function runFacts(api: CallApi, calls: readonly LedgerCall[], inboundFile?: string): Promise<RunCallFacts[]> {
  const inbound = pairInboundLegs(calls, readInboundLegs(inboundFile));
  const facts: RunCallFacts[] = [];
  for (const call of calls) {
    const legs: LegFacts[] = [];
    for (const sid of inbound.get(call.id) ?? []) {
      const found = await legFacts(api, sid);
      if (found !== null) legs.push(found);
    }
    facts.push({
      id: call.id,
      refused: call.refused,
      outbound: call.sid === null ? null : await legFacts(api, call.sid),
      inbound: legs,
      expectsInbound: call.toDemo !== false,
      ...(call.settled === undefined ? {} : { settled: call.settled }),
    });
  }
  return facts;
}
