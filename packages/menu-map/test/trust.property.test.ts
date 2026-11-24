// Trust_Score properties (design.md, "Correctness Properties"). Each runs
// through checkProperty with the shared NUM_RUNS. To replay a failure:
// FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { trustTimesArb } from './support/builders.ts';
import { checkProperty } from './support/check.ts';
import { trustNeverRisesAsTimePasses } from './support/predicates.ts';

describe('Trust_Score properties', () => {
  // **Validates: Requirements 7.3**
  it('Feature: menu-map, Property 25: Trust never rises as time passes', () => {
    checkProperty(fc.property(trustTimesArb, ({ tree, goal, n1, n2 }) => trustNeverRisesAsTimePasses(tree, goal, n1, n2)));
  });
});
