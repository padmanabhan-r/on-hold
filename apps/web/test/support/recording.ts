// A Recording as the Call_Events a call would deliver, each stamped at its
// offset after `t0`: the main entries, then one ending triggered at the last
// main offset.
import type { CallEvent, Recording } from '@on-hold/protocol';

export function recordingEvents(
  recording: Recording,
  ending: 'joined' | 'missed' | null,
  callId: string,
  t0: number,
): CallEvent[] {
  const trigger = recording.main.at(-1)?.offsetMs ?? 0;
  const entries = [
    ...recording.main,
    ...(ending === null ? [] : recording[ending].map((entry) => ({ ...entry, offsetMs: trigger + entry.offsetMs }))),
  ];
  return entries.map((entry, seq) => ({ ...entry.event, callId, at: t0 + entry.offsetMs, seq }) as CallEvent);
}
