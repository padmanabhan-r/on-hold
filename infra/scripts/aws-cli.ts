// The AWS CLI, for the deploy scripts. The CLI is used rather than an SDK so
// that whatever sign-in the owner used (`aws login`, SSO or an access key)
// works as it is. A value that must stay secret goes in on stdin as
// `--cli-input-json`, never as a command-line argument another process could see.
import { execFileSync } from 'node:child_process';

export const REGION = 'us-east-1';
export const STACK_NAME = 'OnHold';

export function aws(args: readonly string[], input?: unknown): string {
  const full = [...args, '--region', REGION, '--output', 'json', ...(input === undefined ? [] : ['--cli-input-json', 'file:///dev/stdin'])];
  return execFileSync('aws', full, {
    encoding: 'utf8',
    input: input === undefined ? undefined : JSON.stringify(input),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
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
