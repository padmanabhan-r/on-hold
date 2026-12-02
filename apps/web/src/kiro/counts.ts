// The Kiro counts this build was made with, and a spec's own numbers.
import counts from 'virtual:kiro-counts';
import type { KiroPageCounts, KiroSpecCount } from './kiro-types.ts';

export type { KiroPageCounts, KiroSpecCount } from './kiro-types.ts';

export const KIRO_COUNTS: KiroPageCounts = counts;

// A spec by its folder name; a spec that isn't there counts as nothing.
export function specCount(all: KiroPageCounts, name: string): KiroSpecCount {
  return all.specs.find((spec) => spec.name === name) ?? { name, requirements: 0, acceptanceCriteria: 0, properties: 0 };
}
