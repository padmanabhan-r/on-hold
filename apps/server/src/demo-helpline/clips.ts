// The demo helpline's clips (call-engine Req 2.7–2.9, 3.2). Every line it says
// is an MP3 in the voice of whoever says it (voices.ts: the phone menu, the
// assistant or Morgan), stored once under a name made from a hash of its text,
// that voice's ID and its settings. A stored clip is served as it is, with no ElevenLabs
// request. The fixed lines are made by the hand-run scripts/generate-clips.ts;
// the simulated agent's own replies are made at call time and stored the same
// way, in a git-ignored cache folder.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEMO_AGENT_GOODBYE,
  DEMO_AGENT_GREETING,
  DEMO_AGENT_SAY_AGAIN,
  DEMO_APOLOGY,
  DEMO_NOTICE,
  DEMO_AGENT_SIMULATED,
  DEMO_BILLING_MENU,
  DEMO_FICTIONAL_LINE,
  DEMO_GOODBYE,
  DEMO_GREETING,
  DEMO_HOLD_MESSAGES,
  DEMO_MAIN_MENU,
  DEMO_QUEUE_INTRO,
  DEMO_REASON_NOTED,
  DEMO_REASON_PROMPT,
  demoClosedLine,
} from '@on-hold/protocol';
import { AUTOMATED_ANSWER_TEXT, CONFIRMATION_TEXT, type FixedClip } from '../calls/state.ts';
import { SERVER_ROOT } from '../config.ts';
import { DEMO_MENUS, type MenuName } from './menus.ts';
import type { ClipVoice, VoiceChoice, VoiceSet } from './voices.ts';

// Where the clips live. The fixed ones are committed; agent replies are not.
export const FIXED_CLIP_DIR = join(SERVER_ROOT, 'src/demo-helpline/clips');
export const LIVE_CLIP_DIR = join(SERVER_ROOT, '.cache/agent-clips');
export const HOLD_FILE = 'hold.mp3';
export const MANIFEST_FILE = 'manifest.json';

// ElevenLabs settings for every speech clip. MP3 because <Play> needs a
// playable file (design: Facts checked). Flash v2.5 is the low-latency model,
// so a live agent reply and a stored line come from the same model.
// https://elevenlabs.io/docs/overview/models
export const TTS_MODEL_ID = 'eleven_flash_v2_5';
export const TTS_OUTPUT_FORMAT = 'mp3_44100_128';

// Size budget (task 3): each clip at most 200 KB, the hold track at most 1 MB,
// all stored clips together at most 3 MB.
export const CLIP_BUDGET_BYTES = 200 * 1024;
export const HOLD_BUDGET_BYTES = 1024 * 1024;
export const TOTAL_BUDGET_BYTES = 3 * 1024 * 1024;

const CLIP_NAME = /^[0-9a-f]{24}\.mp3$/;

export function clipFileName(text: string, voice: VoiceChoice): string {
  const key = `${voice.id}\n${JSON.stringify(voice.settings)}\n${text}`;
  return `${createHash('sha256').update(key).digest('hex').slice(0, 24)}.mp3`;
}

export function isServableClipName(name: string): boolean {
  return CLIP_NAME.test(name) || name === HOLD_FILE;
}

// The "closed in this demo" line for each offered key that leads nowhere.
function closedLines(menu: MenuName): Record<string, string> {
  const lines: Record<string, string> = {};
  const { menu: shape, next } = DEMO_MENUS[menu];
  for (const option of shape.options) {
    if (next[option.key] === undefined) lines[`closed-${menu}-${option.key}`] = demoClosedLine(option.label);
  }
  return lines;
}

// Every fixed line the helpline and the agent say, by name.
export const FIXED_CLIPS: Readonly<Record<string, string>> = {
  fictional: DEMO_FICTIONAL_LINE,
  greeting: DEMO_GREETING,
  'menu-main': DEMO_MAIN_MENU.prompt,
  'menu-billing': DEMO_BILLING_MENU.prompt,
  ...closedLines('main'),
  ...closedLines('billing'),
  'reason-prompt': DEMO_REASON_PROMPT,
  'reason-noted': DEMO_REASON_NOTED,
  'queue-intro': DEMO_QUEUE_INTRO,
  'agent-greeting': DEMO_AGENT_GREETING,
  'agent-simulated': DEMO_AGENT_SIMULATED,
  'agent-say-again': DEMO_AGENT_SAY_AGAIN,
  'agent-goodbye': DEMO_AGENT_GOODBYE,
  goodbye: DEMO_GOODBYE,
  // The only four things the Call_Engine says to a person (call-engine Req 8.5).
  'engine-confirmation': CONFIRMATION_TEXT,
  'engine-notice': DEMO_NOTICE,
  'engine-automated-answer': AUTOMATED_ANSWER_TEXT,
  'engine-apology': DEMO_APOLOGY,
};

// Who says each fixed clip: Morgan's lines, the Call_Engine's lines and the
// phone ring's prompt are the assistant's; the rest is the company's phone menu.
export function fixedClipVoice(name: string): ClipVoice {
  if (name.startsWith('agent-')) return 'agent';
  if (name.startsWith('engine-') || name === 'join-prompt') return 'assistant';
  return 'menu';
}

// The phone ring's "press 1 to join" (task 15), said to the user on their own
// phone. Made only when sign-in is set up:
//   node apps/server/scripts/generate-clips.ts --phone-join
export const JOIN_PROMPT_TEXT = 'This is On Hold. A person has answered your call. Press 1 to join.';
export const PHONE_JOIN_CLIPS: Readonly<Record<string, string>> = { 'join-prompt': JOIN_PROMPT_TEXT };

// The text of each clip the Call_Engine plays to a person.
export const ENGINE_CLIP_TEXT: Readonly<Record<FixedClip, string>> = {
  confirmation: CONFIRMATION_TEXT,
  notice: DEMO_NOTICE,
  automated_answer: AUTOMATED_ANSWER_TEXT,
  apology: DEMO_APOLOGY,
};

// Spoken in the phone menu's voice and mixed into the hold music partway through (Req 3.2).
export const HOLD_ANNOUNCEMENT = DEMO_HOLD_MESSAGES[0] ?? '';

// Written by generate-clips.ts next to the clips: what was made, how long it
// plays and how big it is. call-demo.ts reads the durations to time its keys.
export interface ClipManifest {
  readonly voices: Readonly<Record<ClipVoice, VoiceChoice>>;
  readonly ttsModelId: string;
  readonly clips: Readonly<Record<string, { file: string; text: string; voice: ClipVoice; seconds: number; bytes: number }>>;
  readonly hold: {
    readonly file: string;
    readonly seconds: number;
    readonly bytes: number;
    readonly musicModelId: string;
    readonly musicLengthMs: number;
    readonly prompt: string;
    readonly announcement: string;
    readonly announcementAtSeconds: number;
  };
}

export function readManifest(dir = FIXED_CLIP_DIR): ClipManifest | null {
  const path = join(dir, MANIFEST_FILE);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as ClipManifest) : null;
}

// Milliseconds the noted line, the queue message and the hold track play
// before the agent's greeting, by their stored lengths, or null if the
// manifest lacks one.
export function agentGreetingDelayMs(manifest: ClipManifest): number | null {
  const noted = manifest.clips['reason-noted']?.seconds;
  const queueIntro = manifest.clips['queue-intro']?.seconds;
  const hold = manifest.hold.seconds;
  if (noted === undefined || queueIntro === undefined || ![noted, queueIntro, hold].every(Number.isFinite)) return null;
  return Math.round((noted + queueIntro + hold) * 1000);
}

export interface SpeechMaker {
  speak(text: string, voice: VoiceChoice): Promise<Uint8Array>;
}

// Stored clips in one or more folders. `ensure` makes a missing clip in the
// first folder; a clip found in any folder is used with no request.
export class ClipStore {
  readonly #dirs: readonly string[];
  readonly #voices: VoiceSet;
  readonly #maker: SpeechMaker | null;
  #holdVersion: { key: string; version: string } | null = null;

  constructor(opts: { dirs: readonly string[]; voices: VoiceSet; maker: SpeechMaker | null }) {
    this.#dirs = opts.dirs;
    this.#voices = opts.voices;
    this.#maker = opts.maker;
  }

  fileName(text: string, voice: ClipVoice): string {
    return clipFileName(text, this.#voices[voice]);
  }

  // The stored file for a servable name, or null.
  pathOf(name: string): string | null {
    if (!isServableClipName(name)) return null;
    for (const dir of this.#dirs) {
      const path = join(dir, name);
      if (existsSync(path)) return path;
    }
    return null;
  }

  has(text: string, voice: ClipVoice): boolean {
    return this.pathOf(this.fileName(text, voice)) !== null;
  }

  // The first 12 hex digits of the stored hold track's SHA-256, or null if
  // there is none. Read again only when the file's size or time changes.
  holdVersion(): string | null {
    const path = this.pathOf(HOLD_FILE);
    if (path === null) return null;
    const { size, mtimeMs } = statSync(path);
    const key = `${path}\n${size}\n${mtimeMs}`;
    if (this.#holdVersion?.key !== key) {
      this.#holdVersion = { key, version: createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12) };
    }
    return this.#holdVersion.version;
  }

  // The clip's file name, making and storing the clip first if it is missing.
  async ensure(text: string, voice: ClipVoice): Promise<string> {
    const name = this.fileName(text, voice);
    if (this.pathOf(name) !== null) return name;
    const dir = this.#dirs[0];
    if (this.#maker === null || dir === undefined) throw new Error(`no stored clip for "${text.slice(0, 40)}"`);
    const audio = await this.#maker.speak(text, this.#voices[voice]);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, name);
    writeFileSync(`${path}.part`, audio);
    renameSync(`${path}.part`, path);
    return name;
  }

  // Fixed clips (by name) with no stored file, plus the hold track if missing.
  missingFixed(): string[] {
    const missing = Object.entries(FIXED_CLIPS)
      .filter(([name, text]) => !this.has(text, fixedClipVoice(name)))
      .map(([name]) => name);
    if (this.pathOf(HOLD_FILE) === null) missing.push('hold');
    return missing;
  }
}
