// Hand-run, once: renders the line Morgan says after Join on the recorded
// sample (the preview site places no call, so this one line stands in for her
// voice). Same voice, settings and text-to-speech model as the demo helpline's
// agent clips. Reads ELEVENLABS_API_KEY from the repository's .env and never
// prints it. Writes apps/web/public/audio/morgan-hello.mp3.
//
//   node apps/web/scripts/make-morgan-hello.ts
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const MORGAN_HELLO_TEXT = 'Hi, this is Morgan from refunds at Cobweb Lane. How can I help you tonight?';
const VOICE_ID = 'DODLEQrClDo8wCz460ld'; // Morgan (Lauren), as apps/server/src/demo-helpline/voices.ts
const MODEL_ID = 'eleven_flash_v2_5'; // TTS_MODEL_ID in apps/server/src/demo-helpline/clips.ts
const SETTINGS = { stability: 0.35, similarity_boost: 0.8, use_speaker_boost: true };

const root = fileURLToPath(new URL('../../../', import.meta.url));
process.loadEnvFile(`${root}.env`);
const key = process.env.ELEVENLABS_API_KEY;
if (key === undefined || key === '') {
  console.error('ELEVENLABS_API_KEY is not set in .env.');
  process.exit(1);
}
const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_64`, {
  method: 'POST',
  headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: MORGAN_HELLO_TEXT, model_id: MODEL_ID, voice_settings: SETTINGS }),
});
if (!res.ok) {
  console.error(`Text-to-speech failed: HTTP ${String(res.status)}.`);
  process.exit(1);
}
const out = `${root}apps/web/public/audio/morgan-hello.mp3`;
writeFileSync(out, Buffer.from(await res.arrayBuffer()));
console.log(`Wrote ${out}.`);
