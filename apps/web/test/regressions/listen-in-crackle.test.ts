// Regression, from the phone checkpoint call (1 Dec 2026): with Listen in on,
// the call played with a light crackle. Each 100 ms piece was handed to the
// browser as an 8 kHz buffer on a 48 kHz context, so the browser resampled
// every piece on its own. Rendered in Chrome's OfflineAudioContext, the last
// few frames of each piece carry on along the last slope instead of meeting
// the next piece (there is no next sample to interpolate towards): an error
// as large as the signal itself, ten times a second, while the inside of each
// piece matched a one-buffer rendering to 3e-8.
//
// The fake context below renders the way Chrome did: a buffer at the
// context's own rate is copied frame for frame; a buffer at another rate is
// interpolated linearly inside and carried on along its last slope at its end.
// The player must sound the same in pieces as the whole stream played at once,
// with pieces arriving on an uneven network.
import { LISTEN_SAMPLE_RATE, mulawToPcm16, type ListenAudio } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { createListenPlayer, type PlayerContext } from '../../src/calls/listen-player.ts';

const PIECE = LISTEN_SAMPLE_RATE / 10; // 100 ms

interface Scheduled {
  readonly at: number;
  readonly rate: number;
  readonly data: Float32Array;
}

class RenderingContext implements PlayerContext {
  currentTime = 3.2;
  readonly destination = {} as AudioNode;
  readonly scheduled: Scheduled[] = [];
  readonly sampleRate: number;
  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }
  createBuffer(_channels: number, length: number, rate: number): AudioBuffer {
    const data = new Float32Array(length);
    return { length, sampleRate: rate, getChannelData: () => data } as unknown as AudioBuffer;
  }
  createBufferSource(): AudioBufferSourceNode {
    const node = {
      buffer: null as AudioBuffer | null,
      connect: () => undefined,
      start: (at: number) => {
        const buffer = node.buffer as AudioBuffer;
        this.scheduled.push({ at, rate: buffer.sampleRate, data: buffer.getChannelData(0) });
      },
    };
    return node as unknown as AudioBufferSourceNode;
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }

  // The output, frame by frame, from the first scheduled frame.
  render(): { first: number; out: Float64Array } {
    const sr = this.sampleRate;
    const starts = this.scheduled.map((s) => Math.round(s.at * sr));
    const first = Math.min(...starts);
    const ends = this.scheduled.map((s, i) => (starts[i] ?? 0) + Math.round((s.data.length * sr) / s.rate));
    const out = new Float64Array(Math.max(...ends) - first);
    this.scheduled.forEach((s, i) => {
      const start = (starts[i] ?? 0) - first;
      const frames = Math.round((s.data.length * sr) / s.rate);
      const n = s.data.length;
      for (let j = 0; j < frames; j += 1) {
        const t = (j * s.rate) / sr;
        const k = Math.floor(t);
        const f = t - k;
        const a = s.data[k] ?? 0;
        // Past the last sample: on along the last slope, as Chrome rendered it.
        const b = k + 1 < n ? (s.data[k + 1] ?? 0) : a + (a - (s.data[k - 1] ?? a));
        out[start + j] = (out[start + j] ?? 0) + a + (b - a) * f;
      }
    });
    return { first, out };
  }
}

// G.711 μ-law encoder, for a test signal in the call's own format.
function linearToMulaw(sample: number): number {
  let s = Math.max(-32635, Math.min(32635, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (sign !== 0) s = -s;
  s += 0x84;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; exponent -= 1, mask >>= 1);
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

// Two seconds of speech-band tones (300, 1100 and 2900 Hz), as μ-law.
function callAudio(seconds: number): Uint8Array {
  const bytes = new Uint8Array(seconds * LISTEN_SAMPLE_RATE);
  for (let i = 0; i < bytes.length; i += 1) {
    const t = i / LISTEN_SAMPLE_RATE;
    bytes[i] = linearToMulaw(6000 * (Math.sin(2 * Math.PI * 300 * t) + Math.sin(2 * Math.PI * 1100 * t) + Math.sin(2 * Math.PI * 2900 * t)));
  }
  return bytes;
}

function pieces(bytes: Uint8Array): ListenAudio[] {
  const out: ListenAudio[] = [];
  for (let p = 0; p * PIECE < bytes.length; p += 1) {
    const slice = bytes.subarray(p * PIECE, (p + 1) * PIECE);
    out.push({ type: 'listen_audio', callId: 'call-1', seq: p, format: 'mulaw_8000', payload: btoa(String.fromCharCode(...slice)) });
  }
  return out;
}

// The whole stream at once, interpolated linearly onto the output frames.
function whole(bytes: Uint8Array, sampleRate: number, frames: number): Float64Array {
  const x = Array.from(bytes, (b) => mulawToPcm16(b) / 32768);
  const out = new Float64Array(frames);
  for (let j = 0; j < frames; j += 1) {
    const t = (j * LISTEN_SAMPLE_RATE) / sampleRate;
    const k = Math.floor(t);
    const a = x[k] ?? 0;
    const b = x[k + 1] ?? a;
    out[j] = a + (b - a) * (t - k);
  }
  return out;
}

// Up to 300 ms late, the same every run.
function jitter(seq: number): number {
  return ((seq * 7919) % 31) / 100;
}

describe.each([48000, 44100])('Listen in on a %i Hz audio context', (sampleRate) => {
  it('plays the pieces as one unbroken sound, with no click where they meet, on an uneven network', () => {
    const context = new RenderingContext(sampleRate);
    const player = createListenPlayer(context);
    const bytes = callAudio(2);
    const arrivals = 3.2;
    for (const audio of pieces(bytes)) {
      context.currentTime = arrivals + audio.seq * 0.1 + jitter(audio.seq);
      player.play(audio);
    }
    const { out } = context.render();
    // Every frame the pieces cover, but the very last input sample's span.
    const frames = Math.floor(((bytes.length - 1) * sampleRate) / LISTEN_SAMPLE_RATE);
    const expected = whole(bytes, sampleRate, frames);
    let worst = 0;
    let worstAt = -1;
    for (let j = 0; j < frames; j += 1) {
      const error = Math.abs((out[j] ?? 0) - (expected[j] ?? 0));
      if (error > worst) {
        worst = error;
        worstAt = j;
      }
    }
    expect({ worst, worstAt }).toEqual({ worst: expect.closeTo(0, 5) as number, worstAt: expect.any(Number) as number });
    // Each piece starts on a whole frame, right where the one before ended.
    const sr = context.sampleRate;
    context.scheduled.forEach((s, i) => {
      expect(s.at * sr).toBeCloseTo(Math.round(s.at * sr), 6);
      const before = context.scheduled[i - 1];
      if (before !== undefined) expect(Math.round(s.at * sr)).toBe(Math.round(before.at * sr) + Math.round((before.data.length * sr) / before.rate));
    });
  });
});
