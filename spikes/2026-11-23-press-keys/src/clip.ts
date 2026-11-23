// THROWAWAY spike code. Makes the "assistant speaks" clip with our own ElevenLabs key, once.
import fs from 'node:fs';
import path from 'node:path';
import { env, dataDir, log } from './env.ts';
import { linearToUlaw } from './audio.ts';

export const CLIP_TEXT = 'This is the On Hold assistant, testing its own voice.';

export async function loadClip(): Promise<{ ulaw: Buffer; source: string }> {
  const file = path.join(dataDir, 'clip.ulaw');
  if (fs.existsSync(file)) return { ulaw: fs.readFileSync(file), source: 'elevenlabs (cached)' };
  if (env.elevenLabsKey) {
    try {
      const voices: any = await (await fetch('https://api.elevenlabs.io/v2/voices?page_size=1', { headers: { 'xi-api-key': env.elevenLabsKey } })).json();
      const voiceId = voices.voices?.[0]?.voice_id;
      if (!voiceId) throw new Error('no voice found');
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream?output_format=ulaw_8000`, {
        method: 'POST',
        headers: { 'xi-api-key': env.elevenLabsKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: CLIP_TEXT }),
      });
      if (!res.ok) throw new Error(`text-to-speech failed: ${res.status}`);
      const ulaw = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, ulaw);
      return { ulaw, source: 'elevenlabs' };
    } catch (err) {
      log('clip: ElevenLabs failed, using a test tone instead:', String(err));
    }
  }
  // Fallback: 1.5 s of a 440 Hz tone, so the speaking check still has something to detect.
  const ulaw = Buffer.alloc(12000);
  for (let i = 0; i < ulaw.length; i++) ulaw[i] = linearToUlaw(6000 * Math.sin((2 * Math.PI * 440 * i) / 8000));
  return { ulaw, source: 'tone (fallback)' };
}
