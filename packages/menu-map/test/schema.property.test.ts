// Saving and loading properties (design.md, "Correctness Properties"). Each
// runs through checkProperty with the shared NUM_RUNS. To replay a failure:
// FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { companyIdArb } from './support/arbitraries.ts';
import { anyTreeArb, limitRunArb, startTree } from './support/builders.ts';
import { checkProperty } from './support/check.ts';
import { limitsHoldAfterMerges, saveThenLoadGivesSameTree } from './support/predicates.ts';

describe('Saving and loading properties', () => {
  // **Validates: Requirements 9.5**
  it('Feature: menu-map, Property 32: Save then load gives the same tree', () => {
    // anyTreeArb covers supersededTreeArb, every Outcome_Kind and Action kind
    // (heardArb, actionArb), anyTextArb and maxTextArb texts and labels, and
    // the trees of the five limit builders; the empty tree is added here.
    const trees = fc.oneof(
      { weight: 1, arbitrary: companyIdArb.map(startTree) },
      { weight: 6, arbitrary: anyTreeArb },
    );
    checkProperty(fc.property(trees, (tree) => saveThenLoadGivesSameTree(tree)));
  });

  // **Validates: Requirements 11.6**
  it('Feature: menu-map, Property 36: Limits hold after any run of merges', () => {
    checkProperty(fc.property(limitRunArb, ({ tree, paths }) => limitsHoldAfterMerges(tree, paths)));
  });
});
