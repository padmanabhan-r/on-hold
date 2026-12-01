// The providers/ boundary (call-engine design, "Providers boundary"): what the
// call runner needs from Twilio, ElevenLabs, Anthropic and the stores, as
// interfaces. The real wrappers implement them in this folder; the replay and
// the tests implement them with fakes that play back a fixture. Nothing in
// calls/ talks to an outside service except through these.
import type { Speakers } from '../audio/mix.ts';
import type { CallPath, MenuTree, PathError, Result } from '@on-hold/menu-map';
import type { CallEvent } from '@on-hold/protocol';
import type { AfterClip, CallRecord, ClipRef, ModelAnswer, ModelAsk, ModelUsage } from '../calls/state.ts';

export interface CreateCallRequest {
  readonly callId: string;
  readonly to: string;
  readonly from: string;
  readonly timeLimit: number;
  readonly sendDigits: string | null;
}

export type CreateCallResult = { readonly ok: true; readonly sid: string } | { readonly ok: false; readonly code: number | null };

// Twilio: the Live_Call's own leg.
export interface CallControl {
  createCall(request: CreateCallRequest): Promise<CreateCallResult>;
  pressKeys(callId: string, keys: string): Promise<void>; // a Key_Press_Update
  playClip(callId: string, clipId: number, clip: ClipRef, then: AfterClip): Promise<void>; // a Clip_Update
  stopStream(callId: string): Promise<void>;
  dialBrowser(callId: string, identity: string, dialId: number): Promise<void>;
  dialPhone(callId: string, to: string, dialId: number): Promise<void>; // the user's verified phone only
  // Hand back (1 Dec 2026): ends the user's leg of that Dial. False when the
  // leg isn't known yet, so nothing was ended.
  dropUserLeg(callId: string, dialId: number): Promise<boolean>;
  listenAgain(callId: string): Promise<void>; // a new Listen_Stream, then the wait
  waitAgain(callId: string): Promise<void>; // the wait, the stream left as it is
  hangUp(callId: string): Promise<void>;
  // The voice-assistant agent (1 Dec 2026): the call's own leg runs the
  // agent's TwiML; the Listen_Stream keeps running. Optional: a control
  // without it never hands the line over, and the engine answers itself.
  connectAgent?(callId: string, twiml: string): Promise<void>;
}

// ElevenLabs Agents: the voice-assistant agent (calls/voice-agent.ts). One
// hand-off: the TwiML that connects the call to it, or null when it can't.
// It is told only what the caller typed for this call and whether an
// Account_Number exists, never the number itself (safety.md).
export interface VoiceAgentRequest {
  readonly callId: string;
  readonly from: string; // the Assistant_Line
  readonly to: string; // the company's number on the Allow_List
  readonly companyId: string;
  readonly reason: string;
  readonly botSaid: string;
  readonly firstReply: string;
  readonly hasAccountNumber: boolean;
}

export interface VoiceAgentLine {
  connect(request: VoiceAgentRequest): Promise<string | null>;
}

// ElevenLabs realtime STT, one session per Live_Call. Exactly one committed
// result comes back for each commit, empty when nothing was heard.
export interface SttSession {
  send(ulawBase64: string): void;
  commit(): void;
  close(): void;
}

export interface SpeechToText {
  open(callId: string, onCommitted: (text: string, confidence: number) => void): SttSession;
}

export interface ModelReply {
  readonly answer: ModelAnswer | null; // null when the reply was not valid
  readonly usage: ModelUsage | null;
  readonly problem?: string; // why the reply gave no usable answer, for the log
}

// Anthropic: the Fast_Model and the Planning_Model.
export interface Models {
  ask(model: 'fast' | 'planning', ask: ModelAsk): Promise<ModelReply>;
}

// The Menu_Store: one Menu_Tree per key.
export interface MenuStore {
  get(key: string): MenuTree | null;
  merge(key: string, path: CallPath): Result<MenuTree, PathError>;
}

export interface CallRecords {
  write(record: CallRecord): void;
}

// The App_Socket side: a Call_Event for the Anonymous_Id that started the call.
export interface EventSink {
  deliver(anonId: string, event: CallEvent): void;
  // Listen in (task 16): one Frame of a call's inbound audio for that Anonymous_Id's pages.
  audio?(anonId: string, callId: string, ulawBase64: string, speakers?: Speakers): void;
}

export interface Clock {
  now(): number;
}
