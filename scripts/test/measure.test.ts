// scripts/measure.ts reads the figures runs.md records by the phrases its
// entries use, and writes "not measured yet" for any it can't find.
import { describe, expect, it } from 'vitest';
import { readRuns } from '../measure.ts';

describe('reading runs.md', () => {
  it('takes the latest call count and the latest priced total', () => {
    const text = [
      '- **Real_Call_Run so far:** 2 of 10 calls, $0.1060 of the $1.00 cap.',
      '- **Real_Call_Run so far:** 3 of 10 calls, $0.1590 of the $1.00 cap.',
      '- **Real_Call_Run so far:** 4 of 10 calls.',
    ].join('\n');
    expect(readRuns(text)).toEqual({ callsPlaced: 4, pricedCalls: 3, pricedUsd: 0.159 });
  });

  it('leaves out what runs.md does not hold', () => {
    expect(readRuns('# Runs\n')).toEqual({ callsPlaced: null, pricedCalls: null, pricedUsd: null });
  });
});
