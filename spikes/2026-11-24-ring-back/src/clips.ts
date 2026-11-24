// THROWAWAY spike code. The spoken clips, made once with our ElevenLabs key and cached in data/clips.
// Premade voices chosen by ID (tech.md), never "the first voice in the account".
import fs from 'node:fs';
import path from 'node:path';
import { env, dataDir } from './env.ts';

const ASSISTANT_VOICE = 'SAz9YHcvj6GT2YYXdXww'; // premade "River": calm, neutral
const HELPLINE_VOICE = 'Xb7hH8MSUJpSbSDYk0k2'; // premade "Alice": a different voice for the test helpline

export const CLIPS = {
  // To the person who answered (safety.md: automated assistant, for a customer, may have been transcribed).
  notice: { voice: ASSISTANT_VOICE, speed: 1.15, text: "Hi, this is an automated assistant calling for a customer. This call may have been transcribed so far. Please hold while I connect you." },
  // To whoever answers the user's phone, before they are connected.
  join: { voice: ASSISTANT_VOICE, text: 'On Hold here. Your call is ready. Press 1 to join.' },
  // To the person who answered, when the user does not join in time.
  apology: { voice: ASSISTANT_VOICE, text: "I'm sorry, the customer couldn't join the call. Thank you for your time. Goodbye." },
  // Played by the test helpline when someone is connected, so the far-to-near direction can be judged.
  beacon: { voice: HELPLINE_VOICE, text: "You're through to the test helpline. Say something, and you'll hear it repeated back." },
} as const;
export type ClipName = keyof typeof CLIPS;

const clipDir = path.join(dataDir, 'clips');

export async function loadClips(): Promise<Record<ClipName, Buffer>> {
  fs.mkdirSync(clipDir, { recursive: true });
  const out = {} as Record<ClipName, Buffer>;
  for (const [name, c] of Object.entries(CLIPS) as [ClipName, (typeof CLIPS)[ClipName]][]) {
    const file = path.join(clipDir, `${name}.ulaw`);
    const meta = path.join(clipDir, `${name}.txt`);
    const speed = 'speed' in c ? c.speed : 1;
    const key = `${c.voice}\n${speed}\n${c.text}`;
    if (fs.existsSync(file) && fs.existsSync(meta) && fs.readFileSync(meta, 'utf8') === key) {
      out[name] = fs.readFileSync(file);
      continue;
    }
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${c.voice}/stream?output_format=ulaw_8000`, {
      method: 'POST',
      headers: { 'xi-api-key': env.elevenLabsKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: c.text, voice_settings: { speed } }),
    });
    if (!res.ok) throw new Error(`text-to-speech for ${name} failed: ${res.status}`);
    out[name] = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(file, out[name]);
    fs.writeFileSync(meta, key);
  }
  return out;
}
