// The fixed words for each Call_Status (Req 5.2), shown on screen and
// announced in the same words (Req 9.3).
import type { CallStatus } from './call-state.ts';

export const STATUS_TEXT: Readonly<Record<CallStatus, string>> = Object.freeze({
  dialling: 'Dialling',
  connected: 'Connected, listening to the menu',
  in_menu: 'In the menu, pressing keys',
  on_hold: 'Hold music, listening for a person',
  person_answered: 'A person answered',
  joined: 'You joined. Transcription stopped',
  taken_over: 'You took over. On Hold stopped listening',
  missed: 'Missed. The assistant apologised and ended the call',
  ended: 'Call ended',
  cut_off: 'The call was cut off',
});

// Before the first Call_Event the call has no Call_Status yet.
export const CONNECTING_TEXT = 'Connecting';

export function statusText(status: CallStatus | null): string {
  return status === null ? CONNECTING_TEXT : STATUS_TEXT[status];
}
