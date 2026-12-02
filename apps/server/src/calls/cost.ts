// Cost_Lines for one call (call-engine Req 10.9; design.md, "Cost_Lines").
// Pure. Twilio's lines are estimates from list prices until its usage records
// price the call; the runner replaces them then. Prices are those design.md
// quotes, from https://www.twilio.com/en-us/voice/pricing/us,
// https://elevenlabs.io/pricing/api and
// https://platform.claude.com/docs/en/about-claude/pricing.
import { DEMO_COMPANY, type CallState, type CostLine } from './state.ts';

export const PRICES = {
  outboundPerMin: 0.014,
  streamPerMin: 0.0044,
  demoInboundPerMin: 0.0085,
  browserLegPerMin: 0.004,
  sttPerHour: 0.22,
  ttsPerThousandChars: 0.3, // an estimate: the plan's overage rate, not this account's bill
  fastInPerMTok: 2, // the Fast_Model runs on Sonnet 5.5 too (2 Dec 2026)
  fastOutPerMTok: 10,
  planningInPerMTok: 2,
  planningOutPerMTok: 10,
} as const;

// Twilio bills each leg by the started minute, a stream for at least one.
function minutes(fromMs: number | null, toMs: number | null): number {
  if (fromMs === null || toMs === null || toMs <= fromMs) return 0;
  return Math.ceil((toMs - fromMs) / 60_000);
}

function round(usd: number): number {
  return Math.round(usd * 1e6) / 1e6;
}

// Twilio's share of a call's Cost_Lines, priced or estimated (the daily dollar limit).
export function twilioUsd(lines: readonly CostLine[]): number {
  return round(lines.filter((l) => l.category.startsWith('twilio_')).reduce((sum, l) => sum + l.priceUsd, 0));
}

export function costLines(c: CallState): CostLine[] {
  const end = c.endedAtMs;
  const talk = minutes(c.answeredAtMs, end);
  const lines: CostLine[] = [
    { category: 'twilio_outbound', quantity: talk, unit: 'min', priceUsd: round(talk * PRICES.outboundPerMin), estimate: true },
    { category: 'twilio_stream', quantity: talk === 0 ? 0 : Math.max(1, talk), unit: 'min', priceUsd: round(Math.max(talk === 0 ? 0 : 1, talk) * PRICES.streamPerMin), estimate: true },
  ];
  if (c.companyId === DEMO_COMPANY) {
    lines.push({ category: 'twilio_demo_inbound', quantity: talk, unit: 'min', priceUsd: round(talk * PRICES.demoInboundPerMin), estimate: true });
  }
  const joined = minutes(c.joinedAtMs, end);
  // The user's own leg: the browser, or their phone at the outbound rate (a US
  // estimate; Twilio's price for another country replaces it).
  if (joined > 0 && c.joinBy === 'phone') {
    lines.push({ category: 'twilio_phone_leg', quantity: joined, unit: 'min', priceUsd: round(joined * PRICES.outboundPerMin), estimate: true });
  } else if (joined > 0) {
    lines.push({ category: 'twilio_browser_leg', quantity: joined, unit: 'min', priceUsd: round(joined * PRICES.browserLegPerMin), estimate: true });
  }
  const sttSeconds = (c.usage.sttFrames * 20) / 1000;
  lines.push(
    { category: 'stt', quantity: sttSeconds, unit: 's', priceUsd: round((sttSeconds / 3600) * PRICES.sttPerHour), estimate: false },
    { category: 'tts', quantity: c.usage.ttsChars, unit: 'chars', priceUsd: round((c.usage.ttsChars / 1000) * PRICES.ttsPerThousandChars), estimate: true },
    { category: 'fast_model_in', quantity: c.usage.fastIn, unit: 'tokens', priceUsd: round((c.usage.fastIn / 1e6) * PRICES.fastInPerMTok), estimate: false },
    { category: 'fast_model_out', quantity: c.usage.fastOut, unit: 'tokens', priceUsd: round((c.usage.fastOut / 1e6) * PRICES.fastOutPerMTok), estimate: false },
    { category: 'planning_model_in', quantity: c.usage.planningIn, unit: 'tokens', priceUsd: round((c.usage.planningIn / 1e6) * PRICES.planningInPerMTok), estimate: false },
    { category: 'planning_model_out', quantity: c.usage.planningOut, unit: 'tokens', priceUsd: round((c.usage.planningOut / 1e6) * PRICES.planningOutPerMTok), estimate: false },
  );
  return lines;
}
