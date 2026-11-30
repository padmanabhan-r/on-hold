// Hand-run, never in CI: saves one Anonymous_Id's demo tree from the recorded
// demo call (DEMO_HELPLINE_CALL, task 3's second proof call, which pressed 2
// then 1 on our own demo helpline), as if that browser had made the call. A
// call it then starts takes the Saved_Route with Send_Digits (Req 5.8, 9.4).
// Used for call-engine task 7's proof call, before STT and the Fast_Model can
// work the menu.
//
//   node apps/server/scripts/seed-demo-tree.ts <anonId>
import { emptyTree, merge, type CallPath } from '@on-hold/menu-map';
import { DEMO_GOAL_LABEL, DEMO_HELPLINE_CALL } from '@on-hold/protocol';
import { storeKeyFor } from '../src/calls/state.ts';
import { FileMenuStore } from '../src/providers/store.ts';

const anonId = process.argv[2] ?? '';
if (!/^[0-9a-f]{32}$/.test(anonId)) {
  console.error('Usage: node apps/server/scripts/seed-demo-tree.ts <32 hex characters>');
  process.exit(2);
}
const call = DEMO_HELPLINE_CALL;
const line = (constant: string) => {
  const found = call.lines.find((l) => l.constant === constant);
  if (found === undefined) throw new Error(`no ${constant} in the fixture`);
  return found;
};
const [key2, key1] = call.keys;
if (key2 === undefined || key1 === undefined) throw new Error('the fixture has no keys');
const at = Date.now() - 3_600_000; // the recorded call, placed an hour ago
const main = line('DEMO_MAIN_MENU.prompt');
const billing = line('DEMO_BILLING_MENU.prompt');
const queue = line('DEMO_QUEUE_INTRO');
// The main menu's Segment began with the fictional-company line, so it was first heard then.
const firstSound = line('DEMO_FICTIONAL_LINE').atMs;
const path: CallPath = {
  companyId: call.companyId,
  steps: [
    { action: { kind: 'connect' }, at, heard: { kind: 'prompt', text: main.text ?? main.heard, heardAt: at + firstSound, confidence: 0.9, goalLabels: [] } },
    { action: { kind: 'key', keys: key2.keys }, at: at + key2.atMs, heard: { kind: 'prompt', text: billing.text ?? billing.heard, heardAt: at + billing.atMs, confidence: 0.9, goalLabels: [] } },
    { action: { kind: 'key', keys: key1.keys }, at: at + key1.atMs, heard: { kind: 'outcome', outcome: 'queue', heardAt: at + queue.atMs, confidence: 1, goalLabels: [DEMO_GOAL_LABEL] } },
  ],
};
const empty = emptyTree(call.companyId);
if (!empty.ok) throw new Error('empty tree');
const merged = merge(empty.value, path);
if (!merged.ok) throw new Error(`merge refused the path: ${merged.error.code}`);
new FileMenuStore().set(storeKeyFor(call.companyId, anonId), merged.value.tree);
console.log(`Saved the demo tree for ${anonId.slice(0, 6)}…: keys ${key2.keys} then ${key1.keys} to the ${DEMO_GOAL_LABEL} queue.`);
