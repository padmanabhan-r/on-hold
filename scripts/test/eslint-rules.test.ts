// Checks that the core purity and property-test rules in eslint.config.js fire
// where they should and stay quiet on clean code (Req 12.3, 12.4, 12.6, 13.11).
// lintText needs no file on disk; the path only selects the config blocks.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

interface Report {
  readonly line: number;
  readonly ruleId: string | null;
}

async function lint(code: string, filePath: string): Promise<Report[]> {
  const [result] = await eslint.lintText(code, { filePath });
  if (result === undefined) throw new Error('ESLint returned no result');
  return result.messages.map(({ line, ruleId }) => ({ line, ruleId }));
}

describe('menu-map purity rules', () => {
  const srcFile = 'packages/menu-map/src/lint-sample.ts';

  it('reports each banned use once, on its line, by the expected rule', async () => {
    const code = [
      'export const a = Date.now();', // 1
      'export const b = Math.random();', // 2
      'export const c = globalThis.fetch;', // 3
      'export const d = process.env;', // 4
      'export const e = new Date();', // 5
    ].join('\n');

    expect(await lint(code, srcFile)).toEqual([
      { line: 1, ruleId: 'no-restricted-properties' },
      { line: 2, ruleId: 'no-restricted-properties' },
      { line: 3, ruleId: 'no-restricted-properties' },
      { line: 4, ruleId: 'no-restricted-globals' },
      { line: 5, ruleId: 'no-restricted-syntax' },
    ]);
  });

  it('reports nothing for clean code that calls new Date(t)', async () => {
    const code = [
      'export function isoTime(t: number): string {',
      '  return new Date(t).toISOString();',
      '}',
    ].join('\n');

    expect(await lint(code, srcFile)).toEqual([]);
  });
});

describe('menu-map property-test rule', () => {
  it('reports a numRuns key and a direct fc.assert call in a property test', async () => {
    const code = [
      "import fc from 'fast-check';", // 1
      'fc.assert(fc.property(fc.nat(), () => true), { numRuns: 5 });', // 2
    ].join('\n');

    const reports = await lint(code, 'packages/menu-map/test/lint-sample.property.test.ts');
    expect(reports).toHaveLength(2);
    expect(reports.every((r) => r.line === 2 && r.ruleId === 'no-restricted-syntax')).toBe(true);
  });
});
