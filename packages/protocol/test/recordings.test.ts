import { readFileSync } from 'node:fs';
import { buildMapView, emptyTree, loadTree, merge, serializeTree, type MenuTree } from '@on-hold/menu-map';
import { describe, expect, it } from 'vitest';
import {
  DEMO_COMPANY_ID,
  DEMO_COMPANY_NAME,
  DEMO_JOIN_WINDOW_SECONDS,
  DEMO_NOTICE,
  FIRST_RECORDING,
  parseCallEvent,
  toCallPath,
  type CallEventType,
  type Recording,
  type RecordingEntry,
} from '../src/index.ts';
import { play } from './support/play.ts';

const RECORDINGS: readonly (readonly [string, Recording])[] = [['First_Recording', FIRST_RECORDING]];
const ENDINGS = ['joined', 'missed'] as const;

function types(entries: readonly RecordingEntry[]): CallEventType[] {
  return entries.map((entry) => entry.event.type);
}

function startTree(): MenuTree {
  const result = emptyTree(DEMO_COMPANY_ID);
  if (!result.ok) throw new Error(`emptyTree failed: ${result.error.rule}`);
  return result.value;
}

// Every string value and every key, at any depth.
function stringsAndKeys(value: unknown): { strings: string[]; keys: string[] } {
  const out = { strings: [] as string[], keys: [] as string[] };
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.strings.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object' && v !== null) {
      for (const [k, inner] of Object.entries(v)) {
        out.keys.push(k);
        walk(inner);
      }
    }
  };
  walk(value);
  return out;
}

describe.each(RECORDINGS)('%s', (_name, recording) => {
  it.each(ENDINGS)('round-trips every Call_Event of the %s call through JSON and the parser (Req 1.6)', (ending) => {
    for (const event of play(recording, ending)) {
      expect(parseCallEvent(JSON.parse(JSON.stringify(event)))).toEqual({ ok: true, value: event });
    }
  });

  it('carries only the Demo_Company and no phone number or audio (Req 1.3, 3.5)', () => {
    expect(recording.companyId).toBe(DEMO_COMPANY_ID);
    const started = [...recording.main, ...recording.joined, ...recording.missed].filter(
      (entry) => entry.event.type === 'call_started',
    );
    expect(started.map((entry) => entry.event)).toEqual([
      { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' },
    ]);
    const { strings, keys } = stringsAndKeys(recording);
    expect(keys.filter((key) => /phone|number|tel|msisdn|caller|^to$|^from$|audio|media/i.test(key))).toEqual([]);
    expect(strings.filter((text) => /\d[\d\s().-]{5,}\d/.test(text))).toEqual([]);
  });

  it('has offsets that never go down, starting with call started at 0', () => {
    for (const list of [recording.main, recording.joined, recording.missed]) {
      const offsets = list.map((entry) => entry.offsetMs);
      expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
      expect(offsets.every((offset) => Number.isInteger(offset) && offset >= 0)).toBe(true);
    }
    expect(recording.main[0]).toMatchObject({ offsetMs: 0, event: { type: 'call_started' } });
  });

  it('has a joined and a missed ending (Req 3.3)', () => {
    expect(recording.joined.map((entry) => entry.event)).toMatchObject([
      { type: 'user_joined' },
      { type: 'call_ended', status: 'ended' },
      { type: 'summary' },
    ]);
    expect(recording.missed.map((entry) => entry.event)).toMatchObject([
      { type: 'transcript_line', speaker: 'assistant', text: expect.stringMatching(/sorry/i) as string },
      { type: 'call_ended', status: 'missed' },
      { type: 'summary' },
    ]);
  });

  it('gives the honesty notice after the person is detected and before either ending (Req 3.6)', () => {
    const detected = types(recording.main).indexOf('person_detected');
    expect(detected).toBeGreaterThanOrEqual(0);
    const notices = recording.main.slice(detected + 1).filter((entry) => {
      const event = entry.event;
      return (
        event.type === 'transcript_line' &&
        event.speaker === 'assistant' &&
        event.text === DEMO_NOTICE &&
        /automated assistant/i.test(event.text) &&
        /for a customer/i.test(event.text) &&
        /is being transcribed until the customer joins/i.test(event.text) &&
        /the customer may be listening/i.test(event.text)
      );
    });
    expect(notices).toHaveLength(1);
  });

  it('quotes the Notice with the DEMO_NOTICE constant (call-engine Req 1.7)', () => {
    expect(DEMO_NOTICE).toBe(
      "Hello, I'm an automated assistant calling for a customer. This call is being transcribed until the customer " +
        'joins, and the customer may be listening. The customer will join in a moment. Is that OK?',
    );
    const quoted = [...recording.main, ...recording.joined, ...recording.missed].filter(
      (entry) => entry.event.type === 'transcript_line' && /automated assistant/i.test(entry.event.text),
    );
    expect(quoted.map((entry) => entry.event)).toEqual([{ type: 'transcript_line', speaker: 'assistant', text: DEMO_NOTICE }]);
  });

  it.each(ENDINGS)('merges the %s call into an empty tree with no Limit_Report or collision (Req 3.4)', (ending) => {
    const path = toCallPath(play(recording, ending));
    if (path === null) throw new Error('expected a Call_Path');
    const merged = merge(startTree(), path);
    if (!merged.ok) throw new Error(`merge failed: ${merged.error.code}`);
    expect(merged.value.limitReports).toEqual([]);
    expect(merged.value.collision).toBeNull();

    // The merged tree is a valid map: it saves and loads, and draws with the path active.
    expect(loadTree(serializeTree(merged.value.tree)).ok).toBe(true);
    const view = buildMapView(merged.value.tree, path);
    if (!view.ok) throw new Error(`buildMapView failed: ${view.error.code}`);
    expect(view.value.nodes.map((node) => [node.kind, node.outcome, node.active])).toEqual([
      ['start', null, true],
      ['prompt', null, true],
      ['prompt', null, true],
      ['outcome', 'person', true],
    ]);
    expect(view.value.nodes.filter((node) => node.here)).toHaveLength(1);
    expect(view.value.edges.map((edge) => edge.action)).toEqual([
      { kind: 'connect' },
      { kind: 'key', keys: '2' },
      { kind: 'key', keys: '1' },
    ]);
  });
});

describe('First_Recording', () => {
  const main = FIRST_RECORDING.main;

  it('works through two menus with one key each, then holds and reaches a person (Req 3.1)', () => {
    const story = types(main).filter((type) =>
      ['call_started', 'menu_heard', 'key_pressed', 'on_hold', 'person_detected', 'speech_said'].includes(type),
    );
    expect(story).toEqual([
      'call_started',
      'menu_heard',
      'key_pressed',
      'menu_heard',
      'key_pressed',
      'on_hold',
      'person_detected',
    ]);
    expect(main.filter((entry) => entry.event.type === 'key_pressed').map((entry) => entry.event)).toMatchObject([
      { keys: '2' },
      { keys: '1' },
    ]);
  });

  it('reaches a person 45 to 75 s in and ends the joined call within 90 s, however late the user joins (Req 3.2)', () => {
    const detectedAt = main.find((entry) => entry.event.type === 'person_detected')?.offsetMs ?? -1;
    expect(detectedAt).toBeGreaterThanOrEqual(45_000);
    expect(detectedAt).toBeLessThanOrEqual(75_000);
    // The ending starts no earlier than the last main entry and no later than the Join_Window's end.
    const latestTrigger = Math.max(main.at(-1)?.offsetMs ?? 0, detectedAt + DEMO_JOIN_WINDOW_SECONDS * 1000);
    expect(latestTrigger + (FIRST_RECORDING.joined.at(-1)?.offsetMs ?? 0)).toBeLessThanOrEqual(90_000);
  });

  it('names the Demo_Company in its greeting', () => {
    expect(main.some((entry) => entry.event.type === 'transcript_line' && entry.event.text.includes(DEMO_COMPANY_NAME))).toBe(
      true,
    );
  });
});

describe('the package', () => {
  it('has @on-hold/menu-map as its only runtime dependency (Req 1.7)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as Record<string, unknown>;
    expect(pkg['dependencies']).toEqual({ '@on-hold/menu-map': 'workspace:*' });
    expect(pkg['peerDependencies']).toBeUndefined();
    expect(pkg['optionalDependencies']).toBeUndefined();
  });

  it('sets the Join_Window to 30 seconds', () => {
    expect(DEMO_JOIN_WINDOW_SECONDS).toBe(30);
  });
});
