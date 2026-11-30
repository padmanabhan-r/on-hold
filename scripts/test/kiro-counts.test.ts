// scripts/kiro-counts.ts against a small repository built here, where every
// count is known, and against this repository.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { countKiro, formatCounts } from '../kiro-counts.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const FILES: Record<string, string> = {
  '.kiro/specs/alpha/.config.kiro': '{"specId": "x", "workflowType": "requirements-first", "specType": "feature"}',
  '.kiro/specs/alpha/requirements.md': [
    '# Requirements',
    '### Requirement 1: One',
    '#### Acceptance Criteria',
    '1. WHEN a THEN b.',
    '2. WHEN c THEN d.',
    '### Requirement 2: Two',
    '#### Acceptance Criteria',
    '1. WHEN e THEN f.',
    '## Notes',
    '1. Not a criterion.',
  ].join('\n'),
  '.kiro/specs/alpha/design.md': ['## Correctness Properties', '### Property 1: A', '### Property 2: B', '### Property tests', '**Property 3: not a heading**'].join('\n'),
  '.kiro/specs/beta/.config.kiro': '{"specId": "y", "workflowType": "requirements-first", "specType": "bugfix"}',
  '.kiro/specs/beta/bugfix.md': ['### Requirement 1: Fix', '#### Acceptance Criteria', '1. WHEN g THEN h.'].join('\n'),
  '.kiro/hooks/one.json': '{"version":"v1","hooks":[{"name":"a","trigger":"Stop","action":{"type":"command","command":"true"}}]}',
  '.kiro/hooks/two.json': '{"version":"v1","hooks":[{"name":"b","trigger":"PreToolUse","action":{"type":"command","command":"true"}}]}',
  '.kiro/hooks/three.json': '{"version":"v1","hooks":[{"name":"c","trigger":"Stop","action":{"type":"command","command":"true"}}]}',
  '.kiro/hooks/one.sh': 'true\n',
  '.kiro/steering/a.md': '# A',
  '.kiro/steering/b.md': '# B',
  '.kiro/agents/reviewer.md': '---\nname: reviewer\n---\n',
  '.kiro/settings/mcp.json': '{"mcpServers":{"zeta":{"command":"node"},"eta":{"command":"node"}}}',
  'powers/maps/plugin.json': '{"name":"maps"}',
  'powers/notes/README.md': 'not a power: no plugin.json',
  'packages/x/test/a.test.ts': "it('one', () => {});\ntest.each([1, 2])('two %s', () => {});\nsubmit(1);\ndescribe('d', () => { it('three', () => {}); });\n",
  'packages/x/test/b.property.test.ts': "it('p', () => {});\n",
  'apps/server/test/replay/c.replay.test.ts': "it('r', () => {});\n",
  'apps/android/app/src/test/kotlin/FooTest.kt': 'class FooTest {\n  @Test fun a() {}\n  @Test fun b() {}\n}\n',
  'apps/android/app/src/test/kotlin/Helper.kt': 'object Helper\n',
  'spikes/2026-11-23-x/old.test.ts': "it('spike', () => {});\n",
  '.kiro/ledger/hooks.jsonl': [
    '{"time":"2026-11-30T10:00:00.000Z","hook":"one","trigger":"Stop","outcome":"pass","files":0}',
    '{"time":"2026-11-30T10:00:01.000Z","hook":"one","trigger":"Stop","outcome":"finding","files":2}',
    '{"time":"2026-11-30T10:00:02.000Z","hook":"commit-guard","trigger":"PreToolUse","outcome":"blocked","files":1,"reason":"phone-number"}',
    '{"time":"2026-11-30T10:00:03.000Z","hook":"commit-guard","trigger":"PreToolUse","outcome":"blocked","files":1,"reason":"env-file"}',
    '',
  ].join('\n'),
  '.kiro/ledger/reviews.jsonl': [
    '{"time":"2026-11-30T10:00:04.000Z","agent":"safety-reviewer","verdict":"none"}',
    '{"time":"2026-11-30T10:00:05.000Z","agent":"safety-reviewer","verdict":["S18","K1"]}',
    '{"time":"2026-11-30T10:00:06.000Z","agent":"safety-reviewer","verdict":"none"}',
    '',
  ].join('\n'),
};

describe('kiro-counts on a repository with known counts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kiro-counts-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) => spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
  git('init', '-q');
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'one');
  writeFileSync(join(dir, 'later.md'), 'x\n');
  git('add', 'later.md');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'two');
  // Not tracked, so not counted.
  mkdirSync(join(dir, '.kiro/specs/gamma'), { recursive: true });
  writeFileSync(join(dir, '.kiro/specs/gamma/requirements.md'), '### Requirement 1: Untracked\n');

  it('counts each kind of thing from the tracked files, git history and the ledger', async () => {
    const counts = await countKiro(dir);
    expect(counts.specs).toEqual([
      { name: 'alpha', type: 'feature', requirements: 2, acceptanceCriteria: 3, properties: 2 },
      { name: 'beta', type: 'bugfix', requirements: 1, acceptanceCriteria: 1, properties: 0 },
    ]);
    expect(counts.specsByType).toEqual({ bugfix: 1, feature: 1 });
    expect([counts.requirements, counts.acceptanceCriteria, counts.properties]).toEqual([3, 4, 2]);
    // a.test.ts 3, b.property 1, c.replay 1, FooTest.kt 2; the spike and Helper.kt left out
    expect([counts.testCases, counts.testFiles, counts.propertyTestFiles, counts.replayTestFiles]).toEqual([7, 4, 1, 1]);
    expect(counts.hooks).toBe(3);
    expect(counts.hooksByTrigger).toEqual({ PreToolUse: 1, Stop: 2 });
    expect([counts.steering, counts.agents]).toEqual([2, 1]);
    expect(counts.mcpServers).toEqual(['eta', 'zeta']);
    expect(counts.mcpTools).toBe(0); // no tools/mcp-on-hold-calls here
    expect(counts.powers).toEqual(['maps']);
    expect(counts.commits).toBe(2);
    expect(counts.ledger).toEqual({
      hookRuns: 4,
      passes: 1,
      findings: 1,
      blocks: 2,
      blocksByReason: { 'env-file': 1, 'phone-number': 1 },
      reviews: 3,
      reviewsClean: 2,
      reviewsWithBreaks: 1,
    });
  });

  it('formats the counts as a short report', async () => {
    const text = formatCounts(await countKiro(dir));
    expect(text).toContain('Specs                 2 (bugfix 1, feature 1)');
    expect(text).toContain('Hooks                 3 (PreToolUse 1, Stop 2)');
    expect(text).toContain('Hook runs             4 (1 pass, 1 finding, 2 blocked)');
    expect(text).toContain('Blocks by reason      env-file 1, phone-number 1');
    expect(text).toContain('Safety reviews        3 (2 none, 1 citing rules)');
  });
});

describe('kiro-counts on this repository', () => {
  it('finds the four specs, the on-hold-calls tools and the phone-menu-maps power', async () => {
    const counts = await countKiro(repoRoot);
    expect(counts.specs.map((spec) => spec.name)).toEqual(expect.arrayContaining(['call-engine', 'menu-map', 'pwa']));
    expect(counts.mcpTools).toBe(4);
    expect(counts.powers).toContain('phone-menu-maps');
    expect(counts.commits).toBeGreaterThan(0);
  });
});
