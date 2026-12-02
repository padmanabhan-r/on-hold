// The Call_Engine's types and chosen values (call-engine design, "Call_Engine
// reducer", "Data Models" and "Chosen values"). The reducer in reduce.ts is
// pure: it takes an EngineInput and returns the next EngineState and the
// Effects for a runner to carry out. Every time it uses comes in on an input.
import type { Speakers } from '../audio/mix.ts';
import type { Action, CallPath, MenuTree, PathStep, TimeValue } from '@on-hold/menu-map';
import { JOIN_WINDOW_SECONDS, type CallEvent, type DialRule, type FinalCallStatus, type Speaker } from '@on-hold/protocol';
import type { Segmenter } from '../audio/segment.ts';

// Chosen values (design.md table).
// The Call_Length_Cap: TimeLimit, from the create-call request. The demo's is
// 240 s; a real helpline's covers the Hold_Cap plus the menu and the talk
// after the user joins (task 13).
export const CALL_LENGTH_CAP_MS = 240_000; // the demo helpline
export const CALL_LENGTH_CAP_S = CALL_LENGTH_CAP_MS / 1000;
export const REAL_CALL_LENGTH_CAP_MS = 2_700_000; // 45 minutes: any company but the demo helpline
export const REAL_CALL_LENGTH_CAP_S = REAL_CALL_LENGTH_CAP_MS / 1000;
export const HOLD_CAP_MS = 1_800_000; // 30 minutes on hold, for any company but the demo helpline
export const COMPANY_CONCURRENCY_CAP = 2;
export const MODEL_TIMEOUT_MS = 4_000;
export const QUESTION_SILENCE_MS = 1_000;
// A spoken answer waits for the line to fall quiet for this long before it is
// played, and is played anyway once it has waited SPEAK_WAIT_CAP_MS (call
// 2a76eb21: On Hold spoke over Apple's voice assistant). A clip that never
// reports it has finished is taken as finished after SPEAK_PLAY_CAP_MS.
export const QUIET_BEFORE_SPEAKING_MS = 700;
export const SPEAK_WAIT_CAP_MS = 6_000;
export const SPEAK_PLAY_CAP_MS = 20_000;
export const CONFIRMATION_WAIT_MS = 3_000;
export const CONFIRMATION_LIMIT = 2;
// The Join_Window, from the moment the user's leg rings: one length, shared
// with the page through @on-hold/protocol, and sent in join_window_opened.
export const JOIN_WINDOW_MS = JOIN_WINDOW_SECONDS * 1000;
// The longest the Apology may take before the line is hung up anyway.
export const APOLOGY_CAP_MS = 15_000;
// Take over (1 Dec 2026): how many times a call may be taken over and handed back.
export { TAKE_OVER_LIMIT } from '@on-hold/protocol';
export const ROUTE_TRUST_THRESHOLD = 0.5;
export const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_REASON_CHARS = 120; // the Fast_Model's one-line reason
export const SEND_DIGITS_MAX = 32;
export const DEMO_COMPANY = 'demo-helpline';

export function callLengthCapMs(companyId: string): number {
  return companyId === DEMO_COMPANY ? CALL_LENGTH_CAP_MS : REAL_CALL_LENGTH_CAP_MS;
}
export const UNKNOWN_GOAL = 'unknown';

// "your call is important to us" and the rest (design.md, Recording_Phrases).
export const RECORDING_PHRASES: readonly string[] = [
  'your call is important to us',
  'please continue to hold',
  'calls may be recorded',
  'all of our agents are busy',
  'your call may be monitored',
  'thank you for your patience',
  'please stay on the line',
  'the next available agent',
];

// The Allow_List: Company_Id to the number to dial, looked up when the
// create-call request is made (Req 5.3 to 5.5). Null for any other id.
export type AllowList = (companyId: string) => string | null;

// How the user joins once a person answers (task 15): in the browser (the
// demo's way), or by a call to their verified phone, answered with "press 1".
export type JoinBy = 'browser' | 'phone';

export interface EngineContext {
  readonly assistantNumber: string; // From on every create-call (Req 5.6)
  readonly allowList: AllowList;
  // The verified number of a signed-in account, looked up at the moment its
  // phone is rung; null when there is none (the browser is rung instead).
  readonly verifiedNumber?: (accountId: string) => string | null;
  // The voice-assistant agent (calls/voice-agent.ts) is set up: a talking
  // voice assistant on a real company's line is handed to it. Off when unset.
  readonly voiceAgent?: boolean;
}

// The Confirmation_Clip and the Automated_Answer (requirements glossary).
export const CONFIRMATION_TEXT = 'Hello, one moment please.';
export const AUTOMATED_ANSWER_TEXT = "I'm an automated assistant calling for a customer.";

// The four things the engine ever says to a person (Req 8.5), and a phrase to
// a menu that asks for speech (Req 6.7).
export type FixedClip = 'confirmation' | 'notice' | 'automated_answer' | 'apology';
// `account`: the caller's Account_Number, said one character at a time. The
// engine never holds the number: its Effect carries no text, and the runner
// fills it in from the number it holds for the call (safety.md).
export type ClipRef =
  | { readonly name: FixedClip }
  | { readonly name: 'phrase'; readonly text: string }
  | { readonly name: 'account'; readonly text?: string };
// What the call's TwiML does once the clip has played: keep listening, ring
// the Browser_Leg (the clip replaced any Dial), or hang up.
export type AfterClip =
  | { readonly kind: 'listen' }
  | { readonly kind: 'dial'; readonly identity: string; readonly dialId: number }
  | { readonly kind: 'dial_phone'; readonly to: string; readonly dialId: number }
  | { readonly kind: 'hang_up' };

export type ModelAsk =
  | { readonly purpose: 'goal'; readonly reason: string; readonly knownLabels: readonly string[] } // labels the saved tree carries
  | {
      readonly purpose: 'menu';
      readonly reason: string;
      readonly goalLabel: string;
      readonly path: CallPath | null;
      readonly heard: string; // every Segment since the last Action, in order
      readonly pieces?: readonly string[]; // the same Segments one by one: a Segment can end mid-sentence
      // Whether the caller gave an Account_Number, and if it can be keyed: never the number itself.
      readonly account?: AccountKind;
      readonly spoken?: number; // spoken answers given so far on this call
      readonly said?: readonly string[]; // what On Hold has already said on this call, masked, so it never repeats itself
      // The line read this menu to its end and asked again ("Sorry, we did not
      // receive any response."): it is waiting for a key now.
      readonly repeated?: boolean;
      // The line went quiet after these options without moving on.
      readonly quiet?: boolean;
    }
  | { readonly purpose: 'hold'; readonly text: string; readonly announcements: readonly string[]; readonly assistantLine?: boolean }
  | { readonly purpose: 'handover'; readonly text: string }
  // A short name for a menu step on the map (owner, 1 Dec 2026): the menu's
  // words, masked, and the option that led to it when one did.
  | { readonly purpose: 'label'; readonly text: string; readonly via: string | null }
  | {
      readonly purpose: 'summary';
      readonly transcript: readonly TranscriptLine[];
      readonly path: CallPath | null;
      readonly status: FinalCallStatus;
      readonly holdSeconds: number; // as the Call_Record keeps it
      readonly tookOver?: boolean; // the user took the line themselves at some point
      // Who said or did what, in order, in plain roles (the user is never
      // transcribed), and how the call ended in one plain sentence.
      readonly timeline?: readonly SummaryLine[];
      readonly ending?: string;
    };
export type ModelPurpose = ModelAsk['purpose'];

export interface ModelUsage {
  readonly model: 'fast' | 'planning';
  readonly inputTokens: number;
  readonly outputTokens: number;
}

// Whether the caller gave an Account_Number for this call: 'digits' can be
// keyed or said, 'mixed' (it has letters) can only be said.
export type AccountKind = 'none' | 'digits' | 'mixed';

export type MenuChoice =
  | { readonly kind: 'key'; readonly keys: string }
  // The caller's Account_Number, keyed (then `suffix`, '#' or nothing) or said.
  | { readonly kind: 'account'; readonly how: 'key' | 'say'; readonly suffix: '' | '#' }
  | { readonly kind: 'speech'; readonly phrase: string }
  | { readonly kind: 'wait' } // a whole prompt where waiting is right
  | { readonly kind: 'listen' } // the prompt isn't finished: hear the next Segment
  | { readonly kind: 'queue' } // the caller is now in a queue
  | { readonly kind: 'person' }; // a live person has picked up and is talking to the caller

export type ModelAnswer =
  | { readonly purpose: 'goal'; readonly goalLabel: string }
  | {
      readonly purpose: 'menu';
      readonly choice: MenuChoice;
      readonly reason: string;
      readonly prompt: string | null; // the menu's own words within what was heard
      readonly goalLabel: string | null; // the department the key leads to
    }
  | {
      readonly purpose: 'hold';
      readonly label: 'person' | 'recording' | 'menu' | 'unsure';
      readonly evidence: string | null;
      readonly confidence: number;
    }
  | { readonly purpose: 'handover'; readonly kind: 'objection' | 'machine_question' | 'other' }
  | { readonly purpose: 'summary'; readonly text: string }
  | { readonly purpose: 'label'; readonly label: string };

export type CallLegStatus = 'ringing' | 'in-progress' | 'completed' | 'busy' | 'failed' | 'no-answer' | 'canceled';

export type EngineInput =
  | {
      readonly kind: 'start';
      readonly nowMs: TimeValue;
      readonly callId: string;
      readonly anonId: string;
      readonly companyId: string;
      readonly reason: string;
      readonly tree: MenuTree | null;
      readonly accountId?: string | null; // a signed-in account; one live call each
      readonly joinBy?: JoinBy; // 'phone' needs an account
      readonly accountKind?: AccountKind; // an Account_Number was given; the number stays with the runner
    }
  | { readonly kind: 'created'; readonly nowMs: TimeValue; readonly callId: string }
  | { readonly kind: 'createFailed'; readonly nowMs: TimeValue; readonly callId: string; readonly code: number | null }
  | { readonly kind: 'callStatus'; readonly nowMs: TimeValue; readonly callId: string; readonly status: CallLegStatus }
  | { readonly kind: 'streamStart' | 'streamStop'; readonly nowMs: TimeValue; readonly callId: string }
  | {
      readonly kind: 'frame';
      readonly nowMs: TimeValue;
      readonly callId: string;
      readonly ulaw: string; // the inbound track: what STT hears
      readonly silent: boolean;
      readonly listenUlaw?: string; // the same Frame with On Hold's own audio mixed in, for Listen in alone
      readonly speakers?: Speakers;
    }
  | { readonly kind: 'sttCommitted'; readonly nowMs: TimeValue; readonly callId: string; readonly text: string; readonly confidence: number }
  | { readonly kind: 'modelAnswer'; readonly nowMs: TimeValue; readonly callId: string; readonly askId: number; readonly answer: ModelAnswer | null; readonly usage: ModelUsage | null }
  | { readonly kind: 'clipFinished'; readonly nowMs: TimeValue; readonly callId: string; readonly clipId: number }
  // The voice-assistant agent: ElevenLabs' TwiML for the hand-off, or why not.
  | { readonly kind: 'agentReady'; readonly nowMs: TimeValue; readonly callId: string; readonly connectId: number; readonly twiml: string }
  | { readonly kind: 'agentFailed'; readonly nowMs: TimeValue; readonly callId: string; readonly connectId: number }
  // What the agent said on the line, relayed by the agent bridge (masked).
  | { readonly kind: 'agentSaid'; readonly nowMs: TimeValue; readonly callId: string; readonly text: string }
  // The Planning_Model's name for a map step, off the critical path.
  | { readonly kind: 'stepLabelled'; readonly nowMs: TimeValue; readonly callId: string; readonly text: string; readonly label: string; readonly usage: ModelUsage | null }
  // The bridge couldn't start the agent's conversation; the engine says `phrase` itself.
  | { readonly kind: 'agentBridgeFailed'; readonly nowMs: TimeValue; readonly callId: string; readonly phrase: string }
  // The agent's stream ended on its own and the call came back (its <Redirect>).
  | { readonly kind: 'agentEnded'; readonly nowMs: TimeValue; readonly callId: string }
  // `via`: 'action' when the user's Dial is over (its action URL), the one
  // report the call's next TwiML can answer; 'status' (the default) for the
  // user's own leg's status callbacks and the whisper.
  | { readonly kind: 'browserLeg'; readonly nowMs: TimeValue; readonly callId: string; readonly dialId: number; readonly status: CallLegStatus; readonly via?: 'status' | 'action' }
  | {
      readonly kind: 'appMessage';
      readonly nowMs: TimeValue;
      readonly callId: string;
      readonly anonId: string;
      readonly message: 'end' | 'listen' | 'unlisten' | 'take_over' | 'hand_back';
    }
  | { readonly kind: 'tick'; readonly nowMs: TimeValue };

export type StartRefusalReason = 'not_on_allow_list' | 'dial_rule' | 'one_call_per_user' | 'company_concurrency' | 'duplicate_call_id';

export type Effect =
  | { readonly kind: 'startAccepted'; readonly callId: string }
  | { readonly kind: 'startRefused'; readonly callId: string; readonly reason: StartRefusalReason; readonly rule: DialRule | null }
  | { readonly kind: 'createCall'; readonly callId: string; readonly to: string; readonly from: string; readonly timeLimit: number; readonly sendDigits: string | null }
  | { readonly kind: 'hangUp'; readonly callId: string }
  | { readonly kind: 'keyUpdate'; readonly callId: string; readonly keys: string }
  // Key the caller's Account_Number, then `suffix`: the runner holds the digits.
  | { readonly kind: 'accountKeys'; readonly callId: string; readonly suffix: '' | '#' }
  | { readonly kind: 'clipUpdate'; readonly callId: string; readonly clipId: number; readonly clip: ClipRef; readonly then: AfterClip }
  | { readonly kind: 'stopStream'; readonly callId: string }
  | { readonly kind: 'sttSend'; readonly callId: string; readonly ulaw: string }
  | { readonly kind: 'sttCommit'; readonly callId: string }
  | { readonly kind: 'sttClose'; readonly callId: string }
  | { readonly kind: 'askModel'; readonly callId: string; readonly askId: number; readonly model: 'fast' | 'planning'; readonly ask: ModelAsk }
  // A name for a map step from the Planning_Model; never waited on.
  | { readonly kind: 'labelStep'; readonly callId: string; readonly text: string; readonly via: string | null }
  | { readonly kind: 'dialBrowser'; readonly callId: string; readonly identity: string; readonly dialId: number }
  | { readonly kind: 'dialPhone'; readonly callId: string; readonly to: string; readonly dialId: number }
  // Hand back: end the user's leg of this Dial, so the Dial is over and the call goes on.
  | { readonly kind: 'dropUserLeg'; readonly callId: string; readonly dialId: number }
  // The call listens again: a new Listen_Stream, then the wait.
  | { readonly kind: 'listenAgain'; readonly callId: string }
  // The wait, with the Listen_Stream left as it is: the reply to a late Dial end.
  | { readonly kind: 'waitAgain'; readonly callId: string }
  // The voice-assistant agent (1 Dec 2026): ask ElevenLabs to take the line,
  // opening with `firstReply`. The runner adds what only it holds (the
  // numbers, whether an Account_Number exists) and comes back with
  // agentReady or agentFailed. Never logged: it carries the caller's reason.
  | {
      readonly kind: 'connectAgent';
      readonly callId: string;
      readonly connectId: number;
      readonly companyId: string;
      readonly reason: string;
      readonly botSaid: string;
      readonly firstReply: string;
    }
  // Hand the call's own leg to the agent: its TwiML replaces the wait.
  | { readonly kind: 'agentTwiml'; readonly callId: string; readonly twiml: string }
  | { readonly kind: 'emit'; readonly callId: string; readonly anonId: string; readonly event: CallEvent }
  // Listen in (task 16): one Frame of the call's inbound audio, for the page of the Anonymous_Id that started it.
  | { readonly kind: 'listenAudio'; readonly callId: string; readonly anonId: string; readonly ulaw: string; readonly speakers?: Speakers }
  | { readonly kind: 'merge'; readonly callId: string; readonly storeKey: string; readonly path: CallPath }
  | { readonly kind: 'writeRecord'; readonly record: CallRecord }
  | { readonly kind: 'log'; readonly level: 'info' | 'warn'; readonly message: string; readonly fields: Readonly<Record<string, string | number | boolean | null>> };

export type Phase =
  | 'planning' // waiting for the Goal_Label, nothing dialled yet
  | 'dialling' // create-call sent
  | 'menu' // answered, working the menu
  | 'hold' // in a queue, listening for a person
  | 'notice' // a person answered; the Notice is playing
  | 'ringing' // the Browser_Leg is being rung
  // The Join_Window passed (1 Dec 2026, Costco call 4f9931c): the Apology
  // plays to its end with Listen in still on, then the line hangs up.
  | 'apologising'
  | 'joined' // the user is on the call; nothing is transcribed
  // Take over (1 Dec 2026), before a person answers: nothing is transcribed
  // and no key is pressed in any of these.
  | 'taking_over' // the user's leg is being rung
  | 'taken_over' // the user is on the line themselves
  | 'handing_back' // the user's leg is being dropped; then the call listens again
  | 'ended'; // over; waiting only for the summary

// One line of what happened on a call, for the summary: who said or did it.
// On Hold's turn to speak (1 Dec 2026, Apple call 2a76eb21). `waiting` keeps
// what was heard before the answer was chosen, so a dropped answer can be
// asked about again with all of it.
export type Speaking =
  | {
      readonly stage: 'waiting';
      readonly phrase: string;
      readonly sinceMs: TimeValue;
      readonly capMs: TimeValue;
      readonly heard: string;
      readonly pieces: readonly string[];
      readonly heardConfidence: number;
      readonly heardStartMs: TimeValue | null;
    }
  | { readonly stage: 'playing'; readonly clipId: number; readonly capMs: TimeValue };

export type SummaryWho = 'company_system' | 'company_person' | 'on_hold' | 'on_hold_said' | 'on_hold_pressed' | 'event';
export interface SummaryLine {
  readonly who: SummaryWho;
  readonly text: string; // masked, as the Call_Event carried it
}

// Why a call ended, for the summary's one-sentence ending.
export type EndedBy =
  | 'user' // the user tapped End call
  | 'user_left' // the user, on the line themselves, hung up
  | 'company' // the company's side of the call ended
  | 'length_cap'
  | 'hold_cap'
  | 'not_placed' // stopped before dialling
  | 'no_answer' // busy, failed, no answer, or Twilio refused the call
  | 'no_join'; // a person answered and the user didn't join in time

export interface TranscriptLine {
  readonly speaker: Speaker;
  readonly text: string;
}

export interface PendingAsk {
  readonly askId: number;
  readonly purpose: ModelPurpose;
  readonly deadlineMs: TimeValue;
  readonly text: string; // the Segment text it is about ('' for goal and summary)
  readonly confidence: number;
  readonly serial: number; // the Segment it is about
}

// A person answer waiting on step 4 (Req 7.13).
export type Confirming =
  | { readonly by: 'question'; readonly deadlineMs: TimeValue; readonly confidence: number }
  | { readonly by: 'clip'; readonly clipId: number; readonly confidence: number }
  | { readonly by: 'clip_heard'; readonly deadlineMs: TimeValue; readonly confidence: number };

export interface CostLine {
  readonly category: string;
  readonly quantity: number;
  readonly unit: string;
  readonly priceUsd: number;
  readonly estimate: boolean;
}

export interface CallRecord {
  readonly callId: string;
  readonly anonId: string;
  readonly companyId: string;
  readonly goalLabel: string;
  readonly reason: string;
  readonly status: FinalCallStatus;
  readonly holdSeconds: number;
  readonly transcript: readonly TranscriptLine[];
  readonly summary: string;
  readonly costLines: readonly CostLine[];
  readonly createdAtMs: TimeValue;
  readonly endedAtMs: TimeValue;
  readonly retentionEndsMs: TimeValue;
}

export interface Usage {
  readonly sttFrames: number;
  readonly ttsChars: number;
  readonly fastIn: number;
  readonly fastOut: number;
  readonly planningIn: number;
  readonly planningOut: number;
}

// A Saved_Route ready to dial (route.ts). Times are from the answer (0).
export interface SavedRouteRun {
  readonly sendDigits: string;
  readonly prompts: readonly string[]; // the prompts the route passes, in order
  readonly steps: readonly PathStep[]; // up to the last prompt
  readonly lastKey: { readonly action: Action; readonly at: TimeValue };
  // The prompt where the route hands over to be answered live (a spoken
  // step), or null when its keys reach the end of the route.
  readonly continueAt: string | null;
}

// The voice-assistant agent's hold on the line (calls/voice-agent.ts).
// `connecting`: ElevenLabs asked; `on`: the agent has the line; the engine
// keeps listening throughout and takes the line back by any call update.
export interface AgentLine {
  readonly allowed: boolean; // set up, a real company, and it hasn't failed on this call
  readonly mode: 'off' | 'connecting' | 'on';
  readonly connects: number; // hand-offs this call
  readonly connectId: number; // the latest hand-off asked for
  readonly firstReply: string | null; // said by the engine itself if the hand-off fails
  readonly pendingTwiml: string | null; // ready, waiting for the line to fall quiet
  readonly readySinceMs: TimeValue | null;
}

export const AGENT_LINE_OFF: AgentLine = { allowed: false, mode: 'off', connects: 0, connectId: 0, firstReply: null, pendingTwiml: null, readySinceMs: null };

export interface SegmentStart {
  readonly atMs: TimeValue;
  readonly serial: number;
  readonly endMs?: TimeValue; // when its sound stopped, once the Segment has ended
}

export interface QueuedText {
  readonly text: string;
  readonly confidence: number;
  readonly heardAtMs: TimeValue;
  readonly endedAtMs?: TimeValue; // when the line stopped talking, for a key that may not have taken
  readonly serial: number;
  readonly seenBefore: boolean;
}

export interface CallState {
  readonly callId: string;
  readonly anonId: string;
  readonly accountId: string | null;
  readonly joinBy: JoinBy;
  readonly companyId: string;
  readonly reason: string; // as the user typed it; masked wherever it is written down
  readonly accountKind: AccountKind; // never the number itself
  readonly storeKey: string; // the Menu_Store key: `demo-helpline#<anonId>` or the Company_Id
  readonly tree: MenuTree | null; // the stored tree when the call started
  readonly phase: Phase;
  readonly goalLabel: string;
  readonly route: SavedRouteRun | null; // dialled with Send_Digits
  readonly startedAtMs: TimeValue;
  readonly createdAtMs: TimeValue | null; // the create-call request
  readonly answeredAtMs: TimeValue | null;
  readonly holdStartedAtMs: TimeValue | null; // the first on hold, for the Hold_Cap
  // The hold time the app shows (pwa Req 5.3): each hold runs from an on hold
  // Call_Event to the next Call_Event that changes the status.
  readonly heldSeconds: number; // whole seconds of the holds that have ended
  readonly holdOpenAtMs: TimeValue | null; // the hold under way
  readonly joinedAtMs: TimeValue | null;
  readonly endedAtMs: TimeValue | null;
  readonly finalStatus: FinalCallStatus | null;
  readonly seq: number; // the next Call_Event's sequence number
  readonly nextId: number; // ask, clip and dial ids
  readonly ask: PendingAsk | null;
  readonly queued: readonly QueuedText[]; // Segments heard while an ask was out
  readonly heard: string; // the menu Segments since the last Action
  readonly heardPieces: readonly string[]; // the same Segments, one by one
  readonly spokenAnswers: number; // speech Actions said to the line so far
  readonly saidPhrases: readonly string[]; // their Normal_Forms, so the same answer is never said twice
  readonly saidTexts: readonly string[]; // the same answers as said, masked, for the menu ask
  // The line is a voice assistant: it introduced itself as one ("I am Ava,
  // WestJet's virtual assistant"), or On Hold has answered it out loud, or the
  // voice agent has the line. Its own words are never a person (WestJet call
  // 6d800d55: "Are you satisfied with the information I provided?").
  readonly botLine: boolean;
  // The line has said it is passing the call to a person ("I'll transfer you
  // to an associate", "your estimated wait time is…"), or the call went into the
  // queue: after that, a greeting can be a person.
  readonly transferHeard: boolean;
  // A spoken answer chosen but not yet played (waiting for the line to fall
  // quiet), or playing now. What the line began saying before the answer
  // finished playing is kept in the transcript but never answered again.
  readonly speaking: Speaking | null;
  readonly agent: AgentLine;
  readonly spokeUntilMs: TimeValue | null; // when the last spoken answer finished playing
  readonly heardConfidence: number;
  readonly heardStartMs: TimeValue | null;
  readonly segmentStarts: readonly SegmentStart[]; // Segments committed, text not back yet
  readonly segmentSerial: number; // Segments started so far
  readonly segmenter: Segmenter;
  readonly lastSoundMs: TimeValue | null;
  readonly segmentsHeard: readonly string[]; // Normal_Forms of the Segments so far (loop check)
  readonly announcements: readonly string[];
  readonly confirming: Confirming | null;
  readonly confirmationsUsed: number;
  readonly pendingPersonText: string | null;
  readonly streamLive: boolean;
  readonly listening: boolean; // false after an Objection or the join: no Frame reaches STT
  readonly listenIn: boolean; // the user's page asked to hear the call (task 16)
  readonly noticeClipId: number | null;
  readonly noticeDone: boolean;
  readonly machineAsked: boolean; // "are you a machine?" heard during the Notice
  readonly dialId: number | null; // the Browser_Leg being rung
  readonly joinDeadlineMs: TimeValue | null;
  readonly apologyClipId: number | null; // the Apology playing, while the phase is apologising
  readonly apologyCapMs: TimeValue | null; // the line is hung up by then if the clip hasn't ended it
  readonly takeOvers: number; // take-overs so far, at most TAKE_OVER_LIMIT
  readonly onLine: boolean; // the user's take-over leg was bridged and hasn't been handed back
  readonly tookOverAtMs: TimeValue | null; // the first time the user took the line
  readonly resumePhase: 'menu' | 'hold' | null; // where a take-over that never reached the user goes back to
  readonly takeOverDials: readonly number[]; // the take-over Dials that are over, for a late action
  readonly steps: readonly PathStep[]; // the Active_Path
  readonly pendingAction: { readonly action: Action; readonly at: TimeValue } | null;
  // The pending key was pressed once more, because the menu it answered kept
  // reading after it should have landed (Air India call, 2 Dec 2026).
  readonly keyResent: boolean;
  // The model listened on a menu of two or more options: once the line has
  // gone quiet after it, it is asked once more, told the line is waiting.
  readonly menuQuiet: 'none' | 'listened' | 'asked';
  readonly pathBroken: boolean; // a saved route that didn't land: nothing more is merged
  readonly transcript: readonly TranscriptLine[];
  readonly timeline: readonly SummaryLine[]; // for the summary: the latest lines, in order
  readonly personAnswered: boolean; // a person was detected at some point
  readonly endedBy: EndedBy | null;
  readonly usage: Usage;
}

export interface EngineState {
  readonly calls: Readonly<Record<string, CallState>>;
  readonly nowMs: TimeValue;
}

export const INITIAL_STATE: EngineState = { calls: {}, nowMs: 0 };

export interface Step {
  readonly state: EngineState;
  readonly effects: readonly Effect[];
}

// The Menu_Store key: a demo tree per Anonymous_Id, a real company's by its
// Company_Id (design.md, "Menu_Store").
export function storeKeyFor(companyId: string, anonId: string): string {
  return companyId === DEMO_COMPANY ? `${DEMO_COMPANY}#${anonId}` : companyId;
}

// A call is live from its start until it ends (Req 10.2, 11.6).
export function isLive(call: CallState): boolean {
  return call.phase !== 'ended';
}
