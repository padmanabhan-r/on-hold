// The Kiro ledger (.kiro/ledger): every committed line is a closed value, no
// line can hold a phone number, a key or a file's contents, and the hook
// scripts write the lines they should.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  OUTCOMES,
  REASONS,
  RULE_IDS,
  TRIGGERS,
  hookLine,
  isHookLine,
  isReviewLine,
  reasonOf,
  reviewLine,
  triggerOf,
  verdictOf,
} from '../../.kiro/ledger/ledger.ts';
import { findingInLine } from '../commit-guard.ts';
import { phoneMatchesInLine } from '../phone-patterns.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const ledgerScript = join(repoRoot, '.kiro/ledger/ledger.ts');
const guardHook = join(repoRoot, '.kiro/hooks/commit-guard.sh');

// Samples are built at test time from pieces that, as committed, match neither
// the phone patterns nor a key shape (as in commit-guard.test.ts).
const hex = (n: number): string => Array.from({ length: n }, (_, i) => '0123456789abcdef'.charAt((i * 7) % 16)).join('');
const fakePhone = (): string => ['+1', '555', '555', '01', '23'].join('');
const fakeGroupedPhone = (): string => ['(555)', '555-0123'].join(' ');
const fakeTwilioSid = (): string => 'A' + 'C' + hex(32);
const fakeAnthropicKey = (): string => ['sk', 'ant', 'api03', 'Zx9' + 'q'.repeat(30)].join('-');
const fileContents = (): string => readFileSync(join(repoRoot, 'package.json'), 'utf8');
const hostile = (): string[] => [fakePhone(), fakeGroupedPhone(), fakeTwilioSid(), fakeAnthropicKey(), fileContents(), ''];

// Every string a line can hold must be safe on its own.
function expectSafe(text: string): void {
  for (const line of text.split('\n')) {
    expect(phoneMatchesInLine(line)).toEqual([]);
    expect(findingInLine(line)).toBeUndefined();
  }
}

const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
function readLines(dir: string, file: string): unknown[] {
  const path = join(dir, file);
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown);
}

describe('the committed ledger', () => {
  for (const [file, check] of [
    ['hooks.jsonl', isHookLine],
    ['reviews.jsonl', isReviewLine],
  ] as const) {
    it(`holds only closed values in ${file}`, () => {
      const path = join(repoRoot, '.kiro/ledger', file);
      if (!existsSync(path)) return;
      const text = readFileSync(path, 'utf8');
      expect(text === '' || text.endsWith('\n')).toBe(true);
      for (const line of text.split('\n').filter((l) => l !== '')) {
        expect(check(JSON.parse(line)), line).toBe(true);
        expectSafe(line);
      }
    });
  }
});

describe('a ledger line', () => {
  it('accepts a well-formed hook line and review line, and every value it can hold is safe', () => {
    const now = new Date('2026-11-30T21:20:04.512Z');
    for (const trigger of TRIGGERS) {
      for (const outcome of OUTCOMES) {
        const line = hookLine('design-check-stop', trigger, outcome, 7, undefined, now);
        expect(isHookLine(line)).toBe(true);
        expectSafe(JSON.stringify(line));
      }
    }
    for (const reason of REASONS) {
      const line = hookLine('commit-guard', 'PreToolUse', 'blocked', 3, reason, now);
      expect(isHookLine(line)).toBe(true);
      expectSafe(JSON.stringify(line));
    }
    for (const verdict of ['none', 'unparsed', RULE_IDS] as const) {
      const line = reviewLine(verdict, now);
      expect(isReviewLine(line)).toBe(true);
      expectSafe(JSON.stringify(line));
    }
  });

  it('refuses a phone number, a key or file contents in any field of a hook line', () => {
    const good = { time: '2026-11-30T21:20:04.512Z', hook: 'commit-guard', trigger: 'PreToolUse', outcome: 'blocked', files: 1, reason: 'env-file' };
    expect(isHookLine(good)).toBe(true);
    for (const value of hostile()) {
      for (const field of Object.keys(good)) expect(isHookLine({ ...good, [field]: value }), field).toBe(false);
      expect(isHookLine({ ...good, note: value })).toBe(false); // no extra field either
    }
    for (const files of [-1, 1.5, 100_001, Number.NaN, 5_555_550_123]) expect(isHookLine({ ...good, files })).toBe(false);
    expect(isHookLine({ ...good, hook: 'no-such-hook' })).toBe(false); // a hook must exist in .kiro/hooks
    const { reason: _reason, ...withoutReason } = good;
    expect(isHookLine(withoutReason)).toBe(false); // a blocked commit names its class
    expect(isHookLine({ ...withoutReason, outcome: 'pass', reason: 'env-file' })).toBe(false); // and only a blocked one
  });

  it('refuses a phone number, a key or file contents in any field of a review line', () => {
    const good = { time: '2026-11-30T21:31:40.077Z', agent: 'safety-reviewer', verdict: ['S18'] };
    expect(isReviewLine(good)).toBe(true);
    for (const value of hostile()) {
      expect(isReviewLine({ ...good, verdict: value })).toBe(false);
      expect(isReviewLine({ ...good, verdict: ['S18', value] })).toBe(false);
      expect(isReviewLine({ ...good, agent: value })).toBe(false);
      expect(isReviewLine({ ...good, time: value })).toBe(false);
      expect(isReviewLine({ ...good, note: value })).toBe(false);
    }
    expect(isReviewLine({ ...good, verdict: [] })).toBe(false);
    expect(isReviewLine({ ...good, verdict: ['S18', 'S18'] })).toBe(false);
    expect(isReviewLine({ ...good, verdict: ['S24'] })).toBe(false);
  });
});

describe('reading what the writer is given', () => {
  it("takes the event's trigger only when it is a known one", () => {
    expect(triggerOf({ hook_event_name: 'userPromptSubmit' }, 'PreTaskExec')).toBe('UserPromptSubmit');
    expect(triggerOf({ hook_event_name: 'PreTaskExec' }, 'UserPromptSubmit')).toBe('PreTaskExec');
    for (const name of [...hostile(), 7, null]) expect(triggerOf({ hook_event_name: name }, 'Stop')).toBe('Stop');
    expect(triggerOf(null, 'Stop')).toBe('Stop');
  });

  it("keeps only the reason class of the commit guard's line, which names a file", () => {
    expect(reasonOf('commit-guard: blocked git commit: apps/server/.env is a .env file; keys stay in .env, which is never committed.')).toBe('env-file');
    expect(reasonOf('commit-guard: blocked git commit: a.md holds a phone number that is not masked; write it as +1XXXXXXXXXX.')).toBe('phone-number');
    expect(reasonOf('commit-guard: blocked git commit: a.ts holds a value shaped like an API key or token; keep it in .env.')).toBe('key-shaped');
    expect(reasonOf('commit-guard: could not read the staged files, so the commit was blocked.')).toBe('unreadable');
  });

  it("keeps only the rule ids of the safety reviewer's reply", () => {
    expect(verdictOf('none')).toBe('none');
    expect(verdictOf('\n```\nnone\n```\n')).toBe('none');
    const reply = [
      `K1 | apps/server/src/a.ts:3 | commits the key ${fakeAnthropicKey()}`,
      `S18 | apps/server/src/calls/dial.ts:42 | logs ${fakePhone()} in full`,
      'S99 | x.ts:1 | not a rule',
    ].join('\n');
    expect(verdictOf(reply)).toEqual(['S18', 'K1']);
    expect(verdictOf('I found nothing to report, none of the rules apply here.')).toBe('unparsed');
    expect(verdictOf(fileContents())).toBe('unparsed');
  });
});

function initRepo(files: Record<string, string>): string {
  const dir = tempDir('kiro-ledger-repo-');
  const git = (...args: string[]) => spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(dir, 'README.md'), 'hello\n');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'base');
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
    git('add', '-f', '--', name);
  }
  return dir;
}

function runGuard(repo: string, ledgerDir: string, command: string) {
  const event = { hook_event_name: 'PreToolUse', cwd: repo, session_id: 'test', tool_name: 'execute_bash', tool_input: { command, cwd: repo } };
  return spawnSync('sh', [guardHook], {
    cwd: repo,
    env: { ...env, ON_HOLD_LEDGER_DIR: ledgerDir },
    input: JSON.stringify(event),
    encoding: 'utf8',
  });
}

describe('the commit guard hook', () => {
  it('logs a blocked commit with its reason class only, never the file or the value', () => {
    const cases = [
      { files: { '.env': `TOKEN=${hex(8)}\n` }, reason: 'env-file', secret: '.env' },
      { files: { 'call.md': `ring ${fakePhone()} later\n`, 'b.md': 'ok\n' }, reason: 'phone-number', secret: fakePhone() },
      { files: { 'config.ts': `export const sid = '${fakeTwilioSid()}';\n` }, reason: 'key-shaped', secret: fakeTwilioSid() },
    ];
    for (const { files, reason, secret } of cases) {
      const repo = initRepo(files);
      const ledger = tempDir('kiro-ledger-out-');
      const run = runGuard(repo, ledger, 'git commit -m x');
      expect(run.status).toBe(2);
      expect(run.stderr).toContain('commit-guard: blocked git commit:'); // the guard's own line still reaches the agent
      const text = readFileSync(join(ledger, 'hooks.jsonl'), 'utf8');
      const [line, ...more] = readLines(ledger, 'hooks.jsonl');
      expect(more).toEqual([]);
      expect(line).toMatchObject({ hook: 'commit-guard', trigger: 'PreToolUse', outcome: 'blocked', files: Object.keys(files).length, reason });
      expect(isHookLine(line)).toBe(true);
      expect(text).not.toContain(secret);
      for (const name of Object.keys(files)) expect(text).not.toContain(name);
    }
  });

  it('logs a clean commit as a pass, counting a file added in the same command', () => {
    const repo = initRepo({ 'a.md': 'one\n' });
    writeFileSync(join(repo, 'b.md'), 'two\n');
    const ledger = tempDir('kiro-ledger-out-');
    expect(runGuard(repo, ledger, 'git add b.md && git commit -m x').status).toBe(0);
    expect(readLines(ledger, 'hooks.jsonl')).toMatchObject([{ hook: 'commit-guard', outcome: 'pass', files: 2 }]);
  });

  it('logs nothing for a shell command that runs no git commit', () => {
    const repo = initRepo({});
    const ledger = tempDir('kiro-ledger-out-');
    for (const command of ['ls', 'echo commit', 'git status']) expect(runGuard(repo, ledger, command).status).toBe(0);
    expect(readLines(ledger, 'hooks.jsonl')).toEqual([]);
  });
});

describe('the review-ledger hook', () => {
  const runReview = (ledger: string, event: object) =>
    spawnSync('sh', [join(repoRoot, '.kiro/hooks/review-ledger.sh')], {
      env: { ...env, ON_HOLD_LEDGER_DIR: ledger },
      input: JSON.stringify(event),
      encoding: 'utf8',
    });

  it("logs the safety reviewer's verdict from a PostToolUse or SubagentStop event, and ignores other sub-agents", () => {
    const ledger = tempDir('kiro-ledger-out-');
    const breaks = `S18 | apps/server/src/log.ts:9 | logs ${fakePhone()} in full`;
    runReview(ledger, { hook_event_name: 'PostToolUse', tool_name: 'invoke_sub_agent', tool_input: { name: 'safety-reviewer', prompt: 'diff' }, tool_response: { result: 'none' } });
    runReview(ledger, { hook_event_name: 'SubagentStop', agent_name: 'safety-reviewer', last_assistant_message: breaks });
    runReview(ledger, { hook_event_name: 'PostToolUse', tool_name: 'invoke_sub_agent', tool_input: { name: 'semantic_reviewer' }, tool_response: breaks });
    const reviews = readLines(ledger, 'reviews.jsonl');
    expect(reviews).toMatchObject([{ verdict: 'none' }, { verdict: ['S18'] }]);
    expect(reviews.every(isReviewLine)).toBe(true);
    expect(readLines(ledger, 'hooks.jsonl')).toMatchObject([
      { hook: 'review-ledger', trigger: 'PostToolUse', outcome: 'pass' },
      { hook: 'review-ledger', trigger: 'SubagentStop', outcome: 'finding' },
    ]);
    expect(readFileSync(join(ledger, 'reviews.jsonl'), 'utf8')).not.toContain('log.ts');
  });

  it('writes nothing for a value outside the closed lists when logging by hand', () => {
    const ledger = tempDir('kiro-ledger-out-');
    const run = (...args: string[]) => spawnSync(process.execPath, [ledgerScript, ...args], { env: { ...env, ON_HOLD_LEDGER_DIR: ledger }, encoding: 'utf8' });
    for (const value of [fakePhone(), fakeAnthropicKey(), 'S18,S99']) expect(run('review-verdict', value).status).toBe(0);
    expect(run('hook', 'commit-guard', 'PreToolUse', 'blocked', '1', fakePhone()).status).toBe(0);
    expect(run('hook', fakeTwilioSid(), 'Stop', 'pass', '0').status).toBe(0);
    expect(readLines(ledger, 'reviews.jsonl')).toEqual([]);
    expect(readLines(ledger, 'hooks.jsonl')).toEqual([]);
    expect(run('review-verdict', 'S18,K1').status).toBe(0);
    expect(readLines(ledger, 'reviews.jsonl')).toMatchObject([{ verdict: ['S18', 'K1'] }]);
  });
});
