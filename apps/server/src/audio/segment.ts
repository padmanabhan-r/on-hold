// Segments (call-engine design, "Silence_Gate and segmentation"): a pure step
// over 20 ms Frames already marked silent or not by the Silence_Gate. A
// Segment starts at the first non-silent Frame, with the 5 Frames before it
// as pre-roll, and ends after Segment_Gap of silent Frames or at
// Max_Segment_Length. Only a Segment's Frames go to STT (Req 7.3), and STT is
// committed at its end (Req 6.2).

export const FRAME_MS = 20;
export const PRE_ROLL_FRAMES = 5; // 100 ms
export const SEGMENT_GAP_MS = 600;
export const MAX_SEGMENT_MS = 15_000;

const GAP_FRAMES = SEGMENT_GAP_MS / FRAME_MS;
const MAX_FRAMES = MAX_SEGMENT_MS / FRAME_MS;

export interface Frame {
  readonly ulaw: string; // base64, as the Media Stream sends it
  readonly silent: boolean;
}

export interface Segmenter {
  readonly open: boolean;
  readonly frames: number; // Frames in the open Segment, pre-roll included
  readonly silentRun: number; // silent Frames at the end of the open Segment
  readonly preRoll: readonly string[]; // the last silent Frames while closed
}

export interface SegmentStep {
  readonly segmenter: Segmenter;
  readonly send: readonly string[]; // Frames to send to STT, in order
  readonly started: boolean; // this Frame started a Segment
  readonly ended: boolean; // this Frame ended a Segment: commit STT
}

export const CLOSED: Segmenter = { open: false, frames: 0, silentRun: 0, preRoll: [] };

export function stepSegment(s: Segmenter, frame: Frame): SegmentStep {
  if (!s.open) {
    if (frame.silent) {
      const preRoll = [...s.preRoll, frame.ulaw].slice(-PRE_ROLL_FRAMES);
      return { segmenter: { ...s, preRoll }, send: [], started: false, ended: false };
    }
    const send = [...s.preRoll, frame.ulaw];
    return { segmenter: { open: true, frames: send.length, silentRun: 0, preRoll: [] }, send, started: true, ended: false };
  }
  const frames = s.frames + 1;
  const silentRun = frame.silent ? s.silentRun + 1 : 0;
  const ended = silentRun >= GAP_FRAMES || frames >= MAX_FRAMES;
  const segmenter = ended ? CLOSED : { open: true, frames, silentRun, preRoll: [] };
  return { segmenter, send: [frame.ulaw], started: false, ended };
}
