// Pure helpers for the hand-run demo call (scripts/call-demo.ts): when it
// presses its keys, the TwiML and create-call request of its own leg, the WAV
// wrapper for the saved μ-law, and the timestamped transcript lines.
import twilio from 'twilio';
import { MENU_GATHER_TIMEOUT_S } from '../demo-helpline/twiml.ts';
import type { TranscriptWord } from '../providers/elevenlabs.ts';
import type { CreateCallParams } from '../providers/twilio.ts';

const { VoiceResponse } = twilio.twiml;

// The recorder presses its keys with <Play digits> in its own TwiML, after
// <Start><Stream>, and never with SendDigits. Twilio plays SendDigits once the
// call connects and runs the call's TwiML only after the last digit, so on
// proof call 1 (30 Nov 2026) the stream started 33.2 s after the helpline
// answered and the recording missed the fictional line, the greeting and both
// menus. https://www.twilio.com/docs/voice/api/call-resource
// https://www.twilio.com/docs/voice/twiml/play (digits: `w` waits 0.5 s)
// https://www.twilio.com/docs/voice/twiml/pause (length: whole seconds > 0)

// Seconds from the call connecting to the helpline's first sound: its webhook
// and the first clip fetch. An estimate: proof call 1 started recording too
// late to measure it; its nearest measure is RESPONSE_S.
export const ANSWER_LEAD_S = 0.6;
// Seconds from a key to the first sound of the helpline's next prompt (its
// Gather action and the clip fetch). Measured: 0.58 s on proof call 1.
export const RESPONSE_S = 0.6;
// Seconds between two clips played one after another. An estimate.
export const CLIP_GAP_S = 0.3;
// Seconds after a prompt's expected end before its key, so the whole prompt
// is heard. The Gather stays open MENU_GATHER_TIMEOUT_S after the prompt, so
// a key this late still lands with seconds to spare.
export const KEY_MARGIN_S = 0.5;
// Measured on proof call 1 (30 Nov 2026), seconds from key 1 (the stream
// started right after it) to the first sound of the agent's greeting: 38.7 s,
// with a 34.04 s hold track and the greeting fetched by a <Redirect> after it.
// The hold started 3.82 s after key 1 (the announcement, mixed in at 13.6 s,
// was heard at 17.42 s), so it ended at 37.86 s, and the greeting clip (0.06 s
// lead-in, first word at 38.70 s) began 0.78 s later. Used only to print the
// expected time.
export const PROOF1_KEY1_TO_AGENT_S = 38.7;
export const PROOF1_HOLD_S = 34.04;
export const PROOF1_HOLD_TO_AGENT_S = 0.78;
// The recorder hangs up this long before TimeLimit, if the helpline hasn't.
export const END_MARGIN_S = 5;
const STEP_S = 0.5; // <Pause> waits whole seconds, `w` adds a half

export interface DemoClipSeconds {
  readonly fictional: number;
  readonly greeting: number;
  readonly menuMain: number;
  readonly menuBilling: number;
  readonly hold: number;
}

// Seconds from key 1 to the agent's greeting, an estimate: proof call 1's
// measure, less what the hold track has been cut by, and with the gap after
// the hold now one clip to the next in the same TwiML (CLIP_GAP_S) instead of
// the Redirect's round trip.
export function key1ToAgentSeconds(holdSeconds: number): number {
  return PROOF1_KEY1_TO_AGENT_S - (PROOF1_HOLD_S - holdSeconds) - (PROOF1_HOLD_TO_AGENT_S - CLIP_GAP_S);
}

export interface KeyStep {
  readonly key: string;
  readonly atSeconds: number; // from the recorder's TwiML starting, a multiple of 0.5
  readonly promptEndsAtSeconds: number; // expected end of the prompt it answers
}

export interface RecorderPlan {
  readonly keys: readonly KeyStep[];
  readonly endsAtSeconds: number; // the recorder's last <Pause> ends here
  readonly expectedAgentAtSeconds: number; // an estimate, from key1ToAgentSeconds
}

const upToStep = (seconds: number): number => Math.ceil(seconds / STEP_S - 1e-9) * STEP_S;

// Keys 2 then 1, each just after its menu prompt ends by the stored clips'
// measured lengths, so every prompt is heard and recorded in full and each
// key lands while its Gather is still open.
export function demoKeyPlan(clips: DemoClipSeconds, timeLimitS: number): RecorderPlan {
  const mainEnds = ANSWER_LEAD_S + clips.fictional + CLIP_GAP_S + clips.greeting + CLIP_GAP_S + clips.menuMain;
  const key2 = upToStep(mainEnds + KEY_MARGIN_S);
  const billingEnds = key2 + RESPONSE_S + clips.menuBilling;
  const key1 = upToStep(billingEnds + KEY_MARGIN_S);
  const keys: KeyStep[] = [
    { key: '2', atSeconds: key2, promptEndsAtSeconds: mainEnds },
    { key: '1', atSeconds: key1, promptEndsAtSeconds: billingEnds },
  ];
  for (const step of keys) {
    if (step.atSeconds - step.promptEndsAtSeconds >= MENU_GATHER_TIMEOUT_S) throw new Error(`key ${step.key} would miss its Gather`);
  }
  const endsAtSeconds = key1 + Math.floor(timeLimitS - END_MARGIN_S - key1);
  if (endsAtSeconds <= key1) throw new Error('TimeLimit is too short for the demo menu');
  return { keys, endsAtSeconds, expectedAgentAtSeconds: key1 + key1ToAgentSeconds(clips.hold) };
}

// The recorder's own leg: first the one-way stream of the inbound audio (what
// the helpline says), then each key as <Play digits> after a wait, then one
// long <Pause> while the hold and the agent play. The helpline hangs up after
// its goodbye; TimeLimit ends the call if nothing else does.
// https://www.twilio.com/docs/voice/twiml/stream
export function recorderTwiml(streamUrl: string, plan: RecorderPlan): string {
  const response = new VoiceResponse();
  response
    .start()
    .stream({ url: streamUrl, track: 'inbound_track' })
    .parameter({ name: 'purpose', value: 'demo-recording' });
  let at = 0;
  for (const step of plan.keys) {
    const wait = step.atSeconds - at;
    const whole = Math.floor(wait);
    if (whole > 0) response.pause({ length: whole });
    response.play({ digits: `${wait - whole >= STEP_S ? 'w' : ''}${step.key}` });
    at = step.atSeconds;
  }
  response.pause({ length: Math.round(plan.endsAtSeconds - at) });
  return response.toString();
}

// The create-call request for the recorder's leg: its TwiML presses the keys,
// so it carries no SendDigits.
export function recorderCallParams(opts: {
  readonly to: string;
  readonly from: string;
  readonly streamUrl: string;
  readonly plan: RecorderPlan;
  readonly timeLimitS: number;
}): CreateCallParams {
  return { to: opts.to, from: opts.from, twiml: recorderTwiml(opts.streamUrl, opts.plan), timeLimitSeconds: opts.timeLimitS };
}

// A WAV header around 8 kHz mono μ-law (format code 7), for batch STT.
export function ulawToWav(ulaw: Uint8Array): Uint8Array {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + ulaw.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(7, 20); // μ-law
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(8000, 24); // sample rate
  header.writeUInt32LE(8000, 28); // bytes per second
  header.writeUInt16LE(1, 32); // block align
  header.writeUInt16LE(8, 34); // bits per sample
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(ulaw.length, 40);
  return Buffer.concat([header, ulaw]);
}

export interface TranscriptLine {
  readonly atSeconds: number;
  readonly text: string;
}

// Words into lines: a new line after a pause of `gapS` or more, and each
// tagged sound, such as [soft piano music], on its own line, so the words
// after a sound get their own start time.
export function transcriptLines(words: readonly TranscriptWord[], gapS = 0.8): TranscriptLine[] {
  const lines: { atSeconds: number; text: string; end: number; sound: boolean }[] = [];
  for (const word of words) {
    if (word.type === 'spacing') continue;
    const start = word.start ?? lines.at(-1)?.end ?? 0;
    const end = word.end ?? start;
    const last = lines.at(-1);
    const sound = word.type === 'audio_event';
    if (sound || last === undefined || last.sound || start - last.end >= gapS) {
      lines.push({ atSeconds: start, text: word.text.trim(), end, sound });
    } else {
      last.text = `${last.text} ${word.text.trim()}`;
      last.end = end;
    }
  }
  return lines.map(({ atSeconds, text }) => ({ atSeconds, text }));
}

export function formatTimestamp(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}
