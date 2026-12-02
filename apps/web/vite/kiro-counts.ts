// The Kiro page's numbers (call-engine task 26), handed to the app as the
// module `virtual:kiro-counts`. In the repository they are counted afresh by
// scripts/kiro-counts.ts (`pnpm kiro:counts`) each time the app is built or
// served, so no number on the page is typed by hand. The call server's image
// builds the app without git or the scripts folder, so there the build reads
// src/kiro/kiro-counts.json, the same counts written by
//   node apps/web/vite/kiro-counts.ts --write   (pnpm --filter @on-hold/web kiro:snapshot)
// and a repository build warns when that file has fallen behind.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';
import type { KiroCounts } from '../../../scripts/kiro-counts.ts';
import type { KiroPageCounts } from '../src/kiro/kiro-types.ts';

export const KIRO_COUNTS_MODULE = 'virtual:kiro-counts';
const RESOLVED_ID = `\0${KIRO_COUNTS_MODULE}`;

// import.meta.dirname, not URL: under the tests' jsdom, URL is jsdom's own.
const webRoot = join(import.meta.dirname, '..');
const repoRoot = join(webRoot, '..', '..');
export const SNAPSHOT_PATH = join(webRoot, 'src', 'kiro', 'kiro-counts.json');

// The part of the full count the page shows. The commit count is left out:
// it would change the snapshot on every commit.
export function pageCounts(counts: KiroCounts): KiroPageCounts {
  return {
    specs: counts.specs.map(({ name, requirements, acceptanceCriteria, properties }) => ({
      name,
      requirements,
      acceptanceCriteria,
      properties,
    })),
    requirements: counts.requirements,
    acceptanceCriteria: counts.acceptanceCriteria,
    properties: counts.properties,
    tests: counts.testCases,
    testFiles: counts.testFiles,
    propertyTestFiles: counts.propertyTestFiles,
    replayTestFiles: counts.replayTestFiles,
    hooks: counts.hooks,
    steering: counts.steering,
    agents: counts.agents,
    mcpTools: counts.mcpTools,
    powers: counts.powers,
    ledger: {
      hookRuns: counts.ledger.hookRuns,
      passes: counts.ledger.passes,
      findings: counts.ledger.findings,
      blocks: counts.ledger.blocks,
      reviews: counts.ledger.reviews,
    },
  };
}

// Counted from the repository, or null where there is no repository to count.
export async function countRepository(root = repoRoot): Promise<KiroPageCounts | null> {
  const script = join(root, 'scripts', 'kiro-counts.ts');
  if (!existsSync(script) || !existsSync(join(root, '.git'))) return null;
  const counter = (await import(pathToFileURL(script).href)) as typeof import('../../../scripts/kiro-counts.ts');
  const counts = await counter.countKiro(root);
  return counts.specs.length === 0 ? null : pageCounts(counts);
}

export function readSnapshot(): KiroPageCounts {
  return JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as KiroPageCounts;
}

function snapshotText(counts: KiroPageCounts): string {
  return `${JSON.stringify(counts, null, 2)}\n`;
}

export interface LoadedCounts {
  readonly counts: KiroPageCounts;
  readonly from: 'repository' | 'snapshot';
  readonly snapshotCurrent: boolean;
}

export async function loadKiroCounts(): Promise<LoadedCounts> {
  const fresh = await countRepository();
  if (fresh === null) return { counts: readSnapshot(), from: 'snapshot', snapshotCurrent: true };
  const current = existsSync(SNAPSHOT_PATH) && readFileSync(SNAPSHOT_PATH, 'utf8') === snapshotText(fresh);
  return { counts: fresh, from: 'repository', snapshotCurrent: current };
}

export function kiroCountsPlugin(): Plugin {
  let loading: Promise<LoadedCounts> | null = null;
  let building = false;
  return {
    name: 'on-hold-kiro-counts',
    configResolved(config) {
      building = config.command === 'build';
    },
    resolveId(id) {
      return id === KIRO_COUNTS_MODULE ? RESOLVED_ID : null;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return null;
      loading ??= loadKiroCounts();
      const { counts, from, snapshotCurrent } = await loading;
      if (building && from === 'repository' && !snapshotCurrent) {
        this.warn(
          'src/kiro/kiro-counts.json is behind the repository; the call server image builds from it. ' +
            'Run `pnpm --filter @on-hold/web kiro:snapshot` and commit it.',
        );
      }
      return `export default ${JSON.stringify(counts)};\n`;
    },
  };
}

const entry = process.argv[1];
if (entry !== undefined && realpathSync(entry) === import.meta.filename) {
  const fresh = await countRepository();
  if (fresh === null) {
    process.stderr.write('No repository to count here.\n');
    process.exit(1);
  }
  if (process.argv.includes('--write')) {
    writeFileSync(SNAPSHOT_PATH, snapshotText(fresh));
    process.stdout.write(`Wrote ${SNAPSHOT_PATH}\n`);
  } else {
    process.stdout.write(snapshotText(fresh));
  }
}
