// Counts Kiro's work on On Hold from the repository itself (`pnpm kiro:counts`):
// specs, requirements, correctness properties, tests, hooks by trigger,
// steering files, agents, MCP tools, powers, commits and the Kiro ledger.
// Everything is read from files tracked by git (plus the ledger as it stands)
// and from git's history; nothing is estimated.
//   node scripts/kiro-counts.ts          a plain-text report
//   node scripts/kiro-counts.ts --json   the same counts as JSON
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface SpecCount {
  readonly name: string;
  readonly type: string; // feature or bugfix, from the spec's .config.kiro
  readonly requirements: number;
  readonly acceptanceCriteria: number;
  readonly properties: number;
}

export interface KiroCounts {
  readonly specs: readonly SpecCount[];
  readonly specsByType: Readonly<Record<string, number>>;
  readonly requirements: number;
  readonly acceptanceCriteria: number;
  readonly properties: number;
  readonly testFiles: number;
  readonly testCases: number; // it() and test() call sites in TypeScript, @Test in Kotlin
  readonly propertyTestFiles: number;
  readonly replayTestFiles: number;
  readonly hooks: number;
  readonly hooksByTrigger: Readonly<Record<string, number>>;
  readonly steering: number;
  readonly agents: number;
  readonly mcpServers: readonly string[];
  readonly mcpTools: number;
  readonly powers: readonly string[];
  readonly commits: number;
  readonly ledger: {
    readonly hookRuns: number;
    readonly passes: number;
    readonly findings: number;
    readonly blocks: number;
    readonly blocksByReason: Readonly<Record<string, number>>;
    readonly reviews: number;
    readonly reviewsClean: number;
    readonly reviewsWithBreaks: number;
  };
}

function git(root: string, args: readonly string[]): string {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return run.status === 0 ? run.stdout : '';
}

function tally(values: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const value of [...values].sort()) out[value] = (out[value] ?? 0) + 1;
  return out;
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

function jsonLines(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
}

// Numbered criteria under each "#### Acceptance Criteria" heading, up to the next heading.
function acceptanceCriteria(text: string): number {
  let inCriteria = false;
  let count = 0;
  for (const line of text.split('\n')) {
    if (/^#{1,6} /.test(line)) inCriteria = /^#{1,6} Acceptance Criteria\s*$/.test(line);
    else if (inCriteria && /^\d+\. /.test(line)) count += 1;
  }
  return count;
}

function countSpec(root: string, dir: string): SpecCount {
  const read = (file: string): string => (existsSync(join(root, dir, file)) ? readFileSync(join(root, dir, file), 'utf8') : '');
  const config = readJson(join(root, dir, '.config.kiro')) as { specType?: unknown } | null;
  const requirements = read('requirements.md') || read('bugfix.md');
  return {
    name: dir.split('/').at(-1) ?? dir,
    type: typeof config?.specType === 'string' ? config.specType : 'unknown',
    requirements: (requirements.match(/^#{2,4} Requirement \d+\b/gm) ?? []).length,
    acceptanceCriteria: acceptanceCriteria(requirements),
    properties: (read('design.md').match(/^#{2,4} Property \d+:/gm) ?? []).length,
  };
}

// The tools the on-hold-calls server lists, asked through its own JSON-RPC handler.
async function mcpToolCount(root: string): Promise<number> {
  const server = join(root, 'tools/mcp-on-hold-calls/src/server.ts');
  if (!existsSync(server)) return 0;
  const mod = (await import(pathToFileURL(server).href)) as { handleMessage: (sources: readonly never[], line: string) => unknown };
  const reply = mod.handleMessage([], JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })) as {
    result?: { tools?: unknown[] };
  } | null;
  return reply?.result?.tools?.length ?? 0;
}

export async function countKiro(root: string): Promise<KiroCounts> {
  const tracked = git(root, ['ls-files', '-z'])
    .split('\0')
    .filter((file) => file !== '' && existsSync(join(root, file)));

  const specDirs = [...new Set(tracked.flatMap((file) => /^(\.kiro\/specs\/[^/]+)\//.exec(file)?.[1] ?? []))].sort();
  const specs = specDirs.map((dir) => countSpec(root, dir));

  const tsTests = tracked.filter((file) => /\.test\.tsx?$/.test(file) && !file.startsWith('spikes/'));
  const ktTests = tracked.filter((file) => /\/src\/(test|androidTest)\/.+\.kt$/.test(file));
  const read = (file: string): string => readFileSync(join(root, file), 'utf8');
  const tsCases = tsTests.reduce(
    (sum, file) => sum + (read(file).match(/(?<![\w.])(?:it|test)(?:\.(?:each|concurrent|fails))?\s*[(`]/g) ?? []).length,
    0,
  );
  const ktCases = ktTests.reduce((sum, file) => sum + (read(file).match(/@Test\b/g) ?? []).length, 0);

  const hookFiles = tracked.filter((file) => /^\.kiro\/hooks\/[^/]+\.json$/.test(file));
  const triggers = hookFiles.flatMap((file) => {
    const hook = readJson(join(root, file)) as { hooks?: { trigger?: unknown }[] } | null;
    return (hook?.hooks ?? []).map((entry) => (typeof entry.trigger === 'string' ? entry.trigger : 'unknown'));
  });

  const mcpConfig = readJson(join(root, '.kiro/settings/mcp.json')) as { mcpServers?: Record<string, unknown> } | null;
  const powers = tracked
    .flatMap((file) => /^powers\/([^/]+)\/plugin\.json$/.exec(file)?.[1] ?? [])
    .sort();

  const hookRuns = jsonLines(join(root, '.kiro/ledger/hooks.jsonl'));
  const reviews = jsonLines(join(root, '.kiro/ledger/reviews.jsonl'));
  const blocks = hookRuns.filter((line) => line['outcome'] === 'blocked');

  return {
    specs,
    specsByType: tally(specs.map((spec) => spec.type)),
    requirements: specs.reduce((sum, spec) => sum + spec.requirements, 0),
    acceptanceCriteria: specs.reduce((sum, spec) => sum + spec.acceptanceCriteria, 0),
    properties: specs.reduce((sum, spec) => sum + spec.properties, 0),
    testFiles: tsTests.length + ktTests.filter((file) => /@Test\b/.test(read(file))).length,
    testCases: tsCases + ktCases,
    propertyTestFiles: tsTests.filter((file) => file.endsWith('.property.test.ts')).length,
    replayTestFiles: tsTests.filter((file) => file.endsWith('.replay.test.ts')).length,
    hooks: hookFiles.length,
    hooksByTrigger: tally(triggers),
    steering: tracked.filter((file) => /^\.kiro\/steering\/[^/]+\.md$/.test(file)).length,
    agents: tracked.filter((file) => /^\.kiro\/agents\/[^/]+\.(md|json)$/.test(file)).length,
    mcpServers: Object.keys(mcpConfig?.mcpServers ?? {}).sort(),
    mcpTools: await mcpToolCount(root),
    powers,
    commits: Number(git(root, ['rev-list', '--count', 'HEAD']).trim() || 0),
    ledger: {
      hookRuns: hookRuns.length,
      passes: hookRuns.filter((line) => line['outcome'] === 'pass').length,
      findings: hookRuns.filter((line) => line['outcome'] === 'finding').length,
      blocks: blocks.length,
      blocksByReason: tally(blocks.flatMap((line) => (typeof line['reason'] === 'string' ? [line['reason']] : []))),
      reviews: reviews.length,
      reviewsClean: reviews.filter((line) => line['verdict'] === 'none').length,
      reviewsWithBreaks: reviews.filter((line) => Array.isArray(line['verdict'])).length,
    },
  };
}

function listed(record: Readonly<Record<string, number>>): string {
  const entries = Object.entries(record);
  return entries.length === 0 ? 'none' : entries.map(([key, value]) => `${key} ${value}`).join(', ');
}

export function formatCounts(counts: KiroCounts): string {
  const { ledger } = counts;
  const lines = [
    'Kiro on On Hold, counted from the repository',
    '',
    `Specs                 ${counts.specs.length} (${listed(counts.specsByType)})`,
    ...counts.specs.map(
      (spec) =>
        `  ${spec.name.padEnd(20)}${spec.type}: ${spec.requirements} requirements, ` +
        `${spec.acceptanceCriteria} acceptance criteria, ${spec.properties} correctness properties`,
    ),
    `Requirements          ${counts.requirements} (${counts.acceptanceCriteria} acceptance criteria)`,
    `Correctness props     ${counts.properties}`,
    `Tests                 ${counts.testCases} tests defined (it, test, @Test) in ${counts.testFiles} files ` +
      `(${counts.propertyTestFiles} property test files, ${counts.replayTestFiles} replay test files)`,
    `Hooks                 ${counts.hooks} (${listed(counts.hooksByTrigger)})`,
    `Steering files        ${counts.steering}`,
    `Agents                ${counts.agents}`,
    `MCP servers           ${counts.mcpServers.length} in .kiro/settings/mcp.json${counts.mcpServers.length > 0 ? ` (${counts.mcpServers.join(', ')})` : ''}`,
    `MCP tools             ${counts.mcpTools} (on-hold-calls)`,
    `Powers                ${counts.powers.length}${counts.powers.length > 0 ? ` (${counts.powers.join(', ')})` : ''}`,
    `Commits               ${counts.commits}`,
    '',
    'Kiro ledger (.kiro/ledger)',
    `Hook runs             ${ledger.hookRuns} (${ledger.passes} pass, ${ledger.findings} finding, ${ledger.blocks} blocked)`,
    `Blocks by reason      ${listed(ledger.blocksByReason)}`,
    `Safety reviews        ${ledger.reviews} (${ledger.reviewsClean} none, ${ledger.reviewsWithBreaks} citing rules)`,
  ];
  return lines.join('\n');
}

const entry = process.argv[1];
if (entry !== undefined && realpathSync(entry) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const counts = await countKiro(root);
  process.stdout.write(process.argv.includes('--json') ? `${JSON.stringify(counts, null, 2)}\n` : `${formatCounts(counts)}\n`);
}
