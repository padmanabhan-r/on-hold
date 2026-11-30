// The Kiro ledger's one writer. Hook scripts in .kiro/hooks/ call it to append
// one JSON line per run to hooks.jsonl, and the review-ledger hook calls it to
// append the safety reviewer's verdict to reviews.jsonl.
//
// Every field is a closed value: a time this script makes, a hook named by an
// existing .kiro/hooks/<hook>.sh, a trigger, outcome, reason class or rule id
// from a fixed list, or a small whole number. A line has no field that can
// hold free text, so it can't carry a phone number, a key or a file's contents.
// The caller's input is read only to pick from those lists, then dropped.
//
//   node .kiro/ledger/ledger.ts hook <hook> <default-trigger> <outcome> <files> [reason]
//   node .kiro/ledger/ledger.ts commit-guard <exit-code>     (event on stdin, guard line in GUARD_LINE)
//   node .kiro/ledger/ledger.ts review                       (hook event on stdin)
//   node .kiro/ledger/ledger.ts review-verdict <none|S18,K1> (by hand)
//
// The hook event JSON may come on stdin; its hook_event_name, when it is a
// known trigger, replaces the default. The writer never fails a hook: on any
// problem it writes nothing and exits 0. ON_HOLD_LEDGER=off turns it off.
import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitsAllTracked, simpleCommands } from '../../scripts/commit-guard.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const hooksDir = join(repoRoot, '.kiro/hooks');

export const TRIGGERS = [
  'SessionStart',
  'AgentSpawn',
  'SessionEnd',
  'UserPromptSubmit',
  'Stop',
  'SubagentStop',
  'PreCompact',
  'PostCompact',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'FileCreate',
  'PostFileSave',
  'FileDelete',
  'PreTaskExec',
  'PostTaskExec',
  'Manual',
] as const;
export const OUTCOMES = ['pass', 'finding', 'blocked'] as const;
export const REASONS = ['env-file', 'phone-number', 'key-shaped', 'unreadable'] as const;
// The safety reviewer's rule ids (.kiro/agents/safety-reviewer.md): S1 to S23
// from safety.md, P1 from structure.md and K1 from tech.md.
export const RULE_IDS: readonly string[] = [...Array.from({ length: 23 }, (_, i) => `S${i + 1}`), 'P1', 'K1'];
export const MAX_FILES = 100_000;

export type Trigger = (typeof TRIGGERS)[number];
export type Outcome = (typeof OUTCOMES)[number];
export type Reason = (typeof REASONS)[number];

export interface HookLine {
  readonly time: string;
  readonly hook: string;
  readonly trigger: Trigger;
  readonly outcome: Outcome;
  readonly files: number;
  readonly reason?: Reason;
}

export interface ReviewLine {
  readonly time: string;
  readonly agent: 'safety-reviewer';
  readonly verdict: 'none' | 'unparsed' | readonly string[];
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const HOOK_NAME = /^[a-z][a-z0-9-]{0,39}$/;

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

export function isHookName(value: unknown): value is string {
  return typeof value === 'string' && HOOK_NAME.test(value) && existsSync(join(hooksDir, `${value}.sh`));
}

// True when `value` is exactly a hook line: these keys and no others, each a closed value.
export function isHookLine(value: unknown): value is HookLine {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  const keys = Object.keys(line).sort().join(',');
  const blocked = line['outcome'] === 'blocked' && line['hook'] === 'commit-guard';
  const expectedKeys = blocked ? 'files,hook,outcome,reason,time,trigger' : 'files,hook,outcome,time,trigger';
  return (
    keys === expectedKeys &&
    typeof line['time'] === 'string' &&
    TIME.test(line['time']) &&
    isHookName(line['hook']) &&
    isOneOf(TRIGGERS, line['trigger']) &&
    isOneOf(OUTCOMES, line['outcome']) &&
    Number.isSafeInteger(line['files']) &&
    (line['files'] as number) >= 0 &&
    (line['files'] as number) <= MAX_FILES &&
    (!blocked || isOneOf(REASONS, line['reason']))
  );
}

export function isReviewLine(value: unknown): value is ReviewLine {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  const verdict = line['verdict'];
  const rulesOk =
    Array.isArray(verdict) &&
    verdict.length > 0 &&
    verdict.every((rule) => isOneOf(RULE_IDS, rule)) &&
    new Set(verdict).size === verdict.length;
  return (
    Object.keys(line).sort().join(',') === 'agent,time,verdict' &&
    typeof line['time'] === 'string' &&
    TIME.test(line['time']) &&
    line['agent'] === 'safety-reviewer' &&
    (verdict === 'none' || verdict === 'unparsed' || rulesOk)
  );
}

export function ledgerDir(): string {
  return process.env['ON_HOLD_LEDGER_DIR'] ?? join(repoRoot, '.kiro/ledger');
}

// Appends the line when it is valid; returns whether it did. One write per
// line, so lines from hooks running at once in other chats don't interleave.
function append(file: 'hooks.jsonl' | 'reviews.jsonl', line: HookLine | ReviewLine): boolean {
  const valid = file === 'hooks.jsonl' ? isHookLine(line) : isReviewLine(line);
  if (!valid) return false;
  const dir = ledgerDir();
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, file), `${JSON.stringify(line)}\n`);
  return true;
}

// The trigger to record: the event's hook_event_name when it is a known
// trigger (case aside), else the trigger the hook's JSON file declares.
export function triggerOf(event: unknown, fallback: Trigger): Trigger {
  const name = typeof event === 'object' && event !== null ? (event as Record<string, unknown>)['hook_event_name'] : undefined;
  if (typeof name !== 'string') return fallback;
  const match = TRIGGERS.find((trigger) => trigger.toLowerCase() === name.toLowerCase());
  return match ?? fallback;
}

export function hookLine(
  hook: string,
  trigger: Trigger,
  outcome: Outcome,
  files: number,
  reason?: Reason,
  now: Date = new Date(),
): HookLine {
  const base = { time: now.toISOString(), hook, trigger, outcome, files };
  return reason === undefined ? base : { ...base, reason };
}

export function logHook(event: unknown, hook: string, fallback: Trigger, outcome: Outcome, files: number, reason?: Reason): boolean {
  return append('hooks.jsonl', hookLine(hook, triggerOf(event, fallback), outcome, files, reason));
}

// The reason class of the Commit_Guard's stderr line (scripts/commit-guard.ts).
// The line names a file; only the class is kept.
export function reasonOf(guardLine: string): Reason {
  if (guardLine.includes('is a .env file')) return 'env-file';
  if (guardLine.includes('phone number')) return 'phone-number';
  if (guardLine.includes('API key or token')) return 'key-shaped';
  return 'unreadable';
}

// A simple command's git subcommand, after any VAR=value words and git options.
function gitSubcommand(words: readonly string[]): { sub: string; args: readonly string[]; dir: string | null } | null {
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i] ?? '')) i++;
  const program = words[i] ?? '';
  if (program !== 'git' && !program.endsWith('/git')) return null;
  let dir: string | null = null;
  for (i++; i < words.length && (words[i] ?? '').startsWith('-'); i++) {
    const option = words[i];
    if (option === '-C') dir = words[++i] ?? '.';
    else if (option === '-c' || option === '--git-dir' || option === '--work-tree' || option === '--namespace') i++;
  }
  const sub = words[i];
  return sub === undefined ? null : { sub, args: words.slice(i + 1), dir };
}

// How many files the first `git commit` in the command would hold: the index,
// plus the `git add` calls before it and `-a`, on a scratch copy of the index,
// as the Commit_Guard works it out. Null when the command runs no git commit,
// or commits to a repository other than `onlyRepo` (when that is given).
export function commitFileCount(command: string, cwd: string, onlyRepo: string | null = null): number | null {
  const adds: { args: readonly string[]; dir: string }[] = [];
  for (const words of simpleCommands(command)) {
    const call = gitSubcommand(words);
    if (call === null) continue;
    const dir = resolve(cwd, call.dir ?? '.');
    if (call.sub === 'add' || call.sub === 'stage') adds.push({ args: call.args, dir });
    if (call.sub !== 'commit') continue;
    const git = (args: readonly string[], env?: NodeJS.ProcessEnv) =>
      spawnSync('git', args, { cwd: dir, env: env ?? process.env, encoding: 'utf8' });
    const top = git(['rev-parse', '--show-toplevel']).stdout.trim();
    const index = resolve(dir, git(['rev-parse', '--git-path', 'index']).stdout.trim());
    if (top === '') return 0;
    if (onlyRepo !== null && realpathSync(top) !== realpathSync(onlyRepo)) return null;
    const scratch = mkdtempSync(join(tmpdir(), 'kiro-ledger-'));
    try {
      const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') };
      if (existsSync(index)) copyFileSync(index, join(scratch, 'index'));
      for (const add of adds) spawnSync('git', ['add', ...add.args], { cwd: add.dir, env });
      if (commitsAllTracked(call.args)) spawnSync('git', ['add', '-u'], { cwd: top, env });
      const names = spawnSync('git', ['diff', '--cached', '--name-only', '-z'], { cwd: top, env, encoding: 'utf8' }).stdout;
      return names.split('\0').filter((name) => name !== '').length;
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  return null;
}

// The Commit_Guard's run, logged only when the command ran git commit: the
// guard passes every other shell command at once, and those aren't logged.
// Only commits to this repository count, so the guard's own tests, which
// commit in scratch repositories, leave no line (unless ON_HOLD_LEDGER_DIR
// points the ledger somewhere else, as the ledger's tests do).
export function logCommitGuard(event: unknown, exitCode: number, guardLine: string): boolean {
  if (typeof event !== 'object' || event === null) return false;
  const e = event as { cwd?: unknown; tool_input?: { command?: unknown; cwd?: unknown } };
  const command = e.tool_input?.command;
  if (typeof command !== 'string' || !/\bcommit\b/.test(command)) return false;
  const base = typeof e.cwd === 'string' ? e.cwd : process.cwd();
  const cwd = typeof e.tool_input?.cwd === 'string' ? resolve(base, e.tool_input.cwd) : base;
  let files: number | null;
  try {
    files = commitFileCount(command, cwd, process.env['ON_HOLD_LEDGER_DIR'] === undefined ? repoRoot : null);
  } catch {
    files = 0;
  }
  if (files === null) return false;
  const blocked = exitCode !== 0;
  return logHook(event, 'commit-guard', 'PreToolUse', blocked ? 'blocked' : 'pass', files, blocked ? reasonOf(guardLine) : undefined);
}

// The safety reviewer's verdict from its reply: "none", the rule ids its
// lines cite ("S18 | file:line | sentence"), or "unparsed". Only ids are kept.
export function verdictOf(reply: string): ReviewLine['verdict'] {
  const cited = new Set<string>();
  for (const match of reply.matchAll(/(?:^|\\n|\n)\s*`?([SPK]\d{1,2})`?\s*\|/g)) {
    const id = match[1];
    if (id !== undefined && RULE_IDS.includes(id)) cited.add(id);
  }
  if (cited.size > 0) return [...cited].sort((a, b) => RULE_IDS.indexOf(a) - RULE_IDS.indexOf(b));
  if (/(?:^|\\n|\n|")\s*`*none`*\s*(?:$|\\n|\n|")/i.test(reply)) return 'none';
  return 'unparsed';
}

export function reviewLine(verdict: ReviewLine['verdict'], now: Date = new Date()): ReviewLine {
  return { time: now.toISOString(), agent: 'safety-reviewer', verdict };
}

// Every string in a value, at any depth, joined: where a hook event's tool
// result is, and how it is spelled, differs by client and version.
function allText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(allText).join('\n');
  if (typeof value === 'object' && value !== null) return Object.values(value).map(allText).join('\n');
  return '';
}

// A PostToolUse event for a sub-agent call, or a SubagentStop event. Logged
// only when the sub-agent was the safety reviewer.
export function logReview(event: unknown): boolean {
  if (typeof event !== 'object' || event === null) return false;
  const e = event as Record<string, unknown>;
  const input = (typeof e['tool_input'] === 'object' && e['tool_input'] !== null ? e['tool_input'] : {}) as Record<string, unknown>;
  const agent = e['agent_name'] ?? input['name'] ?? input['agent_name'] ?? input['agent'];
  if (agent !== 'safety-reviewer') return false;
  const reply =
    e['last_assistant_message'] ?? e['tool_response'] ?? e['tool_output'] ?? e['tool_result'] ?? e['response'] ?? e['result'];
  const verdict = verdictOf(allText(reply));
  const wrote = append('reviews.jsonl', reviewLine(verdict));
  const outcome: Outcome = verdict === 'none' ? 'pass' : 'finding';
  logHook(event, 'review-ledger', 'PostToolUse', outcome, 0);
  return wrote;
}

function readEvent(): unknown {
  try {
    const text = readFileSync(0, 'utf8');
    return text.trim() === '' ? null : (JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

function main(argv: readonly string[]): void {
  if (process.env['ON_HOLD_LEDGER'] === 'off') return;
  const [mode, ...rest] = argv;
  if (mode === 'hook') {
    const [hook = '', trigger, outcome, files, reason] = rest;
    if (!isOneOf(TRIGGERS, trigger) || !isOneOf(OUTCOMES, outcome)) return;
    const event = process.stdin.isTTY ? null : readEvent();
    logHook(event, hook, trigger, outcome, Number(files), isOneOf(REASONS, reason) ? reason : undefined);
  } else if (mode === 'commit-guard') {
    logCommitGuard(readEvent(), Number(rest[0]), process.env['GUARD_LINE'] ?? '');
  } else if (mode === 'review') {
    logReview(readEvent());
  } else if (mode === 'review-verdict') {
    const value = rest[0] ?? '';
    const verdict = value === 'none' ? 'none' : value.split(',').filter((id) => id !== '');
    append('reviews.jsonl', reviewLine(verdict));
  }
}

const entry = process.argv[1];
if (entry !== undefined && realpathSync(entry) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch {
    // The ledger never fails a hook.
  }
  process.exitCode = 0;
}
