// A Call_Fixture's text half (call-engine glossary): what was heard on a
// recorded call to our own demo helpline, and when, as plain data. The web
// replay and the server's fixture tests share it. It holds no audio, no phone
// number, no call SID and no key; the trimmed audio lives in
// apps/server/test/fixtures/calls/<fixture-name>/.
import type { DEMO_COMPANY_ID } from './recordings/demo-company.ts';

// Offsets are milliseconds from the start of the recording, which is the
// assistant line's one-way stream of the inbound audio.

export interface HeardLine {
  readonly atMs: number; // first word (speech), or first sound (music)
  readonly endMs: number; // last word ends, or the music stops
  readonly kind: 'speech' | 'music';
  // As batch speech-to-text wrote it, e.g. "press one"; "[music]" for music.
  readonly heard: string;
  // The protocol constant the helpline played, by name, and its text, e.g.
  // "press 1". Null for music.
  readonly constant: string | null;
  readonly text: string | null;
}

// A stretch measured as silent with ffmpeg silencedetect (noise and minimum
// length in `CallFixture.silenceRule`).
export interface QuietSpan {
  readonly atMs: number;
  readonly endMs: number;
}

// A key the recording call pressed with <Play digits>, at the time it planned.
// The stream carries only the helpline's audio, so the tone is not heard.
export interface PlannedKey {
  readonly atMs: number;
  readonly keys: string;
  readonly menu: string; // the constant of the menu it answers
}

// A stretch of the call trimmed into its own fixture folder.
export interface FixtureClip {
  readonly name: string; // the folder under apps/server/test/fixtures/calls/
  readonly fromMs: number; // a multiple of 20 ms, one μ-law frame
  readonly toMs: number;
  readonly covers: string;
}

export interface CallFixtureTimings {
  // Recording start to the agent's first word (Req 3.4: within 75 s of answer).
  readonly agentGreetingAtMs: number;
  // The helpline's webhook arrived this long before the recording started, so
  // the helpline answered at most this long before it.
  readonly webhookBeforeRecordingMs: number;
  readonly hold: QuietSpan; // the hold track as heard, edge to edge
  readonly announcementInHoldMs: number; // the announcement's first word, from the hold's start
  readonly silenceBeforeGoodbye: QuietSpan; // the agent's empty speech Gathers
}

export interface CallFixture {
  readonly name: string;
  readonly companyId: typeof DEMO_COMPANY_ID;
  readonly recordedOn: string; // YYYY-MM-DD, UTC
  readonly durationMs: number;
  readonly sttModel: string;
  readonly silenceRule: string;
  readonly lines: readonly HeardLine[];
  readonly silences: readonly QuietSpan[];
  readonly keys: readonly PlannedKey[];
  readonly timings: CallFixtureTimings;
  readonly clips: readonly FixtureClip[];
}

export type FixtureEvent =
  | { readonly type: 'heard'; readonly atMs: number; readonly endMs: number; readonly kind: HeardLine['kind']; readonly heard: string; readonly constant: string | null }
  | { readonly type: 'silence'; readonly atMs: number; readonly endMs: number }
  | { readonly type: 'key'; readonly atMs: number; readonly keys: string; readonly menu: string };

// The heard lines, silences and keys inside [fromMs, toMs), as offsets from
// fromMs, in time order. Music and silence are cut to the window. A speech
// line must lie wholly inside or wholly outside it, so no line is cut short.
export function eventsWithin(fixture: CallFixture, fromMs: number, toMs: number): FixtureEvent[] {
  const events: FixtureEvent[] = [];
  const inside = (atMs: number, endMs: number): boolean => endMs > fromMs && atMs < toMs;
  const cut = (atMs: number, endMs: number) => ({
    atMs: Math.max(atMs, fromMs) - fromMs,
    endMs: Math.min(endMs, toMs) - fromMs,
  });
  for (const line of fixture.lines) {
    if (!inside(line.atMs, line.endMs)) continue;
    if (line.kind === 'speech' && (line.atMs < fromMs || line.endMs > toMs)) {
      throw new Error(`${fixture.name}: the window ${fromMs}–${toMs} ms cuts the line at ${line.atMs} ms`);
    }
    events.push({ type: 'heard', ...cut(line.atMs, line.endMs), kind: line.kind, heard: line.heard, constant: line.constant });
  }
  for (const span of fixture.silences) {
    if (inside(span.atMs, span.endMs)) events.push({ type: 'silence', ...cut(span.atMs, span.endMs) });
  }
  for (const key of fixture.keys) {
    if (key.atMs >= fromMs && key.atMs < toMs) events.push({ type: 'key', atMs: key.atMs - fromMs, keys: key.keys, menu: key.menu });
  }
  return events.sort((a, b) => a.atMs - b.atMs);
}
