// The Trust_Score (Req 7; design.md, "Trust_Score"):
//   age   = max(0, now − lastConfirmed)
//   trust = c × (H / (H + age)),  H = TRUST_HALF_AGE_MS (30 days)
// c is the lowest Confidence among the route's Nodes. Each step is one IEEE
// 754 operation, each correctly rounded and so monotone in its inputs, which
// keeps Req 7.3 and 7.4 exact in floating point.
import { TRUST_HALF_AGE_MS } from './limits.ts';
import type { TimeValue } from './types.ts';

export function trustScore(lastConfirmed: TimeValue, lowestConfidence: number, now: TimeValue): number {
  const age = Math.max(0, now - lastConfirmed); // Req 7.6: a "now" before Last_Confirmed counts as equal
  const score = lowestConfidence * (TRUST_HALF_AGE_MS / (TRUST_HALF_AGE_MS + age));
  return score === 0 ? 0 : score; // never -0
}
