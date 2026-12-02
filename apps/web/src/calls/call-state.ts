// The call on screen, derived from the Call_Events received, the connection
// state and the clock (Req 2.4, 4.1, 4.6, 5.1, 5.3, 5.5, 6.1). reduceCall is a
// pure function; CallProvider (task 4) runs it.
//
// The map is never built here: the Call_Path so far is merged into an empty
// tree for the company with menu-map's merge, and drawn from buildMapView. So
// the map holds this call's steps and nothing from any other call (owner,
// 2 Dec 2026: no saved menus, every call decided on the call).
import { buildMapView, emptyTree, merge, type CallPath, type MapView, type MenuTree, type TimeValue } from '@on-hold/menu-map';
import {
  TAKE_OVER_LIMIT,
  toCallPath,
  type CallEvent,
  type Speaker,
} from '@on-hold/protocol';
import type { ConnectionState } from './event-source.ts';

export type CallStatus =
  | 'dialling'
  | 'connected'
  | 'in_menu'
  | 'on_hold'
  | 'person_answered'
  | 'joined'
  | 'taken_over' // the user took the line themselves before a person answered
  | 'missed'
  | 'ended'
  | 'cut_off';

export type CallInput =
  | { readonly kind: 'event'; readonly event: CallEvent }
  | { readonly kind: 'connection'; readonly state: ConnectionState }
  | { readonly kind: 'tick'; readonly now: TimeValue }
  | { readonly kind: 'join_requested' }
  // Take over and hand back (1 Dec 2026), asked for on this page.
  | { readonly kind: 'take_over_requested' }
  | { readonly kind: 'hand_back_requested' };

// Where a take-over stands: asked for, the user on the line, or being handed back.
export type TakeOverState = 'none' | 'requested' | 'on_line' | 'handing_back';

// One stretch on hold. `to` is null while the call is still on hold.
export interface HoldInterval {
  readonly from: TimeValue;
  readonly to: TimeValue | null;
}

export interface TranscriptLine {
  readonly text: string;
  readonly speaker: Speaker;
}

export interface CallState {
  readonly callId: string;
  readonly startTree: MenuTree; // the company's empty tree
  readonly seqs: ReadonlySet<number>; // sequence numbers received
  readonly events: readonly CallEvent[]; // in delivery order, repeats left out
  readonly status: CallStatus | null; // null until the first Call_Event that sets it
  readonly holds: readonly HoldInterval[];
  readonly transcript: TranscriptLine | null; // the latest line before the user joined
  readonly userJoined: boolean;
  readonly personAt: TimeValue | null; // Time_Value of the person detected Call_Event
  // The Join_Window the server opened when it rang the user (join_window_opened):
  // the page counts down on that, never from the person (Costco call 4f9931c).
  readonly joinWindow: { readonly from: TimeValue; readonly seconds: number } | null;
  readonly joinRequested: boolean;
  readonly takeOver: TakeOverState;
  readonly takeOvers: number; // take-overs asked for on this call
  readonly tookOverAt: TimeValue | null; // the first time the user took the line: the map marks it
  // The last path and view from an update with no Path_Error (Req 4.6).
  readonly path: CallPath | null; // the Active_Path drawn, null before the first menu heard
  readonly view: MapView;
  readonly mapError: boolean;
  readonly connection: ConnectionState;
  readonly summary: string | null;
  readonly now: TimeValue;
}

export interface NewCall {
  readonly callId: string;
  readonly companyId: string;
  readonly now: TimeValue;
}

export function createCallState({ callId, companyId, now }: NewCall): CallState {
  const empty = emptyTree(companyId);
  if (!empty.ok) throw new Error(`Not a valid Company_Id: ${empty.error.rule}`);
  const startTree = empty.value;
  const view = buildMapView(startTree);
  // Without an Active_Path the builder has nothing to reject.
  if (!view.ok) throw new Error(`buildMapView failed on the start tree: ${view.error.code}`);
  return {
    callId,
    startTree,
    seqs: new Set(),
    events: [],
    status: null,
    holds: [],
    transcript: null,
    userJoined: false,
    personAt: null,
    joinWindow: null,
    joinRequested: false,
    takeOver: 'none',
    takeOvers: 0,
    tookOverAt: null,
    path: null,
    view: view.value,
    mapError: false,
    connection: 'connected',
    summary: null,
    now,
  };
}

// An input that changes nothing returns the same state object.
export function reduceCall(state: CallState, input: CallInput): CallState {
  switch (input.kind) {
    case 'event':
      return reduceEvent(state, input.event);
    case 'connection':
      return input.state === state.connection ? state : { ...state, connection: input.state };
    case 'tick':
      return input.now === state.now ? state : { ...state, now: input.now };
    case 'join_requested': {
      // Join counts once, while a person is waiting (Req 6.2): also before the
      // ring, while the Notice plays, when it is accepted the moment the leg
      // rings. The server, not the page's countdown, closes the window: its
      // call ended Call_Event moves the call out of person_answered.
      if (state.status !== 'person_answered' || state.joinRequested) return state;
      return { ...state, joinRequested: true };
    }
    case 'take_over_requested':
      // During the menu or the hold only, once at a time, a few times a call.
      if (!canTakeOver(state)) return state;
      return { ...state, takeOver: 'requested', takeOvers: state.takeOvers + 1 };
    case 'hand_back_requested':
      if (state.takeOver !== 'requested' && state.takeOver !== 'on_line') return state;
      return { ...state, takeOver: 'handing_back' };
  }
}

const TAKE_OVER_STATUSES: ReadonlySet<CallStatus> = new Set<CallStatus>(['connected', 'in_menu', 'on_hold']);

// Whether Take over is offered now: the line answered, no person yet, not
// already under way, and not past the call's limit.
export function canTakeOver(state: CallState): boolean {
  return state.status !== null && TAKE_OVER_STATUSES.has(state.status) && state.takeOver === 'none' && state.takeOvers < TAKE_OVER_LIMIT;
}

// Req 5.1. Other Call_Events leave the Call_Status as it was.
function statusAfter(event: CallEvent, current: CallStatus | null): CallStatus | null {
  switch (event.type) {
    case 'call_started':
      return 'dialling';
    case 'call_answered':
      // Only out of Dialling: a late or repeated one never moves a call back.
      return current === 'dialling' || current === null ? 'connected' : current;
    case 'menu_heard':
    case 'key_pressed':
      return 'in_menu';
    case 'on_hold':
      return 'on_hold';
    case 'person_detected':
      return 'person_answered';
    case 'user_joined':
      return 'joined';
    case 'user_took_over':
      return 'taken_over';
    case 'handed_back':
      // Back on hold once the user was on the line; a take-over that never
      // reached them leaves the call where it was.
      return current === 'taken_over' ? 'on_hold' : current;
    case 'call_ended':
      return event.status;
    default:
      return current;
  }
}

function reduceEvent(state: CallState, event: CallEvent): CallState {
  // Another call's events, and repeats, change nothing (Req 2.4).
  if (event.callId !== state.callId || state.seqs.has(event.seq)) return state;

  const seqs = new Set(state.seqs);
  seqs.add(event.seq);
  const events = [...state.events, event];
  const status = statusAfter(event, state.status);
  let next: CallState = { ...state, seqs, events, status };

  // A hold runs from an on hold Call_Event to the next Call_Event that changes
  // the Call_Status (Req 5.3).
  if (status !== state.status) {
    if (state.status === 'on_hold') {
      next = { ...next, holds: state.holds.map((hold) => (hold.to === null ? { ...hold, to: event.at } : hold)) };
    }
    if (status === 'on_hold') next = { ...next, holds: [...next.holds, { from: event.at, to: null }] };
  }

  switch (event.type) {
    case 'transcript_line':
      // Transcription stops when the user joins (Req 5.5).
      if (!state.userJoined) next = { ...next, transcript: { text: event.text, speaker: event.speaker } };
      break;
    case 'speech_said':
      // The assistant answered a menu out loud, in its own voice: shown as its line.
      if (!state.userJoined) next = { ...next, transcript: { text: event.text, speaker: 'assistant' } };
      break;
    case 'user_joined':
      next = { ...next, userJoined: true };
      break;
    case 'user_took_over':
      next = { ...next, takeOver: 'on_line', tookOverAt: state.tookOverAt ?? event.at };
      break;
    case 'handed_back':
    case 'call_ended':
      next = { ...next, takeOver: 'none' };
      break;
    case 'person_detected':
      if (state.personAt === null) next = { ...next, personAt: event.at };
      break;
    case 'join_window_opened':
      // A second ring (after the automated answer) opens a fresh window.
      next = { ...next, joinWindow: { from: event.at, seconds: event.seconds } };
      break;
    case 'summary':
      next = { ...next, summary: event.text };
      break;
    default:
      break;
  }

  // These complete a Path_Step, so the map is updated (Req 4.1).
  if (event.type === 'menu_heard' || event.type === 'on_hold' || event.type === 'person_detected') {
    next = updateMap(next);
  }
  return next;
}

// Merges the Call_Path so far into the empty start tree and rebuilds the view. On a
// Path_Error the last tree, path and view stay, and mapError is set until the
// next good update (Req 4.6). Limit and collision reports don't change the drawing.
function updateMap(state: CallState): CallState {
  const path = toCallPath(state.events);
  if (path === null) return state;
  const merged = merge(state.startTree, path);
  if (!merged.ok) return { ...state, mapError: true };
  const view = buildMapView(merged.value.tree, path);
  if (!view.ok) return { ...state, mapError: true };
  return { ...state, path, view: view.value, mapError: false };
}

// Whole seconds on hold over the whole call, the open hold counted up to now (Req 5.3).
export function holdSeconds(state: CallState): number {
  let total = 0;
  for (const hold of state.holds) {
    const end = hold.to ?? state.now;
    total += Math.max(0, Math.floor((end - hold.from) / 1000));
  }
  return total;
}

// Seconds left in the Join_Window the server opened, never below 0 nor above
// the window, or null until the user's leg rings: while the Notice plays,
// the person is being told the customer is joining (Req 6.1).
export function joinSecondsLeft(state: CallState): number | null {
  const window = state.joinWindow;
  if (window === null) return null;
  const elapsed = Math.floor((state.now - window.from) / 1000);
  return Math.min(window.seconds, Math.max(0, window.seconds - elapsed));
}

// m:ss from 0:00 to 59:59, then h:mm:ss from 1:00:00 (Req 5.3).
export function formatDuration(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, '0');
  return h === 0 ? `${m}:${s}` : `${h}:${String(m).padStart(2, '0')}:${s}`;
}
