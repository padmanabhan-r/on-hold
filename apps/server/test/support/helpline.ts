// Test support for the demo helpline: a folder of stored stand-in clips, a
// speech maker that counts its requests, and the TwiML context. No network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ClipStore, clipFileName, FIXED_CLIPS, fixedClipVoice, HOLD_FILE, type SpeechMaker } from '../../src/demo-helpline/clips.ts';
import { voiceSet, type ClipVoice } from '../../src/demo-helpline/voices.ts';
import { helplineContext } from '../../src/app.ts';
import type { HelplineContext } from '../../src/demo-helpline/twiml.ts';

// Three stand-in voices, one per speaker, so a test sees which voice a clip is in.
export const TEST_VOICES = voiceSet({ menu: 'TestMenuVoiceAbcdefg', assistant: 'TestAssistantVoiceAb', agent: 'TestAgentVoiceAbcdef' });

// The stored file name of a line in a speaker's voice.
export function testClipFile(text: string, voice: ClipVoice): string {
  return clipFileName(text, TEST_VOICES[voice]);
}
export const TEST_BASE_URL = 'https://demo.example.test';

// A few bytes standing in for an MP3; nothing here plays them.
export const FAKE_MP3 = Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0x00]);

export function storedClipDir(
  lines: readonly (readonly [string, ClipVoice])[] = Object.entries(FIXED_CLIPS).map(([name, text]) => [text, fixedClipVoice(name)] as const),
): string {
  const dir = mkdtempSync(join(tmpdir(), 'on-hold-clips-'));
  for (const [text, voice] of lines) writeFileSync(join(dir, testClipFile(text, voice)), FAKE_MP3);
  writeFileSync(join(dir, HOLD_FILE), FAKE_MP3);
  return dir;
}

export class CountingSpeechMaker implements SpeechMaker {
  requests: string[] = [];
  async speak(text: string): Promise<Uint8Array> {
    // The voice is chosen by the store; three-voices.test.ts checks it.
    this.requests.push(text);
    return FAKE_MP3;
  }
}

export function clipStore(dirs: readonly string[], maker: SpeechMaker | null = null): ClipStore {
  return new ClipStore({ dirs, voices: TEST_VOICES, maker });
}

export function testContext(store: ClipStore): HelplineContext {
  return helplineContext(TEST_BASE_URL, store);
}

export function clipUrlFor(text: string, voice: ClipVoice = 'menu'): string {
  return `${TEST_BASE_URL}/clips/${testClipFile(text, voice)}`;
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
