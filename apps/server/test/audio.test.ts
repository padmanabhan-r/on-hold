// The Silence_Gate and the Segments (call-engine Req 7.1 to 7.3), on frames
// just either side of −45 dBFS and on the Fixture_Clips from task 3.
import { DEMO_HELPLINE_CALL } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { CLOSED, MAX_SEGMENT_MS, PRE_ROLL_FRAMES, SEGMENT_GAP_MS, stepSegment, type Segmenter } from '../src/audio/segment.ts';
import { FrameSplitter } from '../src/audio/frames.ts';
import { decodeUlaw, FRAME_BYTES, isSilentFrame, levelDbfs, SILENCE_LEVEL_DBFS, ulawToPcm } from '../src/audio/silence-gate.ts';
import { loadFixture, WHOLE_CALL } from './replay/support/fixture.ts';

// G.711 μ-law codes and their linear values.
function codeFor(value: number): number {
  for (let byte = 0; byte < 256; byte += 1) if (ulawToPcm(byte) === value) return byte;
  throw new Error(`no μ-law code for ${value}`);
}

// The two magnitudes μ-law can carry on either side of Silence_Level.
const threshold = 32768 * 10 ** (SILENCE_LEVEL_DBFS / 20); // ≈ 184.3
const magnitudes = [...new Set(Array.from({ length: 256 }, (_, b) => Math.abs(ulawToPcm(b))))].sort((a, b) => a - b);
const below = magnitudes.filter((m) => m < threshold).at(-1) ?? 0;
const above = magnitudes.find((m) => m > threshold) ?? 0;

// A frame alternating +m and −m: its RMS level is exactly m.
function steadyFrame(m: number): Uint8Array {
  const plus = codeFor(m);
  const minus = codeFor(-m);
  return Uint8Array.from({ length: FRAME_BYTES }, (_, i) => (i % 2 === 0 ? plus : minus));
}

interface Seg {
  readonly fromMs: number;
  readonly toMs: number | null; // null: still open when the audio ended
}

function segments(audio: Uint8Array): Seg[] {
  let s: Segmenter = CLOSED;
  const out: Seg[] = [];
  let from = 0;
  for (let i = 0; i * FRAME_BYTES < audio.length; i += 1) {
    const step = stepSegment(s, { ulaw: String(i), silent: isSilentFrame(audio.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES)) });
    s = step.segmenter;
    if (step.started) from = (i - step.send.length + 1) * 20;
    if (step.ended) out.push({ fromMs: from, toMs: (i + 1) * 20 });
  }
  if (s.open) out.push({ fromMs: from, toMs: null });
  return out;
}

describe('Silence_Gate', () => {
  it('decodes μ-law as G.711 does', () => {
    expect(ulawToPcm(0xff)).toBe(0);
    expect(ulawToPcm(0x7f)).toBe(0);
    expect(ulawToPcm(0x00)).toBe(-32124);
    expect(ulawToPcm(0x80)).toBe(32124);
    // 0x80 to 0x8f step down from 32124 by 1024 (G.711's top segment).
    expect(Array.from(decodeUlaw(Uint8Array.from([0x8f, 0x0f])))).toEqual([16764, -16764]);
  });

  it('marks a frame silent exactly when its RMS level is below −45 dBFS', () => {
    expect(below).toBeLessThan(threshold);
    expect(above).toBeGreaterThan(threshold);
    const quiet = steadyFrame(below);
    const loud = steadyFrame(above);
    expect(levelDbfs(decodeUlaw(quiet))).toBeLessThan(SILENCE_LEVEL_DBFS);
    expect(levelDbfs(decodeUlaw(loud))).toBeGreaterThan(SILENCE_LEVEL_DBFS);
    expect(isSilentFrame(quiet)).toBe(true);
    expect(isSilentFrame(loud)).toBe(false);
    expect(isSilentFrame(new Uint8Array(FRAME_BYTES).fill(0xff))).toBe(true);
  });

  it('cuts any run of bytes into whole 20 ms frames', () => {
    const splitter = new FrameSplitter();
    expect(splitter.push(new Uint8Array(100))).toHaveLength(0);
    const frames = splitter.push(new Uint8Array(300));
    expect(frames.map((f) => f.length)).toEqual([160, 160]);
    expect(splitter.push(new Uint8Array(80))).toHaveLength(1);
  });
});

describe('Segments', () => {
  it('starts with 100 ms of pre-roll and ends after 600 ms of silence', () => {
    let s: Segmenter = CLOSED;
    const silent = { ulaw: 's', silent: true };
    for (let i = 0; i < 8; i += 1) s = stepSegment(s, silent).segmenter;
    const start = stepSegment(s, { ulaw: 'x', silent: false });
    expect(start.started).toBe(true);
    expect(start.send).toEqual([...Array<string>(PRE_ROLL_FRAMES).fill('s'), 'x']);
    s = start.segmenter;
    let ended = 0;
    for (let i = 1; i <= SEGMENT_GAP_MS / 20; i += 1) {
      const step = stepSegment(s, silent);
      s = step.segmenter;
      if (step.ended) ended = i;
    }
    expect(ended).toBe(SEGMENT_GAP_MS / 20);
  });

  it('ends a Segment at 15 s of sound', () => {
    let s: Segmenter = CLOSED;
    let frames = 0;
    for (;;) {
      const step = stepSegment(s, { ulaw: 'x', silent: false });
      s = step.segmenter;
      frames += 1;
      if (step.ended) break;
    }
    expect(frames * 20).toBe(MAX_SEGMENT_MS);
  });

  it('gives no Segment for the silence while the agent listens', () => {
    expect(segments(loadFixture('demo-silence-before-goodbye').audio)).toEqual([]);
  });

  it('hears the hold music as sound throughout, with no silence to end a Segment', () => {
    const music = loadFixture('demo-hold-music-only');
    expect(segments(music.audio)).toEqual([{ fromMs: 0, toMs: null }]);
  });

  it('hears the announcement over the music as one stretch of sound', () => {
    expect(segments(loadFixture('demo-hold-announcement-over-music').audio)).toEqual([{ fromMs: 0, toMs: null }]);
  });

  it("gives the agent's greeting one Segment: 100 ms before its first word to 600 ms after its last", () => {
    const fixture = loadFixture('demo-agent-greeting');
    const greeting = fixture.heard.find((h) => h.constant === 'DEMO_AGENT_GREETING');
    const [seg, ...rest] = segments(fixture.audio);
    expect(rest).toEqual([]);
    expect(greeting).toBeDefined();
    // Word times are batch STT's; the gate works on 20 ms frames, so allow one either side.
    expect(Math.abs((seg?.fromMs ?? 0) - ((greeting?.atMs ?? 0) - 100))).toBeLessThanOrEqual(20);
    expect(Math.abs((seg?.toMs ?? 0) - ((greeting?.endMs ?? 0) + 600))).toBeLessThanOrEqual(40);
  });

  it('on the whole call, covers every line heard and starts no Segment in a recorded silence', () => {
    const fixture = loadFixture(WHOLE_CALL);
    const segs = segments(fixture.audio).map((s) => ({ fromMs: s.fromMs, toMs: s.toMs ?? fixture.durationMs }));
    for (const line of fixture.heard) {
      for (let t = Math.ceil(line.atMs / 20) * 20; t < line.endMs - 20; t += 20) {
        expect(segs.some((s) => s.fromMs <= t && t < s.toMs), `${line.heard.slice(0, 40)} at ${t} ms`).toBe(true);
      }
    }
    const silences = DEMO_HELPLINE_CALL.silences; // ffmpeg silencedetect at −50 dB
    for (const s of segs) {
      for (const quiet of silences) {
        // A Segment may start in a silence only within its pre-roll before the sound.
        if (s.fromMs > quiet.atMs && s.fromMs < quiet.endMs - 120) throw new Error(`Segment at ${s.fromMs} ms starts inside the silence ${quiet.atMs}–${quiet.endMs}`);
      }
    }
    expect(segs.length).toBeGreaterThanOrEqual(8);
  });
});
