// Turns a Recording into the Call_Events a call would deliver, stamped as if
// each arrived exactly at its offset: the main entries, then one ending
// triggered at `endingAt` (by default the last main offset).
import type { CallEvent, Recording } from '../../src/index.ts';

export const TEST_CALL_ID = 'demo-call-1';

export function play(recording: Recording, ending: 'joined' | 'missed', endingAt?: number): CallEvent[] {
  const lastMain = recording.main.at(-1)?.offsetMs ?? 0;
  const trigger = endingAt ?? lastMain;
  const entries = [
    ...recording.main,
    ...recording[ending].map((entry) => ({ ...entry, offsetMs: trigger + entry.offsetMs })),
  ];
  return entries.map(
    (entry, seq): CallEvent => ({ ...entry.event, callId: TEST_CALL_ID, at: entry.offsetMs, seq }) as CallEvent,
  );
}
