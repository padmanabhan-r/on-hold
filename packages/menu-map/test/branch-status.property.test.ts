// Branch status properties (design.md, "Correctness Properties"). Each runs
// through checkProperty with the shared NUM_RUNS. To replay a failure:
// FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { newerCallArb, olderCallArb } from './support/builders.ts';
import { checkProperty } from './support/check.ts';
import { newerCallBranchesBecomeCurrent, olderCallNeverChangesCurrentBranch } from './support/predicates.ts';

describe('Branch status properties', () => {
  // **Validates: Requirements 5.7**
  it("Feature: menu-map, Property 18: A newer call's branches become current", () => {
    checkProperty(
      fc.property(newerCallArb, ({ tree, path }) => {
        fc.pre(path !== null); // the tree holds 2^53 − 1, so no call is newer
        const result = newerCallBranchesBecomeCurrent(tree, path);
        fc.pre(result !== null); // the merge reported a Limit: outside Req 5.7
        return result;
      }),
    );
  });

  // **Validates: Requirements 5.10**
  it('Feature: menu-map, Property 19: An older call never changes the current branch', () => {
    checkProperty(
      fc.property(olderCallArb, ({ tree, path }) => {
        fc.pre(path !== null); // the tree holds time 0, so no call is older
        const result = olderCallNeverChangesCurrentBranch(tree, path);
        fc.pre(result !== null); // the merge reported a Limit: outside Req 5.10
        return result;
      }),
    );
  });
});
