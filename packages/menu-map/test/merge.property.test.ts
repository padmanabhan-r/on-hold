// Merge properties (design.md, "Correctness Properties"). Each runs through
// checkProperty with the shared NUM_RUNS. To replay a failure:
// FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { treeAndPathArb, treeWithDivergingPathsArb } from './support/builders.ts';
import { checkProperty } from './support/check.ts';
import {
  divergingPathsMergeInEitherOrder,
  mergingTwiceChangesNothing,
  noKnownBranchIsLost,
  prefixThenWholeEndsWhereWholeEnds,
} from './support/predicates.ts';

describe('Merge properties', () => {
  // **Validates: Requirements 4.7**
  it('Feature: menu-map, Property 11: Merging the same path twice changes nothing', () => {
    checkProperty(fc.property(treeAndPathArb, ({ tree, path }) => mergingTwiceChangesNothing(tree, path)));
  });

  // **Validates: Requirements 4.8**
  it('Feature: menu-map, Property 12: No known branch is lost', () => {
    checkProperty(fc.property(treeAndPathArb, ({ tree, path }) => noKnownBranchIsLost(tree, path)));
  });

  // **Validates: Requirements 4.11**
  it('Feature: menu-map, Property 15: A prefix first, then the whole path, ends where the whole path ends', () => {
    // The prefix length is drawn as a plain number, so the path and the
    // prefix shrink apart.
    const cases = fc
      .tuple(treeAndPathArb, fc.nat({ max: 13 }))
      .map(([{ tree, path }, k]) => ({ tree, path, prefixLength: 1 + (k % path.steps.length) }));
    checkProperty(
      fc.property(cases, ({ tree, path, prefixLength }) => prefixThenWholeEndsWhereWholeEnds(tree, path, prefixLength)),
    );
  });

  // **Validates: Requirements 4.10**
  it('Feature: menu-map, Property 14: Diverging paths merge in either order', () => {
    checkProperty(
      fc.property(treeWithDivergingPathsArb, ({ tree, p, q }) => {
        const result = divergingPathsMergeInEitherOrder(tree, p, q);
        fc.pre(result !== null); // a merge reported a Limit: outside Req 4.10
        return result === true;
      }),
    );
  });
});
