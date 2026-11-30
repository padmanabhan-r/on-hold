// The Fixture_Clips cut from task 3's recording (Req 11.13): one folder per
// clip in DEMO_HELPLINE_CALL, each audio file under 1 MB and the right length,
// its events the protocol's own, and its recorded STT words inside it. The phone check (`pnpm check:phones`)
// scans the text files with every other file.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_HELPLINE_CALL, eventsWithin } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../src/config.ts';

const FIXTURES_DIR = join(SERVER_ROOT, 'test/fixtures/calls');

describe('demo helpline Fixture_Clips', () => {
  it('has one folder for each clip in DEMO_HELPLINE_CALL', () => {
    const folders = readdirSync(FIXTURES_DIR).sort();
    expect(folders).toEqual(DEMO_HELPLINE_CALL.clips.map((clip) => clip.name).sort());
  });

  for (const clip of DEMO_HELPLINE_CALL.clips) {
    describe(clip.name, () => {
      const dir = join(FIXTURES_DIR, clip.name);
      it('holds audio.ulaw, events.jsonl and README.md', () => {
        for (const file of ['audio.ulaw', 'events.jsonl', 'README.md']) expect(existsSync(join(dir, file))).toBe(true);
      });
      it('has 8 bytes of μ-law a millisecond for its window, under 1 MB', () => {
        const bytes = readFileSync(join(dir, 'audio.ulaw')).length;
        expect(bytes).toBe((clip.toMs - clip.fromMs) * 8);
        expect(bytes).toBeLessThan(1_000_000);
      });
      const events = readFileSync(join(dir, 'events.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as { type: string; atMs: number; endMs: number });
      it('keeps the events the protocol fixture gives for its window', () => {
        expect(events.filter((e) => e.type !== 'word')).toEqual(eventsWithin(DEMO_HELPLINE_CALL, clip.fromMs, clip.toMs));
      });
      it("keeps batch STT's words inside the window, in time order", () => {
        const words = events.filter((e) => e.type === 'word');
        expect(words.every((w) => w.atMs >= 0 && w.endMs <= clip.toMs - clip.fromMs && w.atMs <= w.endMs)).toBe(true);
        expect(words.map((w) => w.atMs)).toEqual([...words.map((w) => w.atMs)].sort((a, b) => a - b));
      });
    });
  }
});
