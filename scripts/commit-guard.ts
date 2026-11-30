// Commit_Guard (call-engine Req 12.2): a Kiro PreToolUse hook on shell tools,
// run through `.kiro/hooks/commit-guard.sh`. Kiro sends the tool call as JSON
// on stdin ({ "cwd", "tool_name", "tool_input": { "command", "cwd" } }).
//
// A command that doesn't run `git commit` passes at once (exit 0). For one
// that does, the guard works out what the commit would hold: the index, plus
// any `git add` earlier in the same command and `git commit -a`, applied to a
// copy of the index so the real one is untouched. It then reads the lines that
// commit adds. It blocks (exit 2, one line on stderr naming the file and never
// the value) when a file is a .env file, or an added line holds a phone number
// (the Phone_Number_Check's patterns) or a value shaped like a key or token.
//
// Not keys, so never flagged: hashes and ids in plain hex (Node_Ids, checksums,
// git SHAs), the Android certificate fingerprint in assetlinks.json (public,
// colon-separated), and fonts or images inlined as base64. A long value counts
// only after a secret-like name (token, secret, password, api key, auth) or in
// a provider's own key shape.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { phoneMatchesInLine } from './phone-patterns.ts';

// Provider key shapes, then a long value assigned to a secret-like name.
const keyPatterns: readonly RegExp[] = [
  /\bsk-(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{20,}/, // Anthropic and similar `sk-` secret keys
  /\bsk_[0-9a-f]{32,}\b/, // ElevenLabs API key
  /\b(?:AC|SK)[0-9a-f]{32}\b/, // Twilio Account SID, Twilio API key SID
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, // AWS access key ID
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, // GitHub token
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // signed JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, // PEM private key
  /xi-api-key["']?\s*[:=]\s*["']?[A-Za-z0-9_]{20,}/i, // ElevenLabs key header with a value
  // A run of 16+ base64 or hex characters, with a digit and a letter, assigned
  // to a name holding token, secret, password, api key, access key, private key or auth.
  /(?:secret|token|passw(?:or)?d|api[_-]?key|access[_-]?key|private[_-]?key|auth)[A-Za-z0-9_-]*["']?\s*[:=]\s*["'`]?(?=[A-Za-z0-9+/_=-]*\d)(?=[A-Za-z0-9+/_=-]*[A-Za-z])[A-Za-z0-9+/_=-]{16,}/i,
];

export type Finding = 'phone' | 'key';

// What, if anything, one added line holds.
export function findingInLine(line: string): Finding | undefined {
  if (phoneMatchesInLine(line).length > 0) return 'phone';
  if (keyPatterns.some((pattern) => pattern.test(line))) return 'key';
  return undefined;
}

// A .env file in any folder, or a file named like `prod.env`. The example
// file, which holds names with empty values, is the one that may be committed.
export function isEnvFile(path: string): boolean {
  const name = basename(path);
  if (name === '.env.example') return false;
  return name === '.env' || name.startsWith('.env.') || name.endsWith('.env');
}

// Splits a shell command into simple commands, each a list of words. Quotes
// and backslashes are honoured; ; & | ( ) ` and newlines end a command. It is
// enough to find git invocations, not a full shell parser.
export function simpleCommands(command: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word = '';
  let inWord = false;
  const endWord = (): void => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endCommand = (): void => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command.charAt(i);
    if (c === "'") {
      const close = command.indexOf("'", i + 1);
      const stop = close === -1 ? command.length : close;
      word += command.slice(i + 1, stop);
      inWord = true;
      i = stop;
    } else if (c === '"') {
      inWord = true;
      for (i++; i < command.length && command.charAt(i) !== '"'; i++) {
        if (command.charAt(i) === '\\' && i + 1 < command.length) i++;
        word += command.charAt(i);
      }
    } else if (c === '\\') {
      if (command.charAt(i + 1) !== '\n') {
        word += command.charAt(i + 1);
        inWord = true;
      }
      i++;
    } else if (';&|()`\n'.includes(c)) {
      endCommand();
    } else if (/\s/.test(c)) {
      endWord();
    } else {
      word += c;
      inWord = true;
    }
  }
  endCommand();
  return commands;
}

interface GitCall {
  readonly dir: string;
  readonly sub: string;
  readonly args: readonly string[];
}

// A simple command as a git call, with `-C <dir>` applied, or undefined.
function asGitCall(words: readonly string[], cwd: string): GitCall | undefined {
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i] ?? '')) i++;
  const program = words[i] ?? '';
  if (program !== 'git' && !program.endsWith('/git')) return undefined;
  let dir = cwd;
  for (i++; i < words.length && (words[i] ?? '').startsWith('-'); i++) {
    const option = words[i];
    if (option === '-C') dir = resolve(dir, words[++i] ?? '.');
    else if (option === '-c' || option === '--git-dir' || option === '--work-tree' || option === '--namespace') i++;
  }
  const sub = words[i];
  return sub === undefined ? undefined : { dir, sub, args: words.slice(i + 1) };
}

// Short options of `git commit` that take a value: the rest of the cluster,
// or else the next word, is that value.
const commitValueOptions = new Set(['m', 'F', 'C', 'c', 't', 'S', 'u']);

// Whether a `git commit` stages modified tracked files itself (-a, --all).
export function commitsAllTracked(args: readonly string[]): boolean {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') return false;
    if (arg === '--all') return true;
    if (!/^-[^-]/.test(arg)) continue;
    for (let j = 1; j < arg.length; j++) {
      const flag = arg.charAt(j);
      if (flag === 'a') return true;
      if (commitValueOptions.has(flag)) {
        if (j === arg.length - 1 && flag !== 'S' && flag !== 'u') i++;
        break;
      }
    }
  }
  return false;
}

function git(dir: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): string {
  const run = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args[0] ?? ''} failed`);
  return run.stdout;
}

interface Block {
  readonly file: string;
  readonly reason: string;
  readonly others: number;
}

const reasons = {
  env: 'is a .env file; keys stay in .env, which is never committed',
  phone: 'holds a phone number that is not masked; write it as +1XXXXXXXXXX',
  key: 'holds a value shaped like an API key or token; keep it in .env',
} as const;

// The files a commit from `dir` would add or change, after `adds` (the
// `git add` calls before it in the same command), checked line by line.
function checkCommit(commit: GitCall, adds: readonly GitCall[]): Block | undefined {
  const top = git(commit.dir, ['rev-parse', '--show-toplevel']).trim();
  const index = resolve(commit.dir, git(commit.dir, ['rev-parse', '--git-path', 'index']).trim());
  const scratch = mkdtempSync(join(tmpdir(), 'commit-guard-'));
  try {
    const scratchIndex = join(scratch, 'index');
    if (existsSync(index)) copyFileSync(index, scratchIndex);
    const env = { ...process.env, GIT_INDEX_FILE: scratchIndex };
    for (const add of adds) {
      const addTop = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: add.dir, encoding: 'utf8' });
      // A failing add stops a `&&` chain before the commit, so its result is ignored here.
      if (addTop.stdout.trim() === top) spawnSync('git', ['add', ...add.args], { cwd: add.dir, env });
    }
    if (commitsAllTracked(commit.args)) spawnSync('git', ['add', '-u'], { cwd: top, env });

    const blocked: { file: string; reason: string }[] = [];
    const names = git(top, ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], env);
    for (const name of names.split('\0')) {
      if (name !== '' && isEnvFile(name)) blocked.push({ file: name, reason: reasons.env });
    }
    const diff = git(
      top,
      ['-c', 'core.quotePath=false', 'diff', '--cached', '--no-color', '--no-ext-diff', '--unified=0',
        '--diff-filter=ACMR', '--src-prefix=a/', '--dst-prefix=b/'],
      env,
    );
    let file: string | undefined;
    let inHunk = false;
    for (const line of diff.split('\n')) {
      if (line.startsWith('diff --git ')) {
        file = undefined;
        inHunk = false;
      } else if (!inHunk && line.startsWith('+++ b/')) {
        file = line.slice(6).replace(/\t$/, '');
      } else if (line.startsWith('@@')) {
        inHunk = true;
      } else if (inHunk && file !== undefined && line.startsWith('+')) {
        const finding = findingInLine(line.slice(1));
        if (finding !== undefined && !blocked.some((b) => b.file === file)) {
          blocked.push({ file, reason: reasons[finding] });
        }
      }
    }
    const first = blocked[0];
    return first === undefined ? undefined : { ...first, others: blocked.length - 1 };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

interface HookEvent {
  readonly cwd?: unknown;
  readonly tool_input?: { readonly command?: unknown; readonly cwd?: unknown };
}

// The guard's decision for one PreToolUse event: an exit code and, when it
// blocks, the one line for stderr.
export function decide(input: string): { code: 0 | 2; line?: string } {
  let event: HookEvent;
  try {
    event = JSON.parse(input) as HookEvent;
  } catch {
    return { code: 0 };
  }
  const command = event.tool_input?.command;
  if (typeof command !== 'string' || !/\bcommit\b/.test(command)) return { code: 0 };
  const base = typeof event.cwd === 'string' ? event.cwd : process.cwd();
  const cwd = typeof event.tool_input?.cwd === 'string' ? resolve(base, event.tool_input.cwd) : base;

  const adds: GitCall[] = [];
  for (const words of simpleCommands(command)) {
    const call = asGitCall(words, cwd);
    if (call === undefined) continue;
    if (call.sub === 'add' || call.sub === 'stage') {
      adds.push(call);
      continue;
    }
    if (call.sub !== 'commit') continue;
    let block: Block | undefined;
    try {
      block = checkCommit(call, adds);
    } catch {
      return { code: 2, line: 'commit-guard: could not read the staged files, so the commit was blocked.' };
    }
    if (block !== undefined) {
      const more = block.others > 0 ? ` (and ${block.others} more file(s))` : '';
      return { code: 2, line: `commit-guard: blocked git commit: ${block.file} ${block.reason}${more}.` };
    }
  }
  return { code: 0 };
}

// Run as a script (not when imported). import.meta.main needs Node 24.2, so compare paths.
const entry = process.argv[1];
if (entry !== undefined && realpathSync(entry) === import.meta.filename) {
  const result = decide(readFileSync(0, 'utf8'));
  if (result.line !== undefined) process.stderr.write(result.line + '\n');
  process.exitCode = result.code;
}
