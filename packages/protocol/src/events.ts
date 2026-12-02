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
  // A short name for a menu step on the map (1 Dec 2026, the owner: "the boxes
  // drawn on the map must be perfect and accurate"), written by the
  // Planning_Model after the step was drawn. `text` is the step's menu_heard
  // text; the name is for drawing only and never changes a node's identity.
  | { readonly type: 'step_labelled'; readonly text: string; readonly label: string }
  // keys: '0'-'9', '*', '#'. reason: why the assistant chose them.
  | { readonly type: 'key_pressed'; readonly keys: string; readonly reason: string }
  | { readonly type: 'speech_said'; readonly text: string }
  | { readonly type: 'transcript_line'; readonly text: string; readonly speaker: Speaker }
  | { readonly type: 'on_hold' }
  | { readonly type: 'person_detected'; readonly confidence: number }
  // The user's leg is ringing (1 Dec 2026, Costco call 4f9931c): the
  // Join_Window opens now and lasts `seconds`. Sent once the Notice is over,
  // so the page counts down on the server's clock, not from the person.
  | { readonly type: 'join_window_opened'; readonly seconds: number }
  | { readonly type: 'user_joined' }
  // Take over (1 Dec 2026): the user put themselves on the line before a
  // person answered. On Hold stopped listening and pressing keys first.
  | { readonly type: 'user_took_over' }
  // The user handed the call back, or a take-over never reached them: On Hold
  // listens and waits again, and a person who answers later gets the Notice.
  | { readonly type: 'handed_back' }
  | { readonly type: 'call_ended'; readonly status: FinalCallStatus }
  | { readonly type: 'summary'; readonly text: string };

export type CallEventType = CallEventBody['type'];

// How many times one call may be taken over (and handed back): the server
// enforces it, the app stops offering Take over after it.
export const TAKE_OVER_LIMIT = 3;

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
  'step_labelled',
  'key_pressed',
  'speech_said',
  'transcript_line',
  'on_hold',
  'person_detected',
  'join_window_opened',
  'user_joined',
  'user_took_over',
  'handed_back',
  'call_ended',
  'summary',
] as const);
