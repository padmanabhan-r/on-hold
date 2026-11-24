import { describe, expect, it } from 'vitest';
import { trustScore } from '../src/trust.ts';

// design.md, "Trust_Score", worked examples.
describe('trustScore', () => {
  it('scores a route confirmed an hour ago with Confidence 0.95 as 0.9487', () => {
    expect(trustScore(1_000, 0.95, 1_000 + 3_600_000).toFixed(4)).toBe('0.9487');
  });

  it('scores a route confirmed 120 days ago with Confidence 0.5 as 0.1000', () => {
    expect(trustScore(1_000, 0.5, 1_000 + 10_368_000_000).toFixed(4)).toBe('0.1000');
  });
});
