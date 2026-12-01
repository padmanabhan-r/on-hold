// The deploy scripts' offline parts: which keys go to Parameter Store, and
// the commands the update runs on the instance.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPTIONAL_KEYS, REQUIRED_KEYS } from '../lib/on-hold-stack.ts';
import { MAX_VALUE_CHARS, plan } from '../scripts/put-params.ts';
import { updateCommands } from '../scripts/update-server.ts';

const full = Object.fromEntries([...REQUIRED_KEYS, ...OPTIONAL_KEYS].map((k) => [k, k === 'COMPANY_LIST' ? '[ {"id": "x"} ]' : `value-of-${k}`]));
const noFile = (): null => null;

test('puts every key that is set, and names the ones missing, required apart from optional', () => {
  const p = plan(full, noFile);
  assert.equal(p.values.size, REQUIRED_KEYS.length + OPTIONAL_KEYS.length);
  assert.deepEqual([p.missingRequired, p.missingOptional, p.problems], [[], [], []]);
  const { ANTHROPIC_API_KEY: _a, SESSION_SECRET: _s, ...some } = full;
  const q = plan({ ...some, TWILIO_AUTH_TOKEN: '   ' }, noFile);
  assert.deepEqual(q.missingRequired, ['TWILIO_AUTH_TOKEN', 'ANTHROPIC_API_KEY']);
  assert.deepEqual(q.missingOptional, ['SESSION_SECRET']);
});

test('the company list is put as one line of JSON, from the variable or else the file', () => {
  assert.equal(plan(full, noFile).values.get('COMPANY_LIST'), '[{"id":"x"}]');
  const { COMPANY_LIST: _c, ...rest } = full;
  const fromFile = plan({ ...rest, COMPANY_LIST_FILE: '/tmp/list.json' }, (path) => (path === '/tmp/list.json' ? '[\n  {"id": "y"}\n]\n' : null));
  assert.equal(fromFile.values.get('COMPANY_LIST'), '[{"id":"y"}]');
  assert.deepEqual(plan({ ...rest, COMPANY_LIST: 'not json' }, noFile).problems, ['COMPANY_LIST is not JSON']);
});

test('refuses a value that spans lines or is too long, naming the key and never the value', () => {
  const p = plan({ ...full, ELEVENLABS_API_KEY: 'a\nb', SESSION_SECRET: 'x'.repeat(MAX_VALUE_CHARS + 1) }, noFile);
  assert.deepEqual(p.problems, ['ELEVENLABS_API_KEY spans more than one line', `SESSION_SECRET is longer than ${MAX_VALUE_CHARS} characters`]);
  for (const problem of p.problems) assert.ok(!problem.includes('a\nb') && !problem.includes('xxxx'));
  assert.deepEqual(p.missingRequired, []);
});

test('the update asks the server for its live calls from inside its container, and restarts only when none is live', () => {
  const script = updateCommands(false).join('\n');
  assert.match(script, /docker exec onhold-server node -e "fetch\('http:\/\/127\.0\.0\.1:8787\/internal\/live-calls'\)/);
  assert.match(script, /if \[ "\$LIVE" != none \] && \[ "\$LIVE" != 0 \] && \[ "0" != 1 \]; then .*exit 3; fi/);
  assert.ok(script.trimEnd().endsWith('/opt/on-hold/start.sh'));
  assert.match(updateCommands(true).join('\n'), /\[ "1" != 1 \]/);
});
