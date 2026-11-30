// Measured results (call-engine task 25): `node scripts/measure.ts` writes
// docs/results.md from two sources and nothing else, so no number in it is
// typed by hand, and each one states its N:
// - the replay fixtures: every recorded call to our own demo helpline, played
//   through the real call engine with the outside services faked
//   (apps/server/test/replay), as the test suite does;
// - docs/runs.md: the log of real calls, read for the figures it records.
// A figure runs.md doesn't hold yet is written as "not measured yet".
//   node scripts/measure.ts           writes docs/results.md
//   node scripts/measure.ts --check   exits 1 if docs/results.md is out of date
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseMenuOptions, type CallEvent } from '../packages/protocol/src/index.ts';
import { fixtureNames, playable, WHOLE_CALL } from '../apps/server/test/replay/support/fixture.ts';
import { replay, type ReplayResult } from '../apps/server/test/replay/support/replay.ts';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const RUNS = `${REPO_ROOT}docs/runs.md`;
const RESULTS = `${REPO_ROOT}docs/results.md`;

export interface RunsFigures {
  readonly callsPlaced: number | null; // the Real_Call_Run's latest count
  readonly pricedCalls: number | null; // calls behind the latest priced total
  readonly pricedUsd: number | null;
  readonly savedRouteQueueS: number | null; // a saved-route call's stream start after the answer
}

// The figures runs.md records, by the phrases its entries use.
export function readRuns(text: string): RunsFigures {
  const tallies = [...text.matchAll(/\*\*Real_Call_Run so far:\*\* (\d+) of \d+ calls(?:, \$(\d+(?:\.\d+)?) of the)?/g)];
  const last = tallies.at(-1);
  const priced = tallies.filter((m) => m[2] !== undefined).at(-1);
  const saved = /SendDigits` `[W\d#*]+`\. The stream started (\d+(?:\.\d+)?) s after the answer/.exec(text);
  return {
    callsPlaced: last === undefined ? null : Number(last[1]),
    pricedCalls: priced === undefined ? null : Number(priced[1]),
    pricedUsd: priced?.[2] === undefined ? null : Number(priced[2]),
    savedRouteQueueS: saved?.[1] === undefined ? null : Number(saved[1]),
  };
}

interface Row {
  readonly measure: string;
  readonly value: string;
  readonly n: string;
  readonly source: string;
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
const plural = (n: number, one: string, many = `${one}s`): string => `${String(n)} ${n === 1 ? one : many}`;

function eventAt(result: ReplayResult, type: CallEvent['type']): number | null {
  const i = result.events.findIndex((e) => e.type === type);
  return i < 0 ? null : (result.eventTimes[i] ?? null);
}

function promptTexts(result: ReplayResult): string[] {
  return (result.tree?.nodes ?? []).flatMap((n) => (n.kind === 'prompt' ? [n.text] : []));
}

export async function measure(runsText: string): Promise<string> {
  const names = fixtureNames();
  const results: ReplayResult[] = [];
  for (const name of names) results.push(await replay(playable(name)));
  const fixtures = plural(names.length, 'recorded call');

  // Keys: each press against the key the fixture's call planned at that point.
  let pressed = 0;
  let right = 0;
  let withKeys = 0;
  for (const r of results) {
    const presses = r.twilio.filter((a) => a.kind === 'keys');
    if (r.fixture.keys.length > 0) withKeys += 1;
    presses.forEach((p, i) => {
      pressed += 1;
      if (r.fixture.keys[i]?.keys === p.detail) right += 1;
    });
  }

  // Menus: heard on the call, and kept on the saved map.
  const heardMenus = results.flatMap((r) => r.events.flatMap((e) => (e.type === 'menu_heard' ? [e.text] : [])));
  const optionsHeard = heardMenus.reduce((sum, text) => sum + parseMenuOptions(text).length, 0);
  const mappedPrompts = results.flatMap(promptTexts);
  const optionsMapped = mappedPrompts.reduce((sum, text) => sum + parseMenuOptions(text).length, 0);

  // People: a call whose recording holds the simulated agent's greeting has a person on it.
  let withPerson = 0;
  let detected = 0;
  let falseAlarms = 0;
  for (const r of results) {
    const greeting = r.fixture.heard.find((h) => h.constant === 'DEMO_AGENT_GREETING');
    const at = eventAt(r, 'person_detected');
    if (greeting !== undefined) withPerson += 1;
    if (greeting !== undefined && at !== null && at >= greeting.atMs) detected += 1;
    if (at !== null && (greeting === undefined || at < greeting.atMs)) falseAlarms += 1;
  }

  // The whole call: when its queue line began after the answer (the stream
  // started at the answer, so the recording's clock is the call's), and the hold.
  const whole = results.find((r) => r.fixture.name === WHOLE_CALL);
  const queueLine = whole?.fixture.heard.find((h) => h.constant === 'DEMO_QUEUE_INTRO')?.atMs ?? null;
  const onHold = whole === undefined ? null : eventAt(whole, 'on_hold');
  const person = whole === undefined ? null : eventAt(whole, 'person_detected');
  const runs = readRuns(runsText);

  const rows: Row[] = [
    {
      measure: 'Real calls placed by the call engine and the demo helpline',
      value: runs.callsPlaced === null ? 'not measured yet' : String(runs.callsPlaced),
      n: runs.callsPlaced === null ? '-' : plural(runs.callsPlaced, 'call'),
      source: 'docs/runs.md, the latest Real_Call_Run count',
    },
    {
      measure: 'Menu prompts heard',
      value: String(heardMenus.length),
      n: fixtures,
      source: 'replays',
    },
    {
      measure: 'Menu options heard, and kept on the saved map',
      value: `${String(optionsHeard)} heard, ${String(optionsMapped)} on the map`,
      n: `${plural(heardMenus.length, 'prompt')} heard, ${plural(mappedPrompts.length, 'prompt')} on the map`,
      source: 'replays',
    },
    {
      measure: 'Keys pressed, and how many were right',
      value: `${String(right)} of ${String(pressed)} right`,
      n: `${plural(pressed, 'press', 'presses')} on ${plural(withKeys, 'call')} with a menu`,
      source: 'replays',
    },
    {
      measure: 'People detected',
      value: `${String(detected)} of ${String(withPerson)}`,
      n: plural(withPerson, 'call with a person', 'calls with a person'),
      source: 'replays',
    },
    {
      measure: 'False alarms (a person detected on music, a recording or silence)',
      value: String(falseAlarms),
      n: fixtures,
      source: 'replays',
    },
    {
      measure: 'Answer to the queue line, working the menu (a first call)',
      value: queueLine === null ? 'not measured yet' : seconds(queueLine),
      n: '1 call',
      source: `the recording of ${WHOLE_CALL}`,
    },
    {
      measure: 'Answer to the queue line, on the saved route',
      value: runs.savedRouteQueueS === null ? 'not measured yet' : `${runs.savedRouteQueueS.toFixed(1)} s`,
      n: runs.savedRouteQueueS === null ? '-' : '1 call',
      source: 'docs/runs.md, the saved-route call (its first sound was the queue line)',
    },
    {
      measure: 'Seconds saved on the saved route',
      value: queueLine === null || runs.savedRouteQueueS === null ? 'not measured yet' : `${(queueLine / 1000 - runs.savedRouteQueueS).toFixed(1)} s`,
      n: queueLine === null || runs.savedRouteQueueS === null ? '-' : '1 call each way',
      source: 'the two rows above',
    },
    {
      measure: 'Time on hold before the person, replayed',
      value: onHold === null || person === null ? 'not measured yet' : seconds(person - onHold),
      n: '1 call',
      source: `replay of ${WHOLE_CALL}`,
    },
    {
      measure: 'Twilio cost per call',
      value: runs.pricedUsd === null || runs.pricedCalls === null || runs.pricedCalls === 0 ? 'not measured yet' : `$${(runs.pricedUsd / runs.pricedCalls).toFixed(4)}`,
      n: runs.pricedCalls === null ? '-' : `${plural(runs.pricedCalls, 'call')}, $${(runs.pricedUsd ?? 0).toFixed(4)} in all`,
      source: "docs/runs.md, the latest total Twilio has priced",
    },
  ];

  const table = ['| Measure | Value | N | From |', '|---|---|---|---|', ...rows.map((r) => `| ${r.measure} | ${r.value} | ${r.n} | ${r.source} |`)];
  return [
    '# Measured results',
    '',
    'Every number here is written by `node scripts/measure.ts`, from two sources: replays of the recorded calls to our',
    "own demo helpline through the real call engine (`apps/server/test/fixtures/calls/`, the same replays the tests",
    'run), and the log of real calls in [`runs.md`](runs.md). Each states its N. Run the script again after a new',
    'entry in `runs.md`.',
    '',
    ...table,
    '',
    `Recorded calls replayed: ${names.map((n) => `\`${n}\``).join(', ')}.`,
    '',
  ].join('\n');
}

async function main(): Promise<number> {
  const text = await measure(readFileSync(RUNS, 'utf8'));
  if (process.argv.includes('--check')) {
    const current = readFileSync(RESULTS, 'utf8');
    if (current === text) return 0;
    console.error('docs/results.md is out of date: run node scripts/measure.ts');
    return 1;
  }
  writeFileSync(RESULTS, text);
  console.log(`Wrote docs/results.md (${String(text.split('\n').length)} lines).`);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await main();
}
