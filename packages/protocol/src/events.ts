// Call_Event types (Req 1.1 to 1.3). No field holds a phone number.
import type { TimeValue } from '@on-hold/menu-map';

export type Speaker = 'menu' | 'assistant' | 'agent';
// The Call_Status a call ended Call_Event carries.
export type FinalCallStatus = 'ended' | 'missed' | 'cut_off';

// The part of a Call_Event a Recording holds: everything but the call
// identifier, the time and the sequence number, which are added at delivery.
export type CallEventBody =
  // goalLabel: the department aimed for, for example `refunds`.
  | { readonly type: 'call_started'; readonly companyId: string; readonly goalLabel: string }
  // The company's line answered: the menu is being listened to.
  | { readonly type: 'call_answered' }
  | { readonly type: 'menu_heard'; readonly text: string; readonly confidence: number }
  // keys: '0'-'9', '*', '#'. reason: why the assistant chose them.
  | { readonly type: 'key_pressed'; readonly keys: string; readonly reason: string }
  | { readonly type: 'speech_said'; readonly text: string }
  | { readonly type: 'transcript_line'; readonly text: string; readonly speaker: Speaker }
  | { readonly type: 'on_hold' }
  | { readonly type: 'person_detected'; readonly confidence: number }
  | { readonly type: 'user_joined' }
  | { readonly type: 'call_ended'; readonly status: FinalCallStatus }
  | { readonly type: 'summary'; readonly text: string };

export type CallEventType = CallEventBody['type'];

export interface CallEventMeta {
  readonly callId: string; // 1 to 64 of [a-z0-9-]
  readonly at: TimeValue;
  readonly seq: number; // 0 for the first Call_Event of a call, then up by 1
}

export type CallEvent = CallEventMeta & CallEventBody;

export const CALL_EVENT_TYPES: readonly CallEventType[] = Object.freeze([
  'call_started',
  'call_answered',
  'menu_heard',
  'key_pressed',
  'speech_said',
  'transcript_line',
  'on_hold',
  'person_detected',
  'user_joined',
  'call_ended',
  'summary',
] as const);
