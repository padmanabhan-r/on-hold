import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { replay } from './support/check.ts';

// Read before this file imports the setup module, so the value can only come
// from the Vitest setupFiles entry.
const numRunsFromSetupFile = fc.readConfigureGlobal().numRuns;
const { NUM_RUNS } = await import('./support/fast-check-setup.ts');

describe('shared fast-check settings', () => {
  it('sets the global numRuns to NUM_RUNS, at least 100, through setupFiles', () => {
    expect(NUM_RUNS).toBeGreaterThanOrEqual(100);
    expect(numRunsFromSetupFile).toBe(NUM_RUNS);
    expect(fc.readConfigureGlobal().numRuns).toBe(NUM_RUNS);
  });
});

describe('replay()', () => {
  it('returns the seed and path when both FC_SEED and FC_PATH are set', () => {
    expect(replay({ FC_SEED: '-1234567', FC_PATH: '3:1:0' })).toEqual({ seed: -1234567, path: '3:1:0' });
  });

  it('returns nothing when FC_SEED is missing', () => {
    expect(replay({ FC_PATH: '3:1:0' })).toBeUndefined();
    expect(replay({ FC_SEED: '', FC_PATH: '3:1:0' })).toBeUndefined();
  });

  it('returns nothing when FC_PATH is missing', () => {
    expect(replay({ FC_SEED: '42' })).toBeUndefined();
    expect(replay({ FC_SEED: '42', FC_PATH: '' })).toBeUndefined();
  });

  it('returns nothing when neither is set', () => {
    expect(replay({})).toBeUndefined();
  });

  it('refuses a seed that is not an integer', () => {
    expect(() => replay({ FC_SEED: 'abc', FC_PATH: '0' })).toThrow('FC_SEED must be an integer');
  });
});
