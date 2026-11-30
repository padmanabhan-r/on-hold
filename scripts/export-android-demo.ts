// Demo export for the native Android app (android-app spec, Req 2). Writes the
// First_Recording and the Map_View after each of its events as JSON assets in
// apps/android-native/app/src/main/assets/demo/, so the app draws the same map
// as the web with no Kotlin port of the menu map.
//
// Run from the repository root with `node scripts/export-android-demo.ts`
// (Node 24 strips the types). The sources below are imported by relative path
// and only read.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { buildMapView, emptyTree, merge, type MapView } from '../packages/menu-map/src/index.ts';
import {
  DEMO_COMPANY_ID,
  FIRST_RECORDING,
  toCallPath,
  type CallEvent,
  type RecordingEntry,
} from '../packages/protocol/src/index.ts';
import { createCallState, reduceCall, type CallState } from '../apps/web/src/calls/call-state.ts';
import { phoneMatchesInLine } from './phone-patterns.ts';

const OUT_DIR = new URL('../apps/android-native/app/src/main/assets/demo/', import.meta.url);
const ENV_FILE = new URL('../.env', import.meta.url);

// One fixed call identifier, so every run writes the same bytes.
const CALL_ID = 'android-demo';

type Branch = 'main' | 'joined' | 'missed';

// The web reducer's state after one Recording entry, with the Call_Events
// delivered up to and including it. checkProperty1 checks these.
interface Snapshot {
  readonly branch: Branch;
  readonly index: number;
  readonly events: readonly CallEvent[];
  readonly state: CallState;
}

interface Fold {
  readonly state: CallState;
  readonly seq: number;
  readonly snapshots: readonly Snapshot[];
}

// One Recording entry as the Call_Event delivered for it: the fixed callId, its
// seq and `at` = base + offsetMs. Both the fold and the Property 1 check use it,
// so they see the same input.
function toEvent(entry: RecordingEntry, seq: number, base: number): CallEvent {
  return { ...entry.event, callId: CALL_ID, at: base + entry.offsetMs, seq };
}

// Wraps each entry as a Call_Event and folds it with the web's reduceCall,
// keeping the state after each.
function fold(start: Fold, branch: Branch, entries: readonly RecordingEntry[], base: number): Fold {
  let { state, seq } = start;
  const snapshots: Snapshot[] = [];
  entries.forEach((entry, index) => {
    const event = toEvent(entry, seq, base);
    seq += 1;
    const next = reduceCall(state, { kind: 'event', event });
    if (next === state) throw new Error(`reduceCall ignored ${branch}[${index}] (${entry.event.type})`);
    state = next;
    snapshots.push({ branch, index, events: state.events, state });
  });
  return { state, seq, snapshots };
}

function buildSnapshots(): Record<Branch, readonly Snapshot[]> {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) throw new Error(`emptyTree refused ${DEMO_COMPANY_ID}: ${tree.error.code}`);
  const initial: Fold = { state: createCallState({ callId: CALL_ID, startTree: tree.value, now: 0 }), seq: 0, snapshots: [] };
  const main = fold(initial, 'main', FIRST_RECORDING.main, 0);
  const base = endingBase();
  return {
    main: main.snapshots,
    joined: fold(main, 'joined', FIRST_RECORDING.joined, base).snapshots,
    missed: fold(main, 'missed', FIRST_RECORDING.missed, base).snapshots,
  };
}

// Ending offsets count from the moment the ending starts, which is never
// before the last main entry. Its `at` starts there, so times keep rising.
function endingBase(): number {
  const lastMain = FIRST_RECORDING.main[FIRST_RECORDING.main.length - 1];
  if (lastMain === undefined) throw new Error('FIRST_RECORDING.main is empty');
  return lastMain.offsetMs;
}

// The Call_Events delivered up to and including each entry of a branch, built
// straight from FIRST_RECORDING. A branch's prefix starts with all of main.
function prefixes(): Record<Branch, readonly (readonly CallEvent[])[]> {
  const mainEvents = FIRST_RECORDING.main.map((entry, index) => toEvent(entry, index, 0));
  const ending = (entries: readonly RecordingEntry[]): CallEvent[][] => {
    const events = entries.map((entry, index) => toEvent(entry, mainEvents.length + index, endingBase()));
    return events.map((_, index) => [...mainEvents, ...events.slice(0, index + 1)]);
  };
  return {
    main: mainEvents.map((_, index) => mainEvents.slice(0, index + 1)),
    joined: ending(FIRST_RECORDING.joined),
    missed: ending(FIRST_RECORDING.missed),
  };
}

// The Map_View for a prefix, built on its own: the Call_Path from toCallPath,
// merged into a fresh empty tree and drawn with buildMapView. Before the first
// menu heard there is no Call_Path, so the view is the start tree's.
function rebuildView(prefix: readonly CallEvent[]): MapView | string {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) return `emptyTree refused the company: ${tree.error.code}`;
  const path = toCallPath(prefix);
  if (path === null) {
    const view = buildMapView(tree.value);
    return view.ok ? view.value : `buildMapView failed: ${view.error.code}`;
  }
  const merged = merge(tree.value, path);
  if (!merged.ok) return `merge failed: ${merged.error.code}`;
  const view = buildMapView(merged.value.tree, path);
  return view.ok ? view.value : `buildMapView failed: ${view.error.code}`;
}

// Property 1 (design.md): at every index of main, joined and missed the
// reducer's view equals the view rebuilt from the prefix, mapError is false,
// and the reducer kept every Call_Event of the prefix.
function checkProperty1(snapshots: Record<Branch, readonly Snapshot[]>): string[] {
  const problems: string[] = [];
  const expected = prefixes();
  for (const branch of ['main', 'joined', 'missed'] as const) {
    const branchPrefixes = expected[branch];
    if (branchPrefixes.length !== snapshots[branch].length) {
      problems.push(`${branch}: ${snapshots[branch].length} snapshot(s) for ${branchPrefixes.length} entries`);
      continue;
    }
    snapshots[branch].forEach((snapshot, index) => {
      const where = `Property 1, ${branch}[${index}]`;
      const prefix = branchPrefixes[index] ?? [];
      if (snapshot.state.mapError) problems.push(`${where}: the reducer set mapError`);
      if (!isDeepStrictEqual(snapshot.events, prefix)) problems.push(`${where}: the reducer's events differ from the prefix`);
      const rebuilt = rebuildView(prefix);
      if (typeof rebuilt === 'string') problems.push(`${where}: ${rebuilt}`);
      else if (!isDeepStrictEqual(snapshot.state.view, rebuilt)) {
        problems.push(`${where}: the reducer's view differs from the rebuilt view`);
      }
    });
  }
  return problems;
}

// JSON with keys in a fixed order (`type` first, so the Kotlin class
// discriminator leads, then the rest in code-unit order), 2-space indent and a
// trailing newline, so re-runs are byte-identical.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort((a, b) => {
    if (a === b) return 0;
    if (a === 'type') return -1;
    if (b === 'type') return 1;
    return a < b ? -1 : 1;
  });
  const out: Record<string, unknown> = {};
  for (const key of keys) out[key] = canonical(record[key]);
  return out;
}

function toJson(value: unknown): string {
  return `${JSON.stringify(canonical(value), null, 2)}\n`;
}

// Key shapes of the services the project uses. Node_Ids are 32 hex digits, so
// a bare hex run is not on this list; the .env values below catch an
// unprefixed token of that shape.
const secretPatterns: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'Anthropic key', pattern: /sk-ant-[A-Za-z0-9_-]{8,}/ },
  { name: 'ElevenLabs key', pattern: /sk_[0-9a-f]{32,}/ },
  { name: 'Twilio SID', pattern: /\b(?:AC|SK|PN|CA)[0-9a-f]{32}\b/ },
  { name: 'AWS access key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'JSON web token', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./ },
];

// Values of 16 or more characters from the local .env, if there is one, so an
// exact key can't slip through. Only the variable's name is ever reported.
function envSecrets(): readonly { readonly name: string; readonly value: string }[] {
  if (!existsSync(ENV_FILE)) return [];
  const found: { name: string; value: string }[] = [];
  for (const line of readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match === null) continue;
    const [, name = '', raw = ''] = match;
    const value = raw.replace(/^(['"])(.*)\1$/, '$2');
    if (value.length >= 16) found.push({ name, value });
  }
  return found;
}

// Every problem in the files about to be written: phone numbers, key shapes and
// .env values. Matches are described, never printed.
function scan(files: ReadonlyMap<string, string>): string[] {
  const problems: string[] = [];
  const fromEnv = envSecrets();
  for (const [name, text] of files) {
    text.split('\n').forEach((line, index) => {
      const where = `${name}:${index + 1}`;
      const phones = phoneMatchesInLine(line).length;
      if (phones > 0) problems.push(`${where}: ${phones} thing(s) shaped like a phone number`);
      for (const { name: kind, pattern } of secretPatterns) {
        if (pattern.test(line)) problems.push(`${where}: matches the ${kind} pattern`);
      }
      for (const secret of fromEnv) {
        if (line.includes(secret.value)) problems.push(`${where}: the value of ${secret.name} from .env`);
      }
    });
  }
  return problems;
}

function viewsOf(snapshots: readonly Snapshot[]): MapView[] {
  return snapshots.map((snapshot) => snapshot.state.view);
}

function main(): number {
  const snapshots = buildSnapshots();
  const files = new Map<string, string>([
    ['recording.json', toJson(FIRST_RECORDING)],
    [
      'map-views.json',
      toJson({ main: viewsOf(snapshots.main), joined: viewsOf(snapshots.joined), missed: viewsOf(snapshots.missed) }),
    ],
  ]);

  // Nothing is written unless every check passes.
  const problems = [...checkProperty1(snapshots), ...scan(files)];
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error(`Android demo export failed: ${problems.length} problem(s). Nothing was written.`);
    return 1;
  }

  mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, text] of files) {
    const url = new URL(name, OUT_DIR);
    writeFileSync(url, text);
    console.log(`Wrote ${fileURLToPath(url)} (${Buffer.byteLength(text)} bytes)`);
  }
  console.log(
    `Entries: main ${snapshots.main.length}, joined ${snapshots.joined.length}, missed ${snapshots.missed.length}.`,
  );
  return 0;
}

process.exitCode = main();
