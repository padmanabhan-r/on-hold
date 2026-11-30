// Reads a Call_Fixture folder (structure.md): audio.ulaw, events.jsonl and
// README.md under apps/server/test/fixtures/calls/<name>/.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FixtureEvent } from '@on-hold/protocol';
import { SERVER_ROOT } from '../../../src/config.ts';

export const FIXTURES_DIR = join(SERVER_ROOT, 'test/fixtures/calls');

// A word or sound tag batch STT heard on the recording, in ms from the clip's start.
export interface WordEvent {
  readonly type: 'word';
  readonly atMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly logprob: number;
}

export type HeardEvent = Extract<FixtureEvent, { type: 'heard' }>;

export interface Fixture {
  readonly name: string;
  readonly audio: Uint8Array;
  readonly durationMs: number;
  readonly heard: readonly HeardEvent[];
  readonly keys: readonly Extract<FixtureEvent, { type: 'key' }>[];
  readonly words: readonly WordEvent[];
  // A hold clip starts partway through a call. It is replayed after a prelude
  // cut from the whole-call fixture (the queue line), so the engine is on
  // hold when the clip's own audio begins; this many ms of audio come first.
  readonly preludeMs: number;
}

export function fixtureNames(): string[] {
  return readdirSync(FIXTURES_DIR).sort();
}

export function loadFixture(name: string): Fixture {
  const dir = join(FIXTURES_DIR, name);
  const audio = new Uint8Array(readFileSync(join(dir, 'audio.ulaw')));
  const events = readFileSync(join(dir, 'events.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as FixtureEvent | WordEvent);
  const heard = events.filter((e): e is HeardEvent => e.type === 'heard');
  return {
    name,
    audio,
    durationMs: audio.length / 8,
    heard,
    keys: events.filter((e): e is Extract<FixtureEvent, { type: 'key' }> => e.type === 'key'),
    words: events.filter((e): e is WordEvent => e.type === 'word'),
    preludeMs: 0,
  };
}

export const WHOLE_CALL = 'demo-press-2-then-1-hold-then-agent';
// The queue line and the silence after it on the whole call (37.7–41.1 s).
const PRELUDE = { fromMs: 37_700, toMs: 41_100 } as const;

function startsAtAnswer(f: Fixture): boolean {
  return f.heard.some((h) => h.constant === 'DEMO_MAIN_MENU.prompt');
}

// The fixture as the replay plays it: a hold clip gets the queue line first.
export function playable(name: string): Fixture {
  const clip = loadFixture(name);
  if (startsAtAnswer(clip)) return clip;
  const whole = loadFixture(WHOLE_CALL);
  const { fromMs, toMs } = PRELUDE;
  const shift = toMs - fromMs;
  const inside = <T extends { atMs: number; endMs: number }>(e: T): boolean => e.atMs >= fromMs && e.endMs <= toMs;
  const moveBack = <T extends { atMs: number; endMs: number }>(e: T): T => ({ ...e, atMs: e.atMs - fromMs, endMs: e.endMs - fromMs });
  const moveOn = <T extends { atMs: number; endMs: number }>(e: T): T => ({ ...e, atMs: e.atMs + shift, endMs: e.endMs + shift });
  const audio = new Uint8Array(shift * 8 + clip.audio.length);
  audio.set(whole.audio.subarray(fromMs * 8, toMs * 8), 0);
  audio.set(clip.audio, shift * 8);
  return {
    name: clip.name,
    audio,
    durationMs: audio.length / 8,
    heard: [...whole.heard.filter(inside).map(moveBack), ...clip.heard.map(moveOn)],
    keys: clip.keys.map((k) => ({ ...k, atMs: k.atMs + shift })),
    words: [...whole.words.filter(inside).map(moveBack), ...clip.words.map(moveOn)],
    preludeMs: shift,
  };
}
