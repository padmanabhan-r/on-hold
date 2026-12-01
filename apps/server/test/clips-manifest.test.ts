// The committed clips manifest agrees with the stored files, and they keep to
// the hold rule (Req 3.2) and the size budget (task 3). Reads files only.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  agentGreetingDelayMs,
  CLIP_BUDGET_BYTES,
  FIXED_CLIP_DIR,
  HOLD_BUDGET_BYTES,
  HOLD_FILE,
  readManifest,
  TOTAL_BUDGET_BYTES,
} from '../src/demo-helpline/clips.ts';

const found = readManifest();
if (found === null) throw new Error('no clips manifest in src/demo-helpline/clips');
const manifest = found;
const size = (file: string): number => statSync(join(FIXED_CLIP_DIR, file)).size;

describe('clips manifest', () => {
  it('gives each stored file its real size, within the budget', () => {
    for (const clip of Object.values(manifest.clips)) {
      expect(size(clip.file)).toBe(clip.bytes);
      expect(clip.bytes).toBeLessThanOrEqual(CLIP_BUDGET_BYTES);
    }
    expect(manifest.hold.file).toBe(HOLD_FILE);
    expect(size(HOLD_FILE)).toBe(manifest.hold.bytes);
    expect(manifest.hold.bytes).toBeLessThanOrEqual(HOLD_BUDGET_BYTES);
    const total = readdirSync(FIXED_CLIP_DIR)
      .filter((f) => f.endsWith('.mp3'))
      .reduce((sum, f) => sum + size(f), 0);
    expect(total).toBeLessThanOrEqual(TOTAL_BUDGET_BYTES);
  });

  it('has a hold track of 30 to 45 s with its announcement inside it', () => {
    const { seconds, announcementAtSeconds } = manifest.hold;
    expect(seconds).toBeGreaterThanOrEqual(30);
    expect(seconds).toBeLessThanOrEqual(45);
    const spoken = manifest.clips['hold-announcement']?.seconds ?? Infinity;
    expect(announcementAtSeconds + spoken).toBeLessThan(seconds);
  });

  it('times the agent greeting from the noted line, the queue message and the hold track', () => {
    const noted = manifest.clips['reason-noted']?.seconds ?? NaN;
    const queueIntro = manifest.clips['queue-intro']?.seconds ?? NaN;
    expect(agentGreetingDelayMs(manifest)).toBe(Math.round((noted + queueIntro + manifest.hold.seconds) * 1000));
  });
});
