// One saved sample per released Schema_Version, and the tree it must load as
// (Req 10.10, 10.11).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { branchStatus, loadTree, treesEqual } from '../src/index.ts';
import { expectedSchemaV1Tree } from './samples/schema-v1.expected.ts';

function sample(name: string): string {
  return readFileSync(new URL(`samples/${name}`, import.meta.url), 'utf8');
}

describe('saved samples', () => {
  it('schema-v1.json loads with no Load_Error into the expected tree', () => {
    const result = loadTree(sample('schema-v1.json'));
    if (!result.ok) throw new Error(`load failed: ${JSON.stringify(result.error)}`);
    expect(treesEqual(result.value, expectedSchemaV1Tree)).toBe(true);
    expect(result.value).toEqual(expectedSchemaV1Tree);
  });

  it('schema-v1.json holds the Superseded_Branch it is meant to cover', () => {
    const result = loadTree(sample('schema-v1.json'));
    if (!result.ok) throw new Error(`load failed: ${JSON.stringify(result.error)}`);
    const status = branchStatus(result.value, 'b3aea784903fd9b1500ea8fba9c6afe4');
    expect(status.ok && status.value.status).toBe('superseded');
  });
});
