// One-time clips (safety.md, "The account or reference number"): a spoken
// Account_Number lives only in memory, behind an unguessable name, and is
// gone after a few fetches or two minutes.
import { describe, expect, it } from 'vitest';
import { ONCE_CLIP_MAX_READS, ONCE_CLIP_TTL_MS, OnceClips } from '../src/calls/once-clips.ts';

describe('OnceClips', () => {
  it('serves a clip by its random name a few times, then never again', async () => {
    const clips = new OnceClips(async (text) => new TextEncoder().encode(`audio of ${text}`));
    const name = await clips.make('4, 4, 7, 1');
    expect(name).toMatch(/^[0-9a-f]{32}\.mp3$/);
    for (let i = 0; i < ONCE_CLIP_MAX_READS; i += 1) expect(clips.take(name)).not.toBeNull();
    expect(clips.take(name)).toBeNull();
    expect(clips.size).toBe(0);
  });

  it('forgets a clip two minutes after it was made, and refuses names it never made', async () => {
    let now = 1_000;
    const clips = new OnceClips(async () => new Uint8Array([1, 2, 3]), () => now);
    const name = await clips.make('A, B, 1');
    now += ONCE_CLIP_TTL_MS;
    expect(clips.take(name)).toBeNull();
    expect(clips.take('../etc/passwd')).toBeNull();
    expect(clips.take(`${'0'.repeat(32)}.mp3`)).toBeNull();
  });
});
