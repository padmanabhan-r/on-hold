// Named predicates of the menu-map properties. A property and its regression
// tests (test/regressions/) call the same predicate, so they check the same
// condition (Req 16.3). Each returns true when the property holds.
import { sameText } from '../../src/index.ts';
import { digitSequence } from './digit-sequence.ts';

// Property 4: The Text_Matcher is symmetric (Req 3.3).
export function textMatcherIsSymmetric(a: string, b: string): boolean {
  return sameText(a, b) === sameText(b, a);
}

// Property 8: Different digit sequences never match (Req 3.11).
export function differentDigitSequencesNeverMatch(a: string, b: string): boolean {
  return digitSequence(a) === digitSequence(b) || !sameText(a, b);
}

// Property 10: The Text_Matcher is transitive (Req 3.15).
export function textMatcherIsTransitive(a: string, b: string, c: string): boolean {
  return !(sameText(a, b) && sameText(b, c)) || sameText(a, c);
}

// Property 40: Allowed differences are judged the same (Req 3.2, 3.16, 3.17,
// 3.18). `b` is a variant of `a` made by variantArb.
export function allowedDifferencesJudgedSame(a: string, b: string): boolean {
  return sameText(a, b);
}
