// Hand-run, never in CI: reads what Twilio billed for each call in the run
// ledger, one call at a time by its SID, and prints each leg and the run's
// total against its cap (RUN_CAP_USD). It places nothing and changes nothing.
//
//   node apps/server/scripts/price-run.ts
//
// Only the SIDs in the git-ignored run ledger (apps/server/.run/) are read:
// the assistant line's outbound leg and the demo helpline's inbound leg of
// each call. It never lists numbers or calls. The Media Stream has no price
// on the Call resource, so it is shown as an estimate.
import { ConfigError, loadEnvFile, loadTwilioReadConfig } from '../src/config.ts';
import { maskPhoneNumbers } from '../src/log.ts';
import { twilioApis, type CallApi } from '../src/providers/twilio.ts';
import { pairInboundLegs, readInboundLegs, readLedger } from '../src/real-call-run/ledger.ts';
import { callCost, RUN_CAP_USD, usd, type LegFacts } from '../src/real-call-run/spend-gate.ts';

async function leg(api: CallApi, sid: string): Promise<LegFacts | null> {
  try {
    const call = await api.fetchCall(sid);
    return { status: call.status, priceUsd: call.priceUsd, durationSeconds: call.durationSeconds };
  } catch {
    return null;
  }
}

function describe(name: string, facts: LegFacts | null): string {
  if (facts === null) return `${name}: not readable from Twilio`;
  const price = facts.priceUsd === null ? 'not priced yet' : usd(facts.priceUsd);
  return `${name}: ${facts.status}, ${facts.durationSeconds} s, ${price}`;
}

async function main(): Promise<number> {
  loadEnvFile();
  const config = loadTwilioReadConfig();
  const api = twilioApis(config.twilioAccountSid, config.twilioAuthToken);
  const ledger = readLedger();
  const inbound = pairInboundLegs(ledger.calls, readInboundLegs());
  let total = 0;
  for (const call of ledger.calls) {
    console.log(`${new Date(call.placedAtMs).toISOString()} ${call.script} ${call.sid ?? '(no SID)'}`);
    const outbound = call.sid === null ? null : await leg(api, call.sid);
    console.log(`  ${describe('outbound', outbound)}`);
    const legs: LegFacts[] = [];
    for (const sid of inbound.get(call.id) ?? []) {
      const found = await leg(api, sid);
      console.log(`  ${describe(`inbound ${sid}`, found)}`);
      if (found !== null) legs.push(found);
    }
    const cost = callCost({ id: call.id, refused: call.refused, outbound, inbound: legs, expectsInbound: call.toDemo !== false, ...(call.settled === undefined ? {} : { settled: call.settled }) });
    total += cost.usd;
    console.log(`  cost ${usd(cost.usd)}${cost.priced ? '' : ' (worst case, not priced yet)'}: ${cost.note}`);
  }
  console.log(`Run total ${usd(total)} of the ${usd(RUN_CAP_USD)} cap, over ${ledger.calls.length} call(s).`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : maskPhoneNumbers(`price-run failed: ${String(error)}`));
  process.exitCode = 1;
}
