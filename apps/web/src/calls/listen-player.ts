// Plays Listen in: 100 ms pieces of the call's audio (8 kHz μ-law, base64)
// laid end to end, about half a second behind the call, so a late piece
// doesn't break the sound. Playback only: nothing here records or opens the
// microphone. The audio context is passed in, so tests give their own.
//
// The pieces are brought up to the context's own sample rate here, as one
// unbroken stream, and each starts on the frame where the last one ended. A
// browser left to resample each 8 kHz piece on its own has no next sample to
// meet at the piece's end and runs on along the last slope: a click ten times
// a second, heard as a crackle.
import { decodeMulaw, LISTEN_SAMPLE_RATE, type ListenAudio } from '@on-hold/protocol';

export const LISTEN_DELAY_S = 0.5;
const MAX_BEHIND_S = 1.5; // further behind than this, the player catches up

export interface PlayerContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNode;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource(): AudioBufferSourceNode;
  resume(): Promise<void>;
  close(): Promise<void>;
}

export function base64Bytes(payload: string): Uint8Array {
  const text = atob(payload);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return bytes;
}

// The call's 8 kHz samples at another rate, interpolated linearly across the
// pieces as if they were one. Positions are kept in whole units (an input
// sample is `outRate` units, an output frame `LISTEN_SAMPLE_RATE` units), so
// nothing drifts however long the call.
export interface Resampler {
  push(samples: Int16Array): Float32Array;
  restart(): void;
}

export function createResampler(outRate: number): Resampler {
  const step = LISTEN_SAMPLE_RATE;
  let last: number | null = null; // the previous piece's last sample, at position 0
  let at = 0; // the next frame's position, in units after `last`
  return {
    push(samples) {
      if (samples.length === 0) return new Float32Array(0);
      // Position 0 is `last` (or, after a restart, this piece's first sample).
      const head = last ?? (samples[0] ?? 0) / 32768;
      const offset = last === null ? 0 : 1;
      const span = (samples.length - 1 + offset) * outRate; // the positions this piece can fill
      const count = at < span ? Math.floor((span - 1 - at) / step) + 1 : 0;
      const out = new Float32Array(count);
      const value = (k: number): number => (k === 0 ? head : (samples[k - offset] ?? 0) / 32768);
      for (let j = 0; j < count; j += 1) {
        const position = at + j * step;
        const k = Math.floor(position / outRate);
        const f = (position - k * outRate) / outRate;
        const a = value(k);
        out[j] = a + (value(k + 1) - a) * f;
      }
      at += count * step - span;
      last = (samples[samples.length - 1] ?? 0) / 32768;
      return out;
    },
    restart() {
      last = null;
      at = 0;
    },
  };
}

export interface ListenPlayer {
  play(audio: ListenAudio): void;
  stop(): void;
}

export function createListenPlayer(context: PlayerContext): ListenPlayer {
  const rate = context.sampleRate;
  const resampler = createResampler(rate);
  let next: number | null = null; // the frame where the next piece starts
  let stopped = false;
  void context.resume().catch(() => undefined);
  return {
    play(audio) {
      if (stopped) return;
      const samples = decodeMulaw(base64Bytes(audio.payload));
      if (samples.length === 0) return;
      const now = context.currentTime;
      // Start half a second behind; fall back in step if the call runs ahead.
      if (next === null || next / rate < now || next / rate > now + MAX_BEHIND_S) {
        next = Math.ceil((now + LISTEN_DELAY_S) * rate);
        resampler.restart();
      }
      const frames = resampler.push(samples);
      if (frames.length === 0) return;
      const buffer = context.createBuffer(1, frames.length, rate);
      buffer.getChannelData(0).set(frames);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.start(next / rate);
      next += frames.length;
    },
    stop() {
      stopped = true;
      void context.close().catch(() => undefined);
    },
  };
}

// The page's own audio context, made from the user's tap; null where the browser has none.
export function browserPlayerContext(): PlayerContext | null {
  const w = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Context = typeof window.AudioContext === 'function' ? window.AudioContext : w.webkitAudioContext;
  if (Context === undefined) return null;
  try {
    return new Context();
  } catch {
    return null;
  }
}
