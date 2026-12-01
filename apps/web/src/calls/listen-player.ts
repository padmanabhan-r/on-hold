// Plays Listen in: 100 ms pieces of the call's audio (8 kHz μ-law, base64)
// laid end to end, about half a second behind the call, so a late piece
// doesn't break the sound. Playback only: nothing here records or opens the
// microphone. The audio context is passed in, so tests give their own.
import { decodeMulaw, LISTEN_SAMPLE_RATE, type ListenAudio } from '@on-hold/protocol';

export const LISTEN_DELAY_S = 0.5;
const MAX_BEHIND_S = 1.5; // further behind than this, the player catches up

export interface PlayerContext {
  readonly currentTime: number;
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

export interface ListenPlayer {
  play(audio: ListenAudio): void;
  stop(): void;
}

export function createListenPlayer(context: PlayerContext): ListenPlayer {
  let next = 0;
  let stopped = false;
  void context.resume().catch(() => undefined);
  return {
    play(audio) {
      if (stopped) return;
      const samples = decodeMulaw(base64Bytes(audio.payload));
      if (samples.length === 0) return;
      const buffer = context.createBuffer(1, samples.length, LISTEN_SAMPLE_RATE);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i += 1) channel[i] = (samples[i] ?? 0) / 32768;
      const now = context.currentTime;
      // Start half a second behind; fall back in step if the call runs ahead.
      if (next < now || next > now + MAX_BEHIND_S) next = now + LISTEN_DELAY_S;
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.start(next);
      next += samples.length / LISTEN_SAMPLE_RATE;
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
