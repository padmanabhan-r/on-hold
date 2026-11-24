// Route_Finder properties (design.md, "Correctness Properties"). Each runs
// through checkProperty with the shared NUM_RUNS. To replay a failure:
// FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { treeGoalNowArb } from './support/builders.ts';
import { checkProperty } from './support/check.ts';
import { savedRouteExistsInTree } from './support/predicates.ts';

describe('Route_Finder properties', () => {
  // **Validates: Requirements 6.10**
  it('Feature: menu-map, Property 20: A saved route exists in the tree', () => {
    checkProperty(fc.property(treeGoalNowArb, ({ tree, goal, now }) => savedRouteExistsInTree(tree, goal, now)));
  });
});
