// The AWS CLI, for the deploy scripts. The CLI is used rather than an SDK so
// that whatever sign-in the owner used (`aws login`, SSO or an access key)
// works as it is. A value that must stay secret goes in as `--cli-input-json`
// from a file only this user can read, in a folder only this user can open,
// deleted as soon as the call returns: never as a command-line argument
// another process could see. (`file:///dev/stdin` is refused in some shells.)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const REGION = 'us-east-1';
export const STACK_NAME = 'OnHold';

export function aws(args: readonly string[], input?: unknown): string {
  const base = [...args, '--region', REGION, '--output', 'json'];
  if (input === undefined) return execFileSync('aws', base, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const dir = mkdtempSync(join(tmpdir(), 'on-hold-'));
  try {
    const file = join(dir, 'input.json');
    writeFileSync(file, JSON.stringify(input), { mode: 0o600 });
    return execFileSync('aws', [...base, '--cli-input-json', `file://${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The account the CLI is signed in to, or a stop naming what to do.
export function signedInAccount(): string {
  try {
    const { Account } = JSON.parse(aws(['sts', 'get-caller-identity'])) as { Account?: string };
    if (typeof Account === 'string' && /^\d{12}$/.test(Account)) return Account;
  } catch {
    // fall through
  }
  throw new Error('The AWS CLI is not signed in. Run `aws login` (or set AWS_PROFILE), then try again.');
}

export function stackOutputs(): Record<string, string> {
  const out = JSON.parse(aws(['cloudformation', 'describe-stacks', '--stack-name', STACK_NAME])) as {
    Stacks: { Outputs?: { OutputKey: string; OutputValue: string }[] }[];
  };
  return Object.fromEntries((out.Stacks[0]?.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]));
}
