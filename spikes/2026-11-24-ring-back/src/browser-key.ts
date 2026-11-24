// THROWAWAY: create or delete the one Twilio resource part B needs, a Standard API key used only
// to sign the browser's access token. The secret stays in data/browser-key.json (git-ignored).
//   node src/browser-key.ts create | status | delete
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, log } from './env.ts';
import { createApiKey, deleteApiKey, fetchApiKey } from './twilio.ts';

const file = path.join(dataDir, 'browser-key.json');
const cmd = process.argv[2];
if (cmd === 'create') {
  if (fs.existsSync(file)) { log('a key already exists; delete it first'); process.exit(1); }
  const k = await createApiKey('on-hold ring-back spike (throwaway)');
  fs.writeFileSync(file, JSON.stringify(k), { mode: 0o600 });
  log(`created Standard API key ${k.sid.slice(0, 4)}…${k.sid.slice(-2)} "on-hold ring-back spike (throwaway)"`);
} else if (cmd === 'status') {
  if (!fs.existsSync(file)) { log('no key file'); process.exit(0); }
  const k = JSON.parse(fs.readFileSync(file, 'utf8'));
  const r = await fetchApiKey(k.sid);
  log(`key ${k.sid.slice(0, 4)}…${k.sid.slice(-2)} exists: "${r.friendly_name}", created ${r.date_created}`);
} else if (cmd === 'delete') {
  const k = JSON.parse(fs.readFileSync(file, 'utf8'));
  await deleteApiKey(k.sid);
  fs.rmSync(file);
  log(`deleted API key ${k.sid.slice(0, 4)}…${k.sid.slice(-2)}`);
} else {
  log('usage: node src/browser-key.ts create | status | delete');
}
