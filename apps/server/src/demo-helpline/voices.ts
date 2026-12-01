// The three voices a demo call is heard in (owner, 1 Dec 2026: the company's
// recorded menu must sound like an automated phone system, and the person who
// picks up must sound like someone else, a real human).
//
// - menu: Cobweb Lane's recorded phone system, the menus, the queue line, the
//   hold announcement and its goodbye. A voice made for this app with
//   ElevenLabs Voice Design: a crisp, evenly paced, slightly synthetic
//   telephone-menu announcer, saved to the account, so it never expires.
// - assistant: On Hold's own lines to a person (the notice, the automated
//   answer, the apology, a spoken menu answer, the phone ring's join prompt).
//   Clear and neutral, and a man's voice, so it stands apart from both others.
// - agent: Morgan, the refunds agent. The most natural, conversational voice
//   of the candidates, at a relaxed pace with lower stability for natural
//   variation.
//
// Each ID can be overridden in config (ELEVENLABS_MENU_VOICE_ID and the rest).
// The two Voice Library voices have a 730-day notice period, past judging.
// https://elevenlabs.io/docs/api-reference/text-to-voice/design
// https://elevenlabs.io/docs/api-reference/text-to-speech/convert#request.body.voice_settings

export type ClipVoice = 'menu' | 'assistant' | 'agent';

export const CLIP_VOICES: readonly ClipVoice[] = ['menu', 'assistant', 'agent'];

export interface VoiceSettings {
  readonly stability: number;
  readonly similarity_boost: number;
  readonly use_speaker_boost: boolean;
}

export interface VoiceChoice {
  readonly id: string;
  readonly settings: VoiceSettings;
}

export type VoiceSet = Readonly<Record<ClipVoice, VoiceChoice>>;

export const DEFAULT_VOICE_IDS: Readonly<Record<ClipVoice, string>> = {
  menu: 'pgGZD0CfzFUtOSy9yJef', // "On Hold - Cobweb Lane phone menu", Voice Design
  assistant: 'HdI8DDQNjJGf1UOh1gG0', // Adam Cross, Voice Library
  agent: 'DODLEQrClDo8wCz460ld', // Lauren, Voice Library, conversational
};

export const VOICE_SETTINGS: Readonly<Record<ClipVoice, VoiceSettings>> = {
  // High stability: the same even, flat delivery every time, like a phone system.
  menu: { stability: 0.9, similarity_boost: 0.75, use_speaker_boost: false },
  assistant: { stability: 0.6, similarity_boost: 0.8, use_speaker_boost: true },
  // Lower stability: natural variation from line to line, as a person talks.
  agent: { stability: 0.35, similarity_boost: 0.8, use_speaker_boost: true },
};

export function voiceSet(ids: Partial<Record<ClipVoice, string>> = {}): VoiceSet {
  const choice = (voice: ClipVoice): VoiceChoice => ({ id: ids[voice] ?? DEFAULT_VOICE_IDS[voice], settings: VOICE_SETTINGS[voice] });
  return { menu: choice('menu'), assistant: choice('assistant'), agent: choice('agent') };
}
