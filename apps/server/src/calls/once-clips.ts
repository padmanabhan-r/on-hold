// One-time clips (safety.md, "The account or reference number"): the caller's
// Account_Number said to a menu is made for that one call and kept only in
// memory, never in the stored clips. Twilio fetches it by an unguessable
// token; it is gone after a few fetches or two minutes, whichever comes first.
import { randomBytes } from 'node:crypto';

export const ONCE_CLIP_TTL_MS = 120_000;
export const ONCE_CLIP_MAX_READS = 3;
export const ONCE_CLIP_PATH = '/once-clips/';
const TOKEN = /^[0-9a-f]{32}\.mp3$/;

interface Held {
  readonly audio: Uint8Array;
  readonly expiresAtMs: number;
  reads: number;
}

export class OnceClips {
  readonly #clips = new Map<string, Held>();
  readonly #speak: (text: string) => Promise<Uint8Array>;
  readonly #now: () => number;

  constructor(speak: (text: string) => Promise<Uint8Array>, now: () => number = Date.now) {
    this.#speak = speak;
    this.#now = now;
  }

  // Makes the clip and returns the file name it is served under.
  async make(text: string): Promise<string> {
    this.#prune();
    const audio = await this.#speak(text);
    const name = `${randomBytes(16).toString('hex')}.mp3`;
    this.#clips.set(name, { audio, expiresAtMs: this.#now() + ONCE_CLIP_TTL_MS, reads: 0 });
    return name;
  }

  // The clip's audio for one fetch, or null once it is gone.
  take(name: string): Uint8Array | null {
    this.#prune();
    if (!TOKEN.test(name)) return null;
    const held = this.#clips.get(name);
    if (held === undefined) return null;
    held.reads += 1;
    if (held.reads >= ONCE_CLIP_MAX_READS) this.#clips.delete(name);
    return held.audio;
  }

  get size(): number {
    this.#prune();
    return this.#clips.size;
  }

  #prune(): void {
    const now = this.#now();
    for (const [name, held] of this.#clips) if (held.expiresAtMs <= now) this.#clips.delete(name);
  }
}
