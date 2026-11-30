// Test support for the demo helpline: a folder of stored stand-in clips, a
// speech maker that counts its requests, and the TwiML context. No network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ClipStore, clipFileName, FIXED_CLIPS, HOLD_FILE, type SpeechMaker } from '../../src/demo-helpline/clips.ts';
import { helplineContext } from '../../src/app.ts';
import type { HelplineContext } from '../../src/demo-helpline/twiml.ts';

export const TEST_VOICE_ID = 'TestVoiceAbcdefghijk';
export const TEST_BASE_URL = 'https://demo.example.test';

// A few bytes standing in for an MP3; nothing here plays them.
export const FAKE_MP3 = Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0x00]);

export function storedClipDir(texts: readonly string[] = Object.values(FIXED_CLIPS)): string {
  const dir = mkdtempSync(join(tmpdir(), 'on-hold-clips-'));
  for (const text of texts) writeFileSync(join(dir, clipFileName(text, TEST_VOICE_ID)), FAKE_MP3);
  writeFileSync(join(dir, HOLD_FILE), FAKE_MP3);
  return dir;
}

export class CountingSpeechMaker implements SpeechMaker {
  requests: string[] = [];
  async speak(text: string): Promise<Uint8Array> {
    this.requests.push(text);
    return FAKE_MP3;
  }
}

export function clipStore(dirs: readonly string[], maker: SpeechMaker | null = null): ClipStore {
  return new ClipStore({ dirs, voiceId: TEST_VOICE_ID, maker });
}

export function testContext(store: ClipStore): HelplineContext {
  return helplineContext(TEST_BASE_URL, store);
}

export function clipUrlFor(text: string): string {
  return `${TEST_BASE_URL}/clips/${clipFileName(text, TEST_VOICE_ID)}`;
}

// The URLs a TwiML document plays, in order.
export function playedUrls(twiml: string): string[] {
  return [...twiml.matchAll(/<Play>([^<]*)<\/Play>/g)].map((m) => (m[1] ?? '').replace(/&amp;/g, '&'));
}

// The attributes of the first <Gather>, or null.
export function gatherAttributes(twiml: string): Record<string, string> | null {
  const tag = /<Gather\b([^>]*)>|<Gather\b([^>]*)\/>/.exec(twiml);
  if (tag === null) return null;
  const attrs = tag[1] ?? tag[2] ?? '';
  return Object.fromEntries(
    [...attrs.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1] ?? '', (m[2] ?? '').replace(/&amp;/g, '&')]),
  );
}
