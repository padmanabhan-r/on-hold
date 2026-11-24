// Text_Matcher properties (design.md, "Correctness Properties"). Each runs
// through checkProperty with the shared NUM_RUNS. To replay a failure:
// FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  anyTextArb,
  applyVariant,
  menuTextArb,
  numberMenuTextArb,
  textArb,
  variantPlanArb,
  withDigitEditArb,
  withVariantArb,
} from './support/arbitraries.ts';
import { checkProperty } from './support/check.ts';
import { digitSequence } from './support/digit-sequence.ts';
import {
  allowedDifferencesJudgedSame,
  differentDigitSequencesNeverMatch,
  textMatcherIsSymmetric,
  textMatcherIsTransitive,
} from './support/predicates.ts';

describe('Text_Matcher properties', () => {
  // **Validates: Requirements 3.3**
  it('Feature: menu-map, Property 4: The Text_Matcher is symmetric', () => {
    const pairs = fc.oneof(fc.tuple(textArb, textArb), withVariantArb(textArb));
    checkProperty(fc.property(pairs, ([a, b]) => textMatcherIsSymmetric(a, b)));
  });

  // **Validates: Requirements 3.11**
  it('Feature: menu-map, Property 8: Different digit sequences never match', () => {
    const edited = withDigitEditArb(fc.oneof(numberMenuTextArb, anyTextArb));
    const pairs = fc.oneof(
      { weight: 4, arbitrary: edited },
      { weight: 1, arbitrary: fc.tuple(numberMenuTextArb, numberMenuTextArb) },
    );
    checkProperty(
      fc.property(pairs, ([a, b]) => {
        fc.pre(digitSequence(a) !== digitSequence(b));
        return differentDigitSequencesNeverMatch(a, b);
      }),
    );
  });

  // **Validates: Requirements 3.15**
  it('Feature: menu-map, Property 10: The Text_Matcher is transitive', () => {
    // a, b a variant of a, c a variant of b; and unrelated triples.
    const chained = fc.tuple(textArb, variantPlanArb, variantPlanArb).map(([a, first, second]) => {
      const b = applyVariant(a, first);
      return [a, b, applyVariant(b, second)] as const;
    });
    const triples = fc.oneof(chained, fc.tuple(textArb, textArb, textArb));
    checkProperty(fc.property(triples, ([a, b, c]) => textMatcherIsTransitive(a, b, c)));
  });

  // **Validates: Requirements 3.2, 3.16, 3.17, 3.18**
  it('Feature: menu-map, Property 40: Allowed differences are judged the same', () => {
    const pairs = withVariantArb(fc.oneof(menuTextArb, anyTextArb));
    checkProperty(fc.property(pairs, ([a, b]) => allowedDifferencesJudgedSame(a, b)));
  });
});
