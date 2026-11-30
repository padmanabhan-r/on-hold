import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { commitsAllTracked, simpleCommands } from '../commit-guard.ts';

const hook = fileURLToPath(new URL('../../.kiro/hooks/commit-guard.sh', import.meta.url));

// Every sample is built here at test time from pieces that, as committed,
// match neither the phone patterns nor a key shape.
const hex = (n: number): string => Array.from({ length: n }, (_, i) => '0123456789abcdef'.charAt((i * 7) % 16)).join('');
// A US number in the 555-01xx range set aside for fiction, still shaped like a full +1 number.
const fakePhone = (): string => ['+1', '555', '555', '01', '23'].join('');
const fakeTwilioSid = (): string => 'A' + 'C' + hex(32);
const fakeAnthropicKey = (): string => ['sk', 'ant', 'api03', 'Zx9' + 'q'.repeat(30)].join('-');
const fakeAwsKeyId = (): string => 'AKI' + 'A' + 'Q'.repeat(12) + '7777';

const repos: string[] = [];
afterEach(() => {
  for (const dir of repos.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// Git variables set by a hook or an outer repo would point git at the wrong
// repository, so the child processes run without them.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

function gitIn(dir: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

// A temporary repo with one commit, then `staged` written and added.
function repo(staged: Record<string, string>, committed: Record<string, string> = { 'README.md': 'hello\n' }): string {
  const dir = mkdtempSync(join(tmpdir(), 'commit-guard-'));
  repos.push(dir);
  gitIn(dir, 'init', '-q');
  const write = (files: Record<string, string>): void => {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
  };
  write(committed);
  gitIn(dir, 'add', '-A');
  gitIn(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'base');
  write(staged);
  for (const path of Object.keys(staged)) gitIn(dir, 'add', '-f', '--', path);
  return dir;
}

interface Result {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

// Runs the hook as Kiro does: the PreToolUse event as JSON on stdin.
function runHook(dir: string, command: string): Result {
  const event = {
    hook_event_name: 'PreToolUse',
    cwd: dir,
    session_id: 'test',
    tool_name: 'execute_bash',
    tool_input: { command, cwd: dir },
  };
  const run = spawnSync('sh', [hook], { cwd: dir, env, input: JSON.stringify(event), encoding: 'utf8' });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

function expectBlocked(result: Result, file: string, secret: string): void {
  expect(result.status).toBe(2);
  const lines = result.stderr.split('\n').filter((line) => line !== '');
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain(file);
  expect(result.stderr + result.stdout).not.toContain(secret);
}

describe('blocks a commit (call-engine Req 12.2)', () => {
  it('when a staged file holds a full phone number, naming the file and not the number', () => {
    const phone = fakePhone();
    const dir = repo({ 'notes/call.md': `ring ${phone} later\n` });
    expectBlocked(runHook(dir, 'git commit -m "Add notes"'), 'notes/call.md', phone);
  });

  it('when a staged file holds a key-shaped value', () => {
    for (const key of [fakeTwilioSid(), fakeAnthropicKey(), fakeAwsKeyId(), 'S' + 'K' + hex(32)]) {
      const dir = repo({ 'src/config.ts': `export const value = '${key}';\n` });
      expectBlocked(runHook(dir, 'git commit -m x'), 'src/config.ts', key);
    }
  });

  it('when a long secret is assigned to a secret-like name', () => {
    const secret = 'Zq8' + hex(29);
    const dir = repo({ 'src/a.ts': `const authToken = "${secret}";\n` });
    expectBlocked(runHook(dir, 'git commit -m x'), 'src/a.ts', secret);
  });

  it('when a .env file is staged, whatever it holds', () => {
    const dir = repo({ 'apps/server/.env': 'EMPTY=\n' });
    expectBlocked(runHook(dir, 'git commit -m x'), 'apps/server/.env', 'EMPTY');
  });

  it('when the file is staged by a git add in the same command, and the real index is untouched', () => {
    const phone = fakePhone();
    const dir = repo({});
    writeFileSync(join(dir, 'scratch.txt'), `${phone}\n`);
    expectBlocked(runHook(dir, 'git add scratch.txt && git commit -m x'), 'scratch.txt', phone);
    expect(gitIn(dir, 'diff', '--cached', '--name-only')).toBe('');
  });

  it('when git commit -a would pick up a tracked file changed in the work tree', () => {
    const key = fakeTwilioSid();
    const dir = repo({}, { 'src/a.ts': 'one\n' });
    writeFileSync(join(dir, 'src/a.ts'), `one\nconst sid = '${key}';\n`);
    expectBlocked(runHook(dir, 'git commit -am x'), 'src/a.ts', key);
  });
});

describe('lets a commit through', () => {
  it('with the Android certificate fingerprint, Node_Ids, hashes and a masked number', () => {
    const fingerprint = Array.from({ length: 32 }, (_, i) => hex(64).slice(i * 2, i * 2 + 2).toUpperCase()).join(':');
    const dir = repo({
      'apps/web/public/.well-known/assetlinks.json': `{ "sha256_cert_fingerprints": ["${fingerprint}"] }\n`,
      'packages/menu-map/test/ids.test.ts': `const START = '${hex(32)}';\nconst sha = '${hex(64)}';\n`,
      'docs/runs.md': 'called +1XXXXXXXX01 at 2026-11-24T02:36:50Z, 160432128 checks\n',
      '.env.example': 'TWILIO_AUTH_TOKEN=\nANTHROPIC_API_KEY=\n',
    });
    const result = runHook(dir, 'git commit -m "Add ids"');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('when the number was removed, not added', () => {
    const dir = repo({ 'a.md': 'clean\n' }, { 'a.md': `${fakePhone()}\n` });
    expect(runHook(dir, 'git commit -m "Remove number"').status).toBe(0);
  });
});

describe('commands that do not commit pass at once', () => {
  it('passes git status, a commit word in a message to echo and a non-JSON input', () => {
    const dir = repo({ 'a.md': `${fakePhone()}\n` });
    for (const command of ['git status', 'git log --oneline', 'pnpm test', 'echo "commit later"', 'git diff --cached']) {
      const result = runHook(dir, command);
      expect(result.status, command).toBe(0);
      expect(result.stderr, command).toBe('');
    }
    const run = spawnSync('sh', [hook], { cwd: dir, env, input: 'not json', encoding: 'utf8' });
    expect(run.status).toBe(0);
  });
});

describe('reading the command', () => {
  it('splits chains and keeps quoted text in one word', () => {
    expect(simpleCommands(`git add a 'b c' && git commit -m "x; y" | cat`)).toEqual([
      ['git', 'add', 'a', 'b c'],
      ['git', 'commit', '-m', 'x; y'],
      ['cat'],
    ]);
  });

  it('finds -a in a cluster but not inside a message', () => {
    expect(commitsAllTracked(['-am', 'x'])).toBe(true);
    expect(commitsAllTracked(['--all', '-m', 'x'])).toBe(true);
    expect(commitsAllTracked(['-m', '-a'])).toBe(false);
    expect(commitsAllTracked(['-ma'])).toBe(false);
  });
});
