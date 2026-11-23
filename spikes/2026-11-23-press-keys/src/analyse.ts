// THROWAWAY spike code. Turns one call's captured timeline into the measures in RESULTS.md.
//
// Timelines: every media frame keeps its arrival time (ms since the call was created) and
// Twilio's own media timestamp (ms since its stream started). "Audio time" for a frame is
// anchor + timestamp, where anchor is the smallest (arrival - timestamp) seen on that stream.
// That removes network jitter, so gaps in audio time are audio Twilio never sent us.

export const SPEECH = 200; // RMS on the 16-bit scale; Twilio's silence is near 0, speech is 1000+

export interface Frame { arr: number; ts: number; e: number; seg: number }
export interface MenuFrame { arr: number; ts: number; e: number; track: 'inbound' | 'outbound' }

export interface Captured {
  candidate: string;
  key: string;
  frames: Frame[];
  menuFrames: MenuFrame[];
  menuKeys: { t: number; digits: string }[];
  pressRequestT?: number;
  speakRequestT?: number;
  transcripts: { t: number; text: string; last: boolean }[];
}

type Span = [number, number];

function anchorOf(frames: { arr: number; ts: number }[]): number {
  let a = Infinity;
  for (const f of frames) a = Math.min(a, f.arr - f.ts);
  return a;
}

/** Spans of audio time we actually received, per stream segment, split at timestamp jumps. */
function coverage(frames: Frame[]): { spans: Span[]; audioT: (f: Frame) => number } {
  const anchors = new Map<number, number>();
  for (const seg of new Set(frames.map((f) => f.seg))) anchors.set(seg, anchorOf(frames.filter((f) => f.seg === seg)));
  const audioT = (f: Frame) => anchors.get(f.seg)! + f.ts;
  const spans: Span[] = [];
  for (const seg of anchors.keys()) {
    const fs = frames.filter((f) => f.seg === seg).sort((a, b) => a.ts - b.ts);
    let start = -1;
    let prev = -1;
    for (const f of fs) {
      const t = audioT(f);
      if (start < 0) start = t;
      else if (t - prev > 40) {
        spans.push([start, prev + 20]);
        start = t;
      }
      prev = t;
    }
    if (start >= 0) spans.push([start, prev + 20]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  return { spans, audioT };
}

function covered(spans: Span[], t: number, slack = 30): boolean {
  return spans.some(([a, b]) => t >= a - slack && t <= b + slack);
}

/** Speech segments (in audio time) from frames, merging silences shorter than mergeMs. */
function speechSegments(times: { t: number; e: number }[], mergeMs = 500): Span[] {
  const out: Span[] = [];
  for (const f of times.filter((x) => x.e > SPEECH).sort((a, b) => a.t - b.t)) {
    const last = out[out.length - 1];
    if (last && f.t - last[1] <= mergeMs) last[1] = f.t + 20;
    else out.push([f.t, f.t + 20]);
  }
  return out.filter(([a, b]) => b - a >= 200);
}

export function analyse(c: Captured) {
  const keys = c.menuKeys.filter((k) => k.digits !== '');
  const keyLoggedT = keys[0]?.t;
  const keyOk = keys.length === 1 && keys[0].digits === c.key;
  const delayMs = keyLoggedT != null && c.pressRequestT != null ? keyLoggedT - c.pressRequestT : null;

  // Our received audio and the gaps in it.
  const { spans, audioT } = coverage(c.frames);
  const gaps: { at: number; ms: number }[] = [];
  for (let i = 1; i < spans.length; i++) {
    const ms = spans[i][0] - spans[i - 1][1];
    if (ms > 0) gaps.push({ at: Math.round(spans[i - 1][1]), ms: Math.round(ms) });
  }
  const press = c.pressRequestT ?? NaN;
  const lostAroundKeyMs = gaps.filter((g) => g.at >= press - 1000 && g.at <= press + 8000).reduce((s, g) => s + g.ms, 0);

  // The test menu's own output, which is the truth of what it said and when.
  const out = c.menuFrames.filter((f) => f.track === 'outbound');
  const outAnchor = anchorOf(out);
  const menuSpeech = out.map((f) => ({ t: outAnchor + f.ts, e: f.e }));

  // Offset between the menu's clock and ours: first speech onset on each side.
  const callerSpeech = c.frames.map((f) => ({ t: audioT(f), e: f.e }));
  const firstMenu = menuSpeech.filter((f) => f.e > SPEECH).sort((a, b) => a.t - b.t)[0]?.t;
  const firstCaller = callerSpeech.filter((f) => f.e > SPEECH).sort((a, b) => a.t - b.t)[0]?.t;
  const offset = firstMenu != null && firstCaller != null ? firstCaller - firstMenu : 0;

  const uncoveredMs = (from: number, to: number) =>
    menuSpeech.filter((f) => f.e > SPEECH && f.t >= from && f.t < to && !covered(spans, f.t + offset)).length * 20;

  const windowEnd = (keyLoggedT ?? press) + 8000;
  const missedMenuSpeechMs = Number.isFinite(press) && spans.length ? uncoveredMs(press - 500, windowEnd) : null;

  // After the key: segment 0 is "You pressed N", segment 1 is the known sentence.
  const after = keyLoggedT != null ? speechSegments(menuSpeech).filter(([a]) => a >= keyLoggedT - 300) : [];
  const pressedPhrase = after[0];
  const sentence = after[1];
  const phraseMissedMs = pressedPhrase && spans.length ? uncoveredMs(pressedPhrase[0], pressedPhrase[1]) : null;
  const sentenceMissedMs = sentence && spans.length ? uncoveredMs(sentence[0], sentence[1]) : null;
  const heardSentence = sentenceMissedMs != null ? sentenceMissedMs <= 40 : null;

  // Did our own audio reach the menu? Its inbound track is what we sent.
  const inbound = c.menuFrames.filter((f) => f.track === 'inbound');
  const loud = (from: number, to: number) => inbound.filter((f) => f.e > SPEECH && f.arr >= from && f.arr < to);
  const spoke = c.speakRequestT != null ? loud(c.speakRequestT, c.speakRequestT + 8000) : [];
  const spokeHeard = c.speakRequestT != null ? spoke.length >= 25 : null;
  const speakDelayMs = spoke.length ? spoke[0].arr - c.speakRequestT! : null;
  const toneAudioAtMenuMs = Number.isFinite(press) ? loud(press, press + 1500).length * 20 : null;

  return {
    candidate: c.candidate,
    key: c.key,
    keysLogged: keys.map((k) => k.digits),
    keyOk,
    delayMs,
    rawAudioFrames: c.frames.length,
    gaps,
    lostAroundKeyMs: spans.length ? lostAroundKeyMs : null,
    missedMenuSpeechMs,
    phraseMs: pressedPhrase ? Math.round(pressedPhrase[1] - pressedPhrase[0]) : null,
    phraseMissedMs,
    sentenceMs: sentence ? Math.round(sentence[1] - sentence[0]) : null,
    sentenceMissedMs,
    heardSentence,
    clockOffsetMs: Math.round(offset),
    spokeHeard,
    speakDelayMs,
    toneAudioAtMenuMs,
    sentenceInTranscript: c.transcripts.length ? c.transcripts.some((x) => /lantern/i.test(x.text)) : null,
  };
}

export type Result = ReturnType<typeof analyse>;
