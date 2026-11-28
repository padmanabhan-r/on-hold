import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../check-phone-numbers.ts', import.meta.url));

// Every sample number is built here at test time from pieces that, as
// committed, match neither pattern (Req 17.9). `digits(n)` gives n digits
// counting up from `from`, wrapping after 9.
function digits(n: number, from = 1): string {
  return Array.from({ length: n }, (_, i) => String((from + i) % 10)).join('');
}
const plus = (...parts: string[]): string => '+' + parts.join('');
const grouped = (sep: string, open = '', close = ''): string =>
  open + digits(3) + close + sep + digits(3, 4) + sep + digits(4, 7);

interface Result {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const repos: string[] = [];
afterEach(() => {
  for (const dir of repos.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// Git variables set by a hook or an outer repo would point git at the wrong
// repository, so the child processes run without them.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

// Builds a temporary local git repo, tracks the given files and runs the check in it.
function runCheck(files: Record<string, string | Buffer>): Result {
  const dir = mkdtempSync(join(tmpdir(), 'phone-check-'));
  repos.push(dir);
  const git = (...args: string[]): void => {
    const result = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  };
  git('init', '-q');
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  git('add', '-A');
  const run = spawnSync(process.execPath, [script], { cwd: dir, env, encoding: 'utf8' });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

// The reported lines, without the summary.
function reports(result: Result): string[] {
  return result.stdout.split('\n').filter((line) => line !== '');
}

function expectEachFileFlaggedOnce(samples: Record<string, string>): void {
  const files = Object.fromEntries(Object.entries(samples).map(([name, sample]) => [name, `before ${sample} after\n`]));
  const result = runCheck(files);
  expect(result.status).toBe(1);
  const lines = reports(result);
  for (const name of Object.keys(samples)) {
    expect(lines.filter((line) => line.startsWith(`${name}:1: `)), name).toHaveLength(1);
  }
  expect(lines).toHaveLength(Object.keys(samples).length);
}

describe('pattern A: + followed by 8 to 15 digits', () => {
  it('fails on 8 and 15 digits and on each separator between digits', () => {
    expectEachFileFlaggedOnce({
      'eight.txt': plus(digits(8)),
      'fifteen.txt': plus(digits(15)),
      'spaces.txt': plus(digits(2), ' ', digits(2), ' ', digits(4), ' ', digits(4)),
      'hyphens.txt': plus(digits(1), '-', digits(3), '-', digits(3), '-', digits(4)),
      'dots.txt': plus(digits(1), '.', digits(3), '.', digits(3), '.', digits(4)),
      'parens.txt': plus(digits(1), ' (', digits(3), ') ', digits(3), '-', digits(4)),
      'paren-trunk.txt': plus(digits(2), ' (', digits(1), ')', digits(2), ' ', digits(4), ' ', digits(4)),
    });
  });

  it('passes 7 digits and digits split by two spaces', () => {
    const result = runCheck({
      'seven.txt': plus(digits(7)) + '\n',
      'two-spaces.txt': plus(digits(4), '  ', digits(6)) + '\n',
    });
    expect(result.stdout).not.toContain('.txt:');
    expect(result.status).toBe(0);
  });
});

describe('pattern B: 10 digits as 3, 3 and 4', () => {
  it('fails with each separator, with and without parentheses', () => {
    expectEachFileFlaggedOnce({
      'space.txt': grouped(' '),
      'hyphen.txt': grouped('-'),
      'dot.txt': grouped('.'),
      'parens-space.txt': grouped(' ', '(', ')'),
      'parens-hyphen.txt': grouped('-', '(', ')'),
    });
  });

  it('passes the same groups inside a longer run of digits', () => {
    const result = runCheck({ 'longer.txt': digits(1) + grouped('-') + digits(1) + '\n' });
    expect(result.status).toBe(0);
  });

  it('reports a +1 number once, not once per pattern', () => {
    expectEachFileFlaggedOnce({ 'both.txt': plus(digits(1), ' ', grouped('-')) });
  });
});

describe('runs of digits that are not phone numbers (Req 17.5)', () => {
  it('passes Time_Values, counts, dates, versions and hex', () => {
    const result = runCheck({
      'time.ts': 'const startedAt = 1764000000000;\nconst endedAt = startedAt + 90000;\n',
      'counts.md': '160432128 checks, 2238035 differences, 200 runs, 41 s.\n',
      'dates.md': 'Recorded 2026-11-23, at 2026-11-24T02:36:50.123Z.\n',
      'versions.json': '{ "packageManager": "pnpm@10.33.2", "vitest": "5.1.1", "node": ">=24.0.0 <25.0.0" }\n',
      'hex.txt':
        'sha256 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08\nnode 0x1234567890abcdef\n',
    });
    expect(result.stdout).toContain('5 file(s) scanned');
    expect(result.status).toBe(0);
  });
});

describe('files scanned', () => {
  it('skips a file that holds a NUL byte', () => {
    const result = runCheck({ 'clip.ulaw': Buffer.concat([Buffer.from([0]), Buffer.from(plus(digits(11)))]) });
    expect(result.stdout).toContain('0 file(s) scanned, 1 skipped as binary');
    expect(result.status).toBe(0);
  });

  it('scans dot folders and .env.example, and lists the path and line of every match', () => {
    const sample = plus(digits(11));
    const result = runCheck({
      '.kiro/notes.md': `one\ntwo\ncall ${sample} or ${grouped('.')}\n`,
      '.env.example': `# header\n# for example ${sample}\n`,
      'spikes/x/results.jsonl': `{"to":"${sample}"}\n`,
    });
    expect(result.status).toBe(1);
    expect(reports(result).map((line) => line.slice(0, line.indexOf(': ')))).toEqual([
      '.env.example:2',
      '.kiro/notes.md:3',
      '.kiro/notes.md:3',
      'spikes/x/results.jsonl:1',
    ]);
    expect(result.stderr).toContain('4 match(es) in 3 file(s)');
  });
});

describe('the web app and protocol packages (pwa Req 10.8)', () => {
  it('flags a number in a file under apps/web and one under packages/protocol', () => {
    expectEachFileFlaggedOnce({
      'apps/web/src/routes/StartScreen.tsx': plus(digits(11)),
      'packages/protocol/src/recordings/first-call.ts': grouped('-'),
    });
  });
});

describe('masking (Req 17.6)', () => {
  it('shows each match with every digit but the last two replaced by X', () => {
    const result = runCheck({
      'a.txt': plus(digits(11)) + '\n',
      'b.txt': grouped('-', '(', ')') + '\n',
    });
    expect(reports(result)).toEqual(['a.txt:1: +' + 'X'.repeat(9) + '01', 'b.txt:1: (XXX)-XXX-XX' + digits(2, 9)]);
  });

  it('never prints more than two digits of any match', () => {
    const samples = [plus(digits(15)), plus(digits(1), ' (', digits(3), ') ', digits(7)), grouped(' ')];
    const result = runCheck({ 'many.txt': samples.join('\n') + '\n' });
    const shown = reports(result).map((line) => line.slice(line.indexOf(': ') + 2));
    expect(shown).toHaveLength(samples.length);
    for (const text of shown) expect((text.match(/\d/g) ?? []).length).toBeLessThanOrEqual(2);
    expect(result.stdout + result.stderr).not.toContain(digits(3));
  });
});

describe('no way to skip (Req 17.7)', () => {
  it('still fails when a skip comment sits on or above the line', () => {
    const sample = plus(digits(11));
    const result = runCheck({
      'same-line.ts': `const n = '${sample}'; // phone-check-ignore\n`,
      'line-above.ts': `// phone-check-disable-next-line\nconst n = '${sample}';\n`,
      'file-wide.md': `<!-- phone-check: off -->\n${sample}\n`,
      'allow.txt': `# allow-phone-number\n${grouped('-')}\n`,
    });
    expect(result.status).toBe(1);
    expect(reports(result)).toHaveLength(4);
  });
});
