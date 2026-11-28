// A recorded demo call held as data (Req 3). A Recording holds no audio.
import type { CallEventBody } from './events.ts';
import type { DEMO_COMPANY_ID } from './recordings/demo-company.ts';

// Seconds the user has to join after a person answers on a recorded demo
// call, until the call-engine spec sets the real value.
export const DEMO_JOIN_WINDOW_SECONDS = 30;

export interface RecordingEntry {
  readonly offsetMs: number;
  readonly event: CallEventBody;
}

export interface Recording {
  readonly companyId: typeof DEMO_COMPANY_ID;
  // Offsets from the start request, in Recording order.
  readonly main: readonly RecordingEntry[];
  // Offsets from the moment the ending is triggered: the user joining, or
  // the Join_Window passing.
  readonly joined: readonly RecordingEntry[];
  readonly missed: readonly RecordingEntry[];
}
