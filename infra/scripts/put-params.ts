// Puts the call server's keys into Parameter Store, one SecureString per key
// under /on-hold/server/ (the free standard tier), from the repository's
// `.env`. Run it before the first deploy and whenever a key changes:
//
//   node scripts/put-params.ts            # in infra/, signed in to AWS
//   node scripts/put-params.ts --dry-run  # names only: what would be put, what is missing
//
// It never prints a value: only the names it put and the names that are
// missing or empty. The company list comes from COMPANY_LIST, else from the
// file in COMPANY_LIST_FILE, else from apps/server/companies.json, and is put
// as one line of JSON. The server's start script reads these at every start;
// after a change, run scripts/update-server.ts.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KEYS_PATH, OPTIONAL_KEYS, REQUIRED_KEYS, SECRET_KEYS } from '../lib/on-hold-stack.ts';
import { aws, signedInAccount } from './aws-cli.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
// Parameter Store's standard tier holds up to 4 KB a value.
export const MAX_VALUE_CHARS = 4096;

export type Env = Readonly<Record<string, string | undefined>>;

export interface Plan {
  readonly values: ReadonlyMap<string, string>;
  readonly missingRequired: readonly string[];
  readonly missingOptional: readonly string[];
  readonly problems: readonly string[]; // names only
}

export function plan(env: Env, readFile: (path: string) => string | null): Plan {
  const values = new Map<string, string>();
  const problems: string[] = [];
  for (const name of SECRET_KEYS) {
    let value = env[name]?.trim() ?? '';
    if (name === 'COMPANY_LIST' && value === '') {
      const file = env.COMPANY_LIST_FILE?.trim() || `${REPO_ROOT}apps/server/companies.json`;
      value = readFile(file)?.trim() ?? '';
    }
    if (value === '') continue;
    if (name === 'COMPANY_LIST') {
      try {
        value = JSON.stringify(JSON.parse(value));
      } catch {
        problems.push(`${name} is not JSON`);
        continue;
      }
    }
    if (/[\r\n]/.test(value)) problems.push(`${name} spans more than one line`);
    else if (value.length > MAX_VALUE_CHARS) problems.push(`${name} is longer than ${MAX_VALUE_CHARS} characters`);
    else values.set(name, value);
  }
  return {
    values,
    missingRequired: REQUIRED_KEYS.filter((n) => !values.has(n) && !problems.some((p) => p.startsWith(`${n} `))),
    missingOptional: OPTIONAL_KEYS.filter((n) => !values.has(n) && !problems.some((p) => p.startsWith(`${n} `))),
    problems,
  };
}

function main(): number {
  const dryRun = process.argv.includes('--dry-run');
  const envFile = `${REPO_ROOT}.env`;
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const p = plan(process.env, (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null));
  for (const problem of p.problems) console.error(`Problem: ${problem}.`);
  if (p.missingRequired.length > 0) console.error(`Missing or empty, and required: ${p.missingRequired.join(', ')}.`);
  if (p.missingOptional.length > 0) console.log(`Missing or empty, optional: ${p.missingOptional.join(', ')}.`);
  if (p.problems.length > 0 || p.missingRequired.length > 0) {
    console.error('Nothing was put. Fix the names above in .env, then run this again.');
    return 1;
  }
  if (dryRun) {
    console.log(`Would put ${p.values.size} parameters under ${KEYS_PATH}: ${[...p.values.keys()].join(', ')}.`);
    return 0;
  }
  const account = signedInAccount();
  for (const [name, value] of p.values) {
    try {
      aws(['ssm', 'put-parameter'], { Name: `${KEYS_PATH}${name}`, Value: value, Type: 'SecureString', Overwrite: true, Tier: 'Standard' });
    } catch (error) {
      // Only the error's code: an AWS validation message can quote the value.
      const code = /An error occurred \((\w+)\)/.exec(String((error as { stderr?: unknown }).stderr ?? ''))?.[1] ?? 'an unknown error';
      console.error(`Could not put ${name}: ${code}. The ones before it were put.`);
      return 1;
    }
  }
  console.log(`Put ${p.values.size} parameters under ${KEYS_PATH} in account ${account}: ${[...p.values.keys()].join(', ')}.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    // The first line names the command, never a value: values go in on stdin.
    console.error(error instanceof Error ? error.message.split('\n')[0] : 'put-params failed');
    process.exitCode = 1;
  }
}
