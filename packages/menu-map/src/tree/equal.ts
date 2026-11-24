// Tree_Equality (Req 9.4). Trees from emptyTree, merge and loadTree are in
// canonical order, so two of them meet Tree_Equality exactly when they are
// deep-equal.
import type { MenuTree } from '../types.ts';

// Deep comparison of plain data: strings, numbers, booleans, null, arrays and
// plain objects. Object key order does not matter. The nesting of a MenuTree
// is fixed by its type (tree, list, Node or Edge, labels or Action), so the
// recursion is shallow.
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item: unknown, i) => deepEqual(item, b[i]));
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const recordA = a as Readonly<Record<string, unknown>>;
  const recordB = b as Readonly<Record<string, unknown>>;
  return keysA.every((key) => Object.hasOwn(recordB, key) && deepEqual(recordA[key], recordB[key]));
}

export function treesEqual(a: MenuTree, b: MenuTree): boolean {
  return deepEqual(a, b);
}
