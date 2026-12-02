// Hand-run, never in CI: makes the demo helpline's clips and hold track.
//
//   node apps/server/scripts/generate-clips.ts
//
// Needs ELEVENLABS_API_KEY (from .env or the shell); the three voices are the
// chosen ones in src/demo-helpline/voices.ts unless ELEVENLABS_MENU_VOICE_ID,
// ELEVENLABS_ASSISTANT_VOICE_ID or ELEVENLABS_AGENT_VOICE_ID is set.
// Calls only ElevenLabs. Each line is spoken as MP3 in the voice of whoever
// says it (text-to-speech convert, https://elevenlabs.io/docs/api-reference/text-to-speech/convert)
// and stored under a hash of its text, voice ID and settings; a clip already stored
// is skipped, so a second run makes no request. The hold track is Eleven Music
// (compose, https://elevenlabs.io/docs/api-reference/music/compose) with the
// first hold message mixed in partway through by ffmpeg, stored as hold.mp3.
// It writes manifest.json with each clip's length and size, checks the size
// budget, and reports the characters ElevenLabs counted.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CLIP_BUDGET_BYTES,
  ClipStore,
  FIXED_CLIP_DIR,
  FIXED_CLIPS,
  fixedClipVoice,
  HOLD_ANNOUNCEMENT,
  PHONE_JOIN_CLIPS,
  HOLD_BUDGET_BYTES,
  HOLD_FILE,
  MANIFEST_FILE,
  readManifest,
  TOTAL_BUDGET_BYTES,
  TTS_MODEL_ID,
  TTS_OUTPUT_FORMAT,
  type ClipManifest,
} from '../src/demo-helpline/clips.ts';
import { ConfigError, loadClipConfig, loadEnvFile } from '../src/config.ts';
import { composeMusic, getSubscription, textToSpeech } from '../src/providers/elevenlabs.ts';

const MUSIC_MODEL_ID = 'music_v2_5';
const MUSIC_OUTPUT_FORMAT = 'mp3_44100_128';
const MUSIC_PROMPT =
  'Gentle, lightly spooky instrumental hold music for a telephone line: a soft music-box and celesta melody ' +
  'over warm strings and pizzicato, a slow waltz feel, calm and friendly with a playful Halloween mood, ' +
  'a clean simple mix that stays clear on a phone line, no vocals.';
// The agent must answer within 75 s of the call being answered (Req 3.4), and
// the hold track must last 30 to 45 s (Req 3.2). The music is as near 40 s
// as fits the clips before it, with this much time kept spare.
const AGENT_DEADLINE_S = 75;
const SPARE_S = 4;
const KEY_GAP_S = 1; // a key pressed about a second after each menu prompt ends
// The assistant's spoken reason, from the end of the prompt to the end of its
// words: it chooses them (about 1.4 s), they are made and played (about 3 s),
// and the helpline hears the pause that ends them (about 1.5 s).
const REASON_ANSWER_S = 6;
// Where the announcement starts, as a share of the music's length.
const ANNOUNCEMENT_AT = 0.4;
// The hold track is cut here, with a short fade, so the agent picks up with
// seconds to spare before the deadline: the composed 34 s music ended in a
// 0.83 s silent tail and put the greeting at about 74.2 s (an estimate).
const HOLD_END_S = 31;
const HOLD_FADE_OUT_S = 0.8;

function seconds(path: string): number {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], {
    encoding: 'utf8',
  });
  const value = Number(probe.stdout.trim());
  if (probe.status !== 0 || !Number.isFinite(value)) throw new Error(`ffprobe could not read ${path}`);
  return Math.round(value * 100) / 100;
}

function ffmpeg(args: readonly string[]): void {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr.slice(0, 500)}`);
}

async function main(): Promise<number> {
  loadEnvFile();
  const config = loadClipConfig();
  const before = await getSubscription(config.elevenLabsApiKey);
  let charactersReported = 0;
  let requests = 0;

  const store = new ClipStore({
    dirs: [FIXED_CLIP_DIR],
    voices: config.voices,
    maker: {
      speak: async (text, voice) => {
        requests++;
        const result = await textToSpeech({
          apiKey: config.elevenLabsApiKey,
          voiceId: voice.id,
          voiceSettings: { ...voice.settings },
          text,
          modelId: TTS_MODEL_ID,
          outputFormat: TTS_OUTPUT_FORMAT,
        });
        charactersReported += result.characterCost ?? 0;
        console.log(`  made: "${text.slice(0, 60)}${text.length > 60 ? '…' : ''}" (${result.characterCost ?? '?'} characters)`);
        return result.audio;
      },
    },
  });

  const { menu, assistant, agent } = config.voices;
  console.log(`Speech clips (menu ${menu.id}, assistant ${assistant.id}, agent ${agent.id}; ${TTS_MODEL_ID}, ${TTS_OUTPUT_FORMAT}):`);
  const clips: Record<string, ClipManifest['clips'][string]> = {};
  // The phone ring's "press 1 to join" is always made too: the server won't
  // start without it, and a run that left it out dropped it from the manifest.
  const phoneJoin = Object.entries(PHONE_JOIN_CLIPS);
  for (const [name, text] of [...Object.entries(FIXED_CLIPS), ['hold-announcement', HOLD_ANNOUNCEMENT] as const, ...phoneJoin]) {
    const voice = fixedClipVoice(name);
    const had = store.has(text, voice);
    const file = await store.ensure(text, voice);
    const path = join(FIXED_CLIP_DIR, file);
    clips[name] = { file, text, voice, seconds: seconds(path), bytes: statSync(path).size };
    if (had) console.log(`  stored already: ${name}`);
  }

  // The hold track's length, from the clips the caller hears before it.
  const lead = (name: string): number => clips[name]?.seconds ?? 0;
  const beforeHold =
    lead('fictional') +
    lead('greeting') +
    lead('menu-main') +
    KEY_GAP_S +
    lead('menu-billing') +
    KEY_GAP_S +
    lead('reason-prompt') +
    REASON_ANSWER_S +
    lead('reason-noted') +
    lead('queue-intro');
  const fitS = Math.floor(AGENT_DEADLINE_S - SPARE_S - beforeHold);
  const musicLengthMs = Math.min(40, Math.max(30, fitS)) * 1000;
  if (fitS < 30) console.warn(`Warning: only ${fitS} s are left for the hold before the 75 s deadline.`);

  const previous = readManifest();
  const announcement = clips['hold-announcement'];
  if (announcement === undefined) throw new Error('no announcement clip');
  const holdPath = join(FIXED_CLIP_DIR, HOLD_FILE);
  const announcementAtS = Math.round((musicLengthMs / 1000) * ANNOUNCEMENT_AT * 10) / 10;
  const holdIsCurrent =
    existsSync(holdPath) &&
    previous !== null &&
    JSON.stringify(previous.voices?.menu) === JSON.stringify(config.voices.menu) &&
    previous.hold.prompt === MUSIC_PROMPT &&
    previous.hold.musicModelId === MUSIC_MODEL_ID &&
    previous.hold.musicLengthMs === musicLengthMs &&
    previous.hold.announcement === HOLD_ANNOUNCEMENT;

  if (holdIsCurrent) {
    console.log('Hold track: stored already.');
  } else {
    console.log(`Hold track: composing ${musicLengthMs / 1000} s with ${MUSIC_MODEL_ID}, instrumental…`);
    requests++;
    const music = await composeMusic({
      apiKey: config.elevenLabsApiKey,
      prompt: MUSIC_PROMPT,
      lengthMs: musicLengthMs,
      modelId: MUSIC_MODEL_ID,
      outputFormat: MUSIC_OUTPUT_FORMAT,
    });
    const work = mkdtempSync(join(tmpdir(), 'on-hold-hold-'));
    try {
      const musicPath = join(work, 'music.mp3');
      writeFileSync(musicPath, music.audio);
      const musicS = seconds(musicPath);
      const speechS = announcement.seconds;
      const from = announcementAtS - 0.4;
      const to = announcementAtS + speechS + 0.4;
      const delayMs = Math.round(announcementAtS * 1000);
      const endS = Math.min(musicS, HOLD_END_S);
      // Duck the music under the announcement, mix, fade in, cut at endS with
      // a short fade out, and save as mono MP3: the phone line is mono 8 kHz,
      // so stereo would only add bytes.
      ffmpeg([
        '-i',
        musicPath,
        '-i',
        join(FIXED_CLIP_DIR, announcement.file),
        '-filter_complex',
        `[0:a]atrim=end=${endS},volume='if(between(t,${from},${to}),0.25,0.8)':eval=frame,afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, endS - HOLD_FADE_OUT_S)}:d=${HOLD_FADE_OUT_S}[m];` +
          `[1:a]adelay=${delayMs}|${delayMs},volume=1.4[v];` +
          '[m][v]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]',
        '-map',
        '[out]',
        '-ac',
        '1',
        '-ar',
        '44100',
        '-b:a',
        '96k',
        holdPath,
      ]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  const manifest: ClipManifest = {
    voices: config.voices,
    ttsModelId: TTS_MODEL_ID,
    clips,
    hold: {
      file: HOLD_FILE,
      seconds: seconds(holdPath),
      bytes: statSync(holdPath).size,
      musicModelId: MUSIC_MODEL_ID,
      musicLengthMs,
      prompt: MUSIC_PROMPT,
      announcement: HOLD_ANNOUNCEMENT,
      announcementAtSeconds: announcementAtS,
    },
  };
  writeFileSync(join(FIXED_CLIP_DIR, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);

  // The size budget.
  const problems: string[] = [];
  for (const [name, clip] of Object.entries(clips)) {
    if (clip.bytes > CLIP_BUDGET_BYTES) problems.push(`${name} is ${kb(clip.bytes)}, over ${kb(CLIP_BUDGET_BYTES)}`);
  }
  if (manifest.hold.bytes > HOLD_BUDGET_BYTES) problems.push(`hold is ${kb(manifest.hold.bytes)}, over ${kb(HOLD_BUDGET_BYTES)}`);
  const stored = readdirSync(FIXED_CLIP_DIR).filter((f) => f.endsWith('.mp3'));
  const total = stored.reduce((sum, f) => sum + statSync(join(FIXED_CLIP_DIR, f)).size, 0);
  if (total > TOTAL_BUDGET_BYTES) problems.push(`all clips are ${kb(total)}, over ${kb(TOTAL_BUDGET_BYTES)}`);

  console.log('\nClips:');
  for (const [name, clip] of Object.entries(clips)) console.log(`  ${name.padEnd(18)} ${clip.seconds.toFixed(2).padStart(6)} s ${kb(clip.bytes).padStart(9)}  ${clip.file}`);
  console.log(`  ${'hold'.padEnd(18)} ${manifest.hold.seconds.toFixed(2).padStart(6)} s ${kb(manifest.hold.bytes).padStart(9)}  ${HOLD_FILE} (announcement at ${announcementAtS} s)`);
  console.log(`  ${stored.length} MP3 files, ${kb(total)} in all`);
  console.log(`Before the hold: ${beforeHold.toFixed(1)} s; agent greets at about ${(beforeHold + manifest.hold.seconds).toFixed(1)} s after answer.`);

  const after = await getSubscription(config.elevenLabsApiKey);
  console.log(`\nElevenLabs requests made: ${requests}`);
  console.log(`Characters reported on text-to-speech responses: ${charactersReported}`);
  if (before !== null && after !== null) {
    console.log(`Account character count: ${before.characterCount} -> ${after.characterCount} (used ${after.characterCount - before.characterCount} of ${after.characterLimit})`);
  } else {
    console.log('Account character count: not readable with this key.');
  }

  if (problems.length > 0) {
    console.error(`\nOver the size budget: ${problems.join('; ')}`);
    return 1;
  }
  return 0;
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : `generate-clips failed: ${String(error)}`);
  process.exitCode = 1;
}
