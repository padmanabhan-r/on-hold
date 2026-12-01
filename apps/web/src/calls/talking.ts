// Who's talking (1 Dec 2026, from the first real helpline call): while you
// listen in, a light for On Hold and one for the company, so you always know
// whose voice you hear. Pure: the page feeds it what arrives and asks it
// what to show at a moment.
//
// - Listen in's audio says who made sound in each 100 ms (the server's
//   Silence_Gate on each track). The page plays that audio LISTEN_DELAY_S
//   late, so the light follows the sound you hear, not the message.
// - A light stays on HOLD_MS after the last sound, so it doesn't flicker
//   between words.
// - Without audio (Listen in off, or a server that sends no speakers), an
//   assistant line said to the company lights On Hold for about as long as
//   the phrase takes to say.
import type { ListenSpeakers } from '@on-hold/protocol';
import { LISTEN_DELAY_S } from './listen-player.ts';

export const HOLD_MS = 350;
export const MESSAGE_MS = 100; // each Listen in message is 100 ms of audio
const DELAY_MS = LISTEN_DELAY_S * 1000;
// A phrase said to the company, when no audio says how long it took.
const CLIP_START_MS = 400; // the clip is made and fetched first
const MS_PER_WORD = 380;
const MIN_PHRASE_MS = 1_200;
// Audio that names the assistant this recently makes the estimate unneeded.
const AUDIO_FRESH_MS = 3_000;

interface Light {
  readonly from: number;
  readonly until: number;
}

export interface Talking {
  readonly assistant: Light | null;
  readonly company: Light | null;
  readonly audioAt: number | null; // when audio with speakers last arrived
}

export const QUIET: Talking = { assistant: null, company: null, audioAt: null };

function extend(light: Light | null, from: number, until: number): Light {
  // Contiguous sound keeps the light's start; a new burst starts it again.
  if (light !== null && from <= light.until) return { from: light.from, until: Math.max(light.until, until) };
  return { from, until };
}

// 100 ms of Listen in audio, arriving at `at` and heard DELAY_MS later.
export function heardAudio(t: Talking, speakers: ListenSpeakers, at: number): Talking {
  const from = at + DELAY_MS;
  const until = from + MESSAGE_MS + HOLD_MS;
  return {
    assistant: speakers.assistant ? extend(t.assistant, from, until) : t.assistant,
    company: speakers.company ? extend(t.company, from, until) : t.company,
    audioAt: at,
  };
}

// The assistant said a phrase to the company (a speech_said line) at `at`.
export function saidPhrase(t: Talking, phrase: string, at: number): Talking {
  if (t.audioAt !== null && at - t.audioAt < AUDIO_FRESH_MS) return t;
  const words = phrase.trim().split(/\s+/).filter((w) => w !== '').length;
  const from = at + CLIP_START_MS;
  return { ...t, assistant: { from, until: from + Math.max(MIN_PHRASE_MS, words * MS_PER_WORD) } };
}

export interface WhoIsTalking {
  readonly assistant: boolean;
  readonly company: boolean;
}

export function whoIsTalking(t: Talking, now: number): WhoIsTalking {
  const on = (l: Light | null): boolean => l !== null && now >= l.from && now < l.until;
  return { assistant: on(t.assistant), company: on(t.company) };
}

// The words a screen reader hears: only when who is talking changes.
export function talkingText(who: WhoIsTalking, companyName: string): string {
  if (who.assistant && who.company) return `On Hold and ${companyName} are both speaking`;
  if (who.assistant) return 'On Hold is speaking';
  if (who.company) return `${companyName} is speaking`;
  return '';
}
