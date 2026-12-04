// The Call_Engine reducer (call-engine design, "Call_Engine reducer"):
// (context, state, EngineInput) -> { state, effects }. Pure: no I/O, no clock,
// no randomness. A runner carries out the Effects and feeds what comes back
// (Twilio callbacks, Frames, STT text, model answers, clock ticks) in as new
// inputs. Every deadline is kept in the state and checked on every input, so
// a tick is all the runner needs to send for time to pass.
//
// The safety rules it holds (Req 11, safety.md):
// 1. The number dialled is looked up on the Allow_List at the moment the
//    create-call request is made, From is always the Assistant_Line.
// 2. The Browser_Leg is rung only after the Notice has finished playing.
// 3. No Frame reaches STT once the user joined or the person objected.
// 4. TimeLimit is the company's Call_Length_Cap, the call is ended when it passes,
//    and a call to a real company is ended after Hold_Cap on hold.
// 5. One live call per Anonymous_Id, at most Company_Concurrency_Cap per company.
// 6. Every text in a log, Call_Event or Call_Record goes through the masker.
import type { Speakers } from '../audio/mix.ts';
import { normalForm, sameText, type Action, type CallPath, type HeardItem, type PathStep } from '@on-hold/menu-map';
import {
  DEMO_APOLOGY,
  DEMO_NOTICE,
  isVoiceAssistantPrompt,
  JOIN_WINDOW_SECONDS,
  parseMenuOptions,
  STEP_LABEL_MAX_CHARS,
  TAKE_OVER_LIMIT,
  VOICE_ASSISTANT_PROMPT,
  type CallEventBody,
  type DialRule,
  type FinalCallStatus,
  type Speaker,
} from '@on-hold/protocol';
import { CLOSED, SEGMENT_GAP_MS, stepSegment } from '../audio/segment.ts';
import { maskPhoneNumbers } from '../log.ts';
import { costLines } from './cost.ts';
import { checkDialNumber } from './dial-rules.ts';
import {
  AGENT_LINE_OFF,
  callLengthCapMs,
  COMPANY_CONCURRENCY_CAP,
  CONFIRMATION_LIMIT,
  CONFIRMATION_WAIT_MS,
  DEMO_COMPANY,
  HOLD_CAP_MS,
  isLive,
  APOLOGY_CAP_MS,
  JOIN_WINDOW_MS,
  MAX_REASON_CHARS,
  MODEL_TIMEOUT_MS,
  QUESTION_SILENCE_MS,
  QUIET_BEFORE_SPEAKING_MS,
  SPEAK_PLAY_CAP_MS,
  SPEAK_WAIT_CAP_MS,
  RECORDING_PHRASES,
  RETENTION_MS,
  UNKNOWN_GOAL,
  AUTOMATED_ANSWER_TEXT,
  CONFIRMATION_TEXT,
  type AfterClip,
  type CallLegStatus,
  type CallRecord,
  type CallState,
  type ClipRef,
  type EndedBy,
  type SummaryLine,
  type Effect,
  type EngineContext,
  type EngineInput,
  type EngineState,
  type ModelAnswer,
  type ModelAsk,
  type ModelUsage,
  type QueuedText,
  type Step,
} from './state.ts';

const SUMMARY_MAX_WORDS = 60;
// The most keys one Key_Action may press: an option or a short extension,
// never a card, account or phone number.
const MAX_KEYS = 6;
// The most of the menu's words since the last Action that go to the Fast_Model.
const MAX_HEARD_CHARS = 1_200;
// What the assistant says to a voice assistant that asks again (1 Dec 2026).
// A spoken answer that asks for a person. At most AGENT_ASK_LIMIT a call
// (Marriott call 3786dfaf: "Can I speak to an advisor, please?" again and again).
const AGENT_ASK = /\b(advisor|adviser|agent|representative|associate|operator|real person|a person|someone)\b/i;
export const AGENT_ASK_LIMIT = 2;
// The line didn't understand, or asks again what the caller needs: the only
// times a second request for a person is made.
// WestJet call 6d800d55 (1 Dec 2026). A line that says it is a bot; a line
// that is passing the call to a person; a voice assistant saying it is working
// on the answer ("Please hold on while I get that sorted for you."), which is
// not the queue; a person introducing themselves.
const BOT_SELF = /\b(virtual|automated|digital|ai|a\.i\.)\s+(assistant|agent|helper)\b|\bnot a live (agent|person)\b/i;
const TRANSFER =
  /\b(transfer\w*|connect(ing)? you|put(ting)? you through|next available|estimated wait|wait time|in the queue|(an?|the|next|our|a live) (available )?(agent|associate|representative|advisor|adviser|specialist|team member|person)\b|(hold|wait) for (the|a|an|our) [\w ]{0,30}(team|department|agent|associate|representative|advisor|specialist))/i;
const ASSISTANT_WORKING =
  /\b(hold on|one moment|bear with me|give me a (moment|second)|just a (moment|second)|please (hold|wait))\b[^.?!]{0,40}\b(while|as)\s+I\s+(get|check|look|pull|find|sort|search|grab|confirm|review|fetch|process|work)|\blet me (check|look|get|pull|find|see|sort)\b/i;
const HUMAN_INTRO = /\b([Mm]y name is|[Mm]y name's|[Tt]his is|[Yy]ou'?re speaking (with|to)|[Yy]ou'?ve reached)\s+[A-Z][a-z]+|\b(I'?m|I am)\s+[A-Z][a-z]+\b(?!['’]s)/;
// Someone giving their own name, the way people answer and recordings don't
// ("This is Air India" is a recording, so only these forms).
const NAMED_SELF = /\b(?:[Mm]y name is|[Mm]y name's|[Yy]ou'?re speaking (?:with|to)|[Yy]ou are speaking (?:with|to))\s+[A-Z][a-z]+/;
// An option for another language ("Pour continuer en français, appuyez sur le
// 2", "Para español, oprima nueve"): never keyed for an English-speaking caller.
const OTHER_LANGUAGE = /\b(appuyez|appuyer|oprima|marque|presione|pulse|pour continuer|en français|para (español|continuar)|en español)\b/i;
const ENGLISH_PRESS = /\b(press|dial|select|push)\s+(\d|one|two|three|four|five|six|seven|eight|nine|zero|star|pound|hash)\b/i;

const ASKS_AGAIN = /\b(not sure (i|we) understand|didn'?t (get|catch|understand)|did not (get|catch|understand)|sorry|say that again|repeat that|what (are|were) you calling|what would you like|how (can|may) (i|we) help|what can (i|we) help|tell me (what|why)|what do you need)\b/i;

// A spoken answer with any request for a person taken out, sentence by
// sentence, or '' when nothing else is left.
// The caller's problem as one spoken sentence, for a first answer that asked
// only for a person (owner, 1 Dec 2026: "It has to explain the problem and
// then at the right time it should ask if it can talk to an agent"). Empty
// when the reason can't be said safely (digits, or words the engine never says).
function explainReason(reason: string): string {
  const text = oneLine(reason, 140).replace(/\s+/g, ' ').trim();
  if (text === '' || /\d{4,}/.test(text.replace(/\s/g, '')) || SENSITIVE.test(text)) return '';
  const sentence = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.?!]$/.test(sentence) ? sentence : `${sentence}.`;
}

function withoutAgentAsk(phrase: string): string {
  return phrase
    .split(/(?<=[.?!])\s+/)
    .filter((sentence) => !AGENT_ASK.test(sentence))
    .join(' ')
    .trim();
}
const RECORDING_FORMS = RECORDING_PHRASES.map(normalForm);
// Asks a menu may make that the engine never answers (Req 6.9).
const SENSITIVE =
  /\b(card|credit|debit|date of birth|birth ?date|birthday|social security|ssn|identity|id number|passport|password|passcode|pin|security code|payment|pay|purchase|buy|account number)\b/i;
// What the caller's Account_Number may answer (safety.md): a menu asking for
// an account, reference, customer, membership or policy number, and nothing
// that asks for anything SENSITIVE beyond that.
const ACCOUNT_ASK = /\b(account|reference|customer|membership|member|policy|case|ticket|order)\b[\s\w-]{0,20}?\b(number|no\.?|id|code)\b|\b(account|reference|customer)\b/i;
const NEVER_FOR_ACCOUNT =
  /\b(card|credit|debit|date of birth|birth ?date|birthday|social security|ssn|identity|id number|passport|password|passcode|pin|security code|payment|pay|purchase|buy|zip|postal|phone number)\b/i;

type Fx = Effect[];

// ---- small helpers -------------------------------------------------------

function mask(text: string): string {
  return maskPhoneNumbers(text);
}

// One line, at most `max` characters, masked.
function oneLine(text: string, max: number): string {
  const line = mask(text.replace(/\s+/g, ' ').trim());
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

// STT text with its sound tags ("[music]", "(laughs)") taken out. The
// runner's "[account number]" mark (a menu reading the caller's number back)
// is not a sound tag, so it stays.
const ACCOUNT_MARK = '[account number]';
function spoken(text: string): string {
  return text
    .replace(/\[[^\]]*\]|\([^)]*\)|♪/g, (tag) => (tag === ACCOUNT_MARK ? tag : ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function hasWords(text: string): boolean {
  return /\p{L}/u.test(text);
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

function log(fx: Fx, level: 'info' | 'warn', message: string, fields: Record<string, string | number | boolean | null> = {}): void {
  const masked: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(fields)) masked[k] = typeof v === 'string' ? mask(v) : v;
  fx.push({ kind: 'log', level, message: mask(message), fields: masked });
}

function maskBody(body: CallEventBody): CallEventBody {
  switch (body.type) {
    case 'menu_heard':
    case 'speech_said':
    case 'summary':
      return { ...body, text: mask(body.text) };
    case 'transcript_line':
      return { ...body, text: mask(body.text) };
    case 'key_pressed':
      return { ...body, reason: mask(body.reason) };
    default:
      return body;
  }
}

// What a Call_Event adds to the summary's timeline: who said or did it, in
// plain roles, from the masked event (the user is never transcribed).
const TIMELINE_MAX = 80;
const SPEAKER_ROLE = { menu: 'company_system', agent: 'company_person', assistant: 'on_hold' } as const;
function timelineLine(body: CallEventBody): SummaryLine | null {
  switch (body.type) {
    case 'transcript_line':
      return { who: SPEAKER_ROLE[body.speaker], text: body.text };
    case 'speech_said':
      return { who: 'on_hold_said', text: body.text };
    case 'key_pressed':
      return { who: 'on_hold_pressed', text: body.keys };
    case 'on_hold':
      return { who: 'event', text: 'The company put the call on hold.' };
    case 'person_detected':
      return { who: 'event', text: 'A person at the company answered.' };
    case 'user_joined':
      return { who: 'event', text: 'The customer joined the call.' };
    case 'user_took_over':
      return { who: 'event', text: 'The customer took over the line.' };
    case 'handed_back':
      return { who: 'event', text: 'The customer handed the line back to On Hold.' };
    default:
      return null;
  }
}

function emit(c: CallState, body: CallEventBody, now: number, fx: Fx): CallState {
  const masked = maskBody(body);
  fx.push({ kind: 'emit', callId: c.callId, anonId: c.anonId, event: { callId: c.callId, at: now, seq: c.seq, ...masked } as never });
  const transcript =
    masked.type === 'transcript_line' ? [...c.transcript, { speaker: masked.speaker, text: masked.text }] : c.transcript;
  const line = timelineLine(masked);
  const timeline = line === null ? c.timeline : [...c.timeline, line].slice(-TIMELINE_MAX);
  const personAnswered = c.personAnswered || masked.type === 'person_detected';
  return { ...held(c, masked.type, now), seq: c.seq + 1, transcript, timeline, personAnswered };
}

// How the call ended, in one plain sentence for the summary.
function endingOf(c: CallState, by: EndedBy): string {
  const joined = c.joinedAtMs !== null;
  switch (by) {
    case 'user':
      if (joined) return 'The customer joined a person at the company, then ended the call.';
      if (c.onLine) return 'The customer, on the line themselves after taking over, ended the call.';
      return c.personAnswered
        ? 'A person at the company answered, and the customer ended the call before joining.'
        : 'The customer ended the call before a person answered.';
    case 'user_left':
      return 'The customer, on the line themselves after taking over, hung up.';
    case 'company':
      if (joined) return 'The call ended after the customer joined a person at the company.';
      if (c.onLine) return 'The call ended while the customer was on the line themselves.';
      return c.personAnswered
        ? "The company's line hung up after a person answered, before the customer joined."
        : "The company's line hung up before a person answered.";
    case 'length_cap':
      return 'On Hold ended the call when it reached its time limit.';
    case 'hold_cap':
      return 'On Hold ended the call after the longest hold it waits for.';
    case 'not_placed':
      return 'The call was never placed.';
    case 'no_answer':
      return "The company's line didn't answer, or the call couldn't be placed.";
    case 'no_join':
      return "A person answered, but the customer didn't join in time, so On Hold apologised and ended the call.";
  }
}

// The Call_Events that change the status the app shows (pwa Req 5.1).
// Taking the line ends the hold; a hand-back opens it again with on hold.
const STATUS_EVENTS: ReadonlySet<string> = new Set([
  'call_started',
  'call_answered',
  'menu_heard',
  'key_pressed',
  'on_hold',
  'person_detected',
  'user_joined',
  'user_took_over',
  'call_ended',
]);

// Hold time counted the way the app counts it (pwa Req 5.3), so the
// Call_Record and the screen agree: a hold ends at the next Call_Event that
// changes the status, such as a person answering, and not at the call's end.
function held(c: CallState, type: string, now: number): CallState {
  if (!STATUS_EVENTS.has(type)) return c;
  if (type === 'on_hold') return c.holdOpenAtMs === null ? { ...c, holdOpenAtMs: now } : c;
  if (c.holdOpenAtMs === null) return c;
  return { ...c, heldSeconds: c.heldSeconds + Math.max(0, Math.floor((now - c.holdOpenAtMs) / 1000)), holdOpenAtMs: null };
}

// Whole seconds on hold over the call, a hold still under way counted to `now`.
export function holdSecondsOf(c: CallState, now: number): number {
  return c.heldSeconds + (c.holdOpenAtMs === null ? 0 : Math.max(0, Math.floor((now - c.holdOpenAtMs) / 1000)));
}

function line(c: CallState, speaker: Speaker, text: string, now: number, fx: Fx): CallState {
  return emit(c, { type: 'transcript_line', speaker, text }, now, fx);
}

function nextId(c: CallState): [CallState, number] {
  return [{ ...c, nextId: c.nextId + 1 }, c.nextId];
}

function ask(c: CallState, model: 'fast' | 'planning', a: ModelAsk, now: number, fx: Fx, text = '', confidence = 0, serial = c.segmentSerial): CallState {
  const [c1, askId] = nextId(c);
  fx.push({ kind: 'askModel', callId: c.callId, askId, model, ask: a });
  return { ...c1, ask: { askId, purpose: a.purpose, deadlineMs: now + MODEL_TIMEOUT_MS, text, confidence, serial } };
}

const LISTEN: AfterClip = { kind: 'listen' };
const HANG_UP: AfterClip = { kind: 'hang_up' };

function playClip(c: CallState, clip: ClipRef, then: AfterClip, fx: Fx): [CallState, number] {
  const [c1, clipId] = nextId(c);
  fx.push({ kind: 'clipUpdate', callId: c.callId, clipId, clip, then });
  const chars = clip.name === 'phrase' ? clip.text.length : 0;
  return [{ ...c1, usage: { ...c1.usage, ttsChars: c1.usage.ttsChars + chars } }, clipId];
}

// ---- On Hold's turn to speak (1 Dec 2026, Apple call 2a76eb21) -----------

// The line is quiet: no sound for a moment, no Segment open, and nothing it
// said still being transcribed.
function lineQuiet(c: CallState, now: number): boolean {
  if (c.segmenter.open || c.segmentStarts.length > 0) return false;
  return c.lastSoundMs === null || now - c.lastSoundMs >= QUIET_BEFORE_SPEAKING_MS;
}

// Plays a waiting spoken answer once the line is quiet, or once it has
// waited long enough. Only now is it said, and counted.
function trySpeak(c: CallState, now: number, fx: Fx): CallState {
  const s = c.speaking;
  if (s?.stage !== 'waiting') return c;
  if (c.agent.mode !== 'off') return { ...c, speaking: null }; // the voice agent has, or is taking, the line
  if (c.phase !== 'menu' || !c.listening) return { ...c, speaking: null };
  if (!lineQuiet(c, now) && now < s.capMs) return c;
  const [c1, clipId] = playClip(c, { name: 'phrase', text: s.phrase }, LISTEN, fx);
  let next = emit(c1, { type: 'speech_said', text: s.phrase }, now, fx);
  next = {
    ...next,
    spokenAnswers: next.spokenAnswers + 1,
    saidPhrases: [...next.saidPhrases, normalForm(s.phrase)].slice(-10),
    saidTexts: [...next.saidTexts, mask(s.phrase)].slice(-10),
  };
  return { ...next, speaking: { stage: 'playing', clipId, capMs: now + SPEAK_PLAY_CAP_MS } };
}

// What the line said that began before On Hold's answer finished playing:
// a re-prompt the answer already covers, or words On Hold talked over.
// A Segment's start includes its pre-roll, and the clip-done webhook arrives
// a little after the clip ends, hence the grace.
const SPOKEN_OVER_GRACE_MS = 250;

// How sure the menu ask is when it says a person picked up.
const PERSON_FROM_MENU_CONFIDENCE = 0.9;

function spokenOver(c: CallState, heardAtMs: number): boolean {
  const began = heardAtMs + SPOKEN_OVER_GRACE_MS;
  if (c.speaking?.stage === 'playing') return true;
  if (c.speaking?.stage === 'waiting') return began < c.speaking.sinceMs;
  return c.spokeUntilMs !== null && began < c.spokeUntilMs;
}

function stopListening(c: CallState, fx: Fx): CallState {
  if (c.streamLive) fx.push({ kind: 'stopStream', callId: c.callId });
  if (c.listening) fx.push({ kind: 'sttClose', callId: c.callId });
  return { ...c, listening: false, streamLive: false, listenIn: false, segmenter: CLOSED };
}

export function browserIdentity(anonId: string): string {
  return `user_${anonId.replace(/[^A-Za-z0-9]/g, '').slice(0, 64)}`;
}

// ---- the Active_Path -----------------------------------------------------

// The last step is a voice assistant (see menuAnswer).
function inVoiceAssistant(c: CallState): boolean {
  const last = c.steps[c.steps.length - 1];
  return last !== undefined && last.heard.kind === 'prompt' && isVoiceAssistantPrompt(last.heard.text);
}

function path(c: CallState): CallPath | null {
  return c.steps.length === 0 ? null : { companyId: c.companyId, steps: c.steps };
}

function goalLabels(c: CallState): string[] {
  return c.goalLabel === UNKNOWN_GOAL ? [] : [c.goalLabel];
}

function addStep(c: CallState, heard: HeardItem, now: number): CallState {
  const first = c.steps.length === 0;
  const action: Action = first ? { kind: 'connect' } : (c.pendingAction?.action ?? { kind: 'wait' });
  const at = first ? (c.answeredAtMs ?? now) : (c.pendingAction?.at ?? now);
  const step: PathStep = { action, at: Math.min(at, heard.heardAt), heard };
  return { ...c, steps: [...c.steps, step], pendingAction: null };
}

// The queue outcome, or a person in its place (menu-map Req 2.7: an outcome is last).
function setOutcome(c: CallState, outcome: 'queue' | 'person', confidence: number, now: number): CallState {
  const heard: HeardItem = { kind: 'outcome', outcome, heardAt: now, confidence: clamp01(confidence), goalLabels: goalLabels(c) };
  const last = c.steps[c.steps.length - 1];
  if (outcome === 'person' && last !== undefined && last.heard.kind === 'outcome') {
    const steps = [...c.steps.slice(0, -1), { ...last, heard: { ...heard, heardAt: Math.max(now, last.heard.heardAt) } }];
    return { ...c, steps };
  }
  if (c.steps.length === 0) return c; // nothing heard before it: no path to keep
  return addStep(c, heard, now);
}

// ---- ending --------------------------------------------------------------

function endCall(c: CallState, status: FinalCallStatus, now: number, fx: Fx, hangUp: boolean, by: EndedBy): CallState {
  if (c.phase === 'ended') return c;
  const ending = endingOf(c, by);
  let next = c;
  if (hangUp && c.createdAtMs !== null) fx.push({ kind: 'hangUp', callId: c.callId });
  if (next.listening) fx.push({ kind: 'sttClose', callId: c.callId });
  next = { ...next, listening: false, streamLive: false, segmenter: CLOSED, confirming: null, joinDeadlineMs: null };
  next = emit(next, { type: 'call_ended', status }, now, fx);
  next = { ...next, phase: 'ended', endedAtMs: now, finalStatus: status, queued: [], endedBy: by };
  log(fx, 'info', 'call ended', { callId: c.callId, status });
  return ask(
    next,
    'planning',
    {
      purpose: 'summary',
      transcript: next.transcript,
      path: path(next),
      status,
      holdSeconds: holdSecondsOf(next, now),
      tookOver: next.takeOvers > 0 && next.tookOverAtMs !== null,
      timeline: next.timeline,
      ending,
    },
    now,
    fx,
  );
}

// A summary built from the Call_Path and the final Call_Status (Req 4.12).
export function fallbackSummary(c: CallState): string {
  const keys = c.steps.flatMap((s) => (s.action.kind === 'key' ? [s.action.keys] : []));
  const pending = c.pendingAction?.action;
  if (pending?.kind === 'key') keys.push(pending.keys);
  const pressed = keys.length === 0 ? 'Pressed no keys' : `Pressed ${keys.join(', then ')}`;
  const held = c.holdStartedAtMs === null ? '' : ', waited on hold';
  const end: Record<FinalCallStatus, string> = {
    ended:
      c.joinedAtMs !== null
        ? c.tookOverAtMs !== null
          ? 'You took over the call, then joined when a person answered.'
          : 'You joined the call.'
        : c.tookOverAtMs !== null
          ? 'You took over the call.'
          : 'The call ended.',
    missed: "A person answered, but you didn't join in time, so the call was ended with an apology.",
    cut_off: 'The call was cut off.',
  };
  return `${pressed}${held}. ${end[c.finalStatus ?? 'ended']}`;
}

function words(text: string, max: number): string {
  const all = text.trim().split(/\s+/);
  return all.length <= max ? all.join(' ') : `${all.slice(0, max).join(' ')}…`;
}

function finish(state: Record<string, CallState>, c: CallState, summaryText: string | null, now: number, fx: Fx): void {
  const text = mask(words(summaryText !== null && hasWords(summaryText) ? summaryText : fallbackSummary(c), SUMMARY_MAX_WORDS));
  const done = emit(c, { type: 'summary', text }, now, fx);
  const record: CallRecord = {
    callId: c.callId,
    anonId: c.anonId,
    companyId: c.companyId,
    goalLabel: c.goalLabel,
    reason: mask(c.reason),
    status: c.finalStatus ?? 'ended',
    holdSeconds: holdSecondsOf(c, c.endedAtMs ?? now),
    transcript: done.transcript,
    summary: text,
    costLines: costLines(done),
    createdAtMs: c.createdAtMs ?? c.startedAtMs,
    endedAtMs: c.endedAtMs ?? now,
    retentionEndsMs: (c.endedAtMs ?? now) + RETENTION_MS,
  };
  fx.push({ kind: 'writeRecord', record });
  Reflect.deleteProperty(state, c.callId);
}

// ---- start and dialling --------------------------------------------------

function start(ctx: EngineContext, calls: Record<string, CallState>, input: Extract<EngineInput, { kind: 'start' }>, fx: Fx): void {
  const { callId, anonId, companyId, nowMs } = input;
  const live = Object.values(calls).filter(isLive);
  const refuse = (reason: Extract<Effect, { kind: 'startRefused' }>['reason'], rule: DialRule | null = null): void => {
    fx.push({ kind: 'startRefused', callId, reason, rule });
    log(fx, 'info', 'start refused', { reason, rule, companyId });
  };
  if (calls[callId] !== undefined) return refuse('duplicate_call_id');
  const number = ctx.allowList(companyId);
  if (number === null) return refuse('not_on_allow_list');
  const check = checkDialNumber(number);
  if (!check.ok) return refuse('dial_rule', check.rule);
  const accountId = input.accountId ?? null;
  if (live.some((c) => c.anonId === anonId || (accountId !== null && c.accountId === accountId))) return refuse('one_call_per_user');
  if (live.filter((c) => c.companyId === companyId).length >= COMPANY_CONCURRENCY_CAP) return refuse('company_concurrency');
  const c: CallState = {
    callId,
    anonId,
    accountId,
    joinBy: accountId === null ? 'browser' : (input.joinBy ?? 'browser'),
    companyId,
    reason: input.reason,
    accountKind: input.accountKind ?? 'none',
    phase: 'planning',
    goalLabel: UNKNOWN_GOAL,
    startedAtMs: nowMs,
    createdAtMs: null,
    answeredAtMs: null,
    holdStartedAtMs: null,
    heldSeconds: 0,
    holdOpenAtMs: null,
    joinedAtMs: null,
    endedAtMs: null,
    finalStatus: null,
    seq: 0,
    nextId: 1,
    ask: null,
    queued: [],
    heard: '',
    heardPieces: [],
    spokenAnswers: 0,
    saidPhrases: [],
    saidTexts: [],
    botLine: false,
    transferHeard: false,
    speaking: null,
    // The voice-assistant agent takes a talking voice assistant on a real
    // company's line; the demo helpline's one spoken step is answered by the engine.
    agent: { ...AGENT_LINE_OFF, allowed: ctx.voiceAgent === true && companyId !== DEMO_COMPANY },
    spokeUntilMs: null,
    heardConfidence: 1,
    heardStartMs: null,
    segmentStarts: [],
    segmentSerial: 0,
    segmenter: CLOSED,
    lastSoundMs: null,
    lastWordsMs: null,
    segmentsHeard: [],
    announcements: [],
    confirming: null,
    confirmationsUsed: 0,
    pendingPersonText: null,
    streamLive: false,
    listening: false,
    listenIn: false,
    noticeClipId: null,
    noticeDone: false,
    machineAsked: false,
    dialId: null,
    joinDeadlineMs: null,
    apologyClipId: null,
    apologyCapMs: null,
    takeOvers: 0,
    onLine: false,
    tookOverAtMs: null,
    resumePhase: null,
    takeOverDials: [],
    steps: [],
    pendingAction: null,
    keyResent: false,
    zeroForPerson: false,
    refusedHeard: null,
    pendingOption: null,
    menuQuiet: 'none',
    transcript: [],
    timeline: [],
    personAnswered: false,
    endedBy: null,
    usage: { sttFrames: 0, ttsChars: 0, fastIn: 0, fastOut: 0, planningIn: 0, planningOut: 0 },
  };
  fx.push({ kind: 'startAccepted', callId });
  calls[callId] = ask(c, 'planning', { purpose: 'goal', reason: input.reason }, nowMs, fx);
}

const GOAL_LABEL = /^[a-z][a-z0-9 -]{0,39}$/;

function cleanGoal(label: string | null | undefined): string | null {
  const g = (label ?? '').trim().toLowerCase();
  return GOAL_LABEL.test(g) && g !== UNKNOWN_GOAL ? g : null;
}

function dial(ctx: EngineContext, c: CallState, goal: string | null, now: number, fx: Fx): CallState {
  const goalLabel = goal ?? UNKNOWN_GOAL;
  let next: CallState = { ...c, ask: null, goalLabel };
  next = emit(next, { type: 'call_started', companyId: c.companyId, goalLabel }, now, fx);
  // Looked up now, at the moment of the create-call request (Req 5.5).
  const to = ctx.allowList(c.companyId);
  if (to === null) {
    log(fx, 'warn', 'company left the allow-list before dialling', { callId: c.callId, companyId: c.companyId });
    return endCall(next, 'cut_off', now, fx, false, 'not_placed');
  }
  // The dial rules, on the number about to be dialled (task 12; safety.md).
  const check = checkDialNumber(to);
  if (!check.ok) {
    log(fx, 'warn', 'the dial rules refused the number before dialling', { callId: c.callId, companyId: c.companyId, rule: check.rule });
    return endCall(next, 'cut_off', now, fx, false, 'not_placed');
  }
  fx.push({
    kind: 'createCall',
    callId: c.callId,
    to,
    from: ctx.assistantNumber,
    timeLimit: callLengthCapMs(c.companyId) / 1000,
  });
  log(fx, 'info', 'call placed', { callId: c.callId, companyId: c.companyId });
  return { ...next, phase: 'dialling', createdAtMs: now };
}

// ---- answered: the menu --------------------------------------------------

// Nothing is pressed or said until the line is heard: every menu is decided
// on this call, from what it says (owner, 2 Dec 2026).
function answered(c: CallState, now: number, fx: Fx): CallState {
  const next: CallState = { ...c, phase: 'menu', answeredAtMs: now, listening: true };
  // The page leaves Dialling now, not at the first words heard (1 Dec 2026).
  return emit(next, { type: 'call_answered' }, now, fx);
}

function isSensitive(text: string): boolean {
  return SENSITIVE.test(text);
}

// Keys and phrases the engine refuses to send (Req 6.9): anything a
// sensitive prompt asks for beyond one offered option that is not itself
// sensitive, and any run of the caller's own digits.
function refusedChoice(c: CallState, heard: string, choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): string | null {
  if (choice.kind === 'account') {
    if (c.accountKind === 'none') return 'no account number was given';
    if (choice.how === 'key' && c.accountKind === 'mixed') return 'an account number with letters can only be said';
    if (!ACCOUNT_ASK.test(heard)) return 'the menu did not ask for an account number';
    if (NEVER_FOR_ACCOUNT.test(heard)) return 'a sensitive prompt';
    return null;
  }
  if (choice.kind === 'key') {
    if (choice.keys.length > MAX_KEYS) return 'more keys than a menu option takes';
    if (OTHER_LANGUAGE.test(heard) && !ENGLISH_PRESS.test(heard)) return 'an option in another language';
    const reasonDigits = c.reason.replace(/\D/g, '');
    if (choice.keys.length >= 4 && reasonDigits.includes(choice.keys.replace(/\D/g, ''))) return 'digits from the reason';
    if (!isSensitive(heard)) return null;
    const option = parseMenuOptions(heard).find((o) => o.key === choice.keys);
    if (choice.keys.length === 1 && option !== undefined && !isSensitive(option.label)) return null;
    return 'a sensitive prompt';
  }
  if (choice.kind === 'speech') {
    if (isSensitive(heard) || isSensitive(choice.phrase)) return 'a sensitive prompt';
    if (/\d{4,}/.test(choice.phrase.replace(/\s/g, ''))) return 'digits in the phrase';
  }
  return null;
}

// A menu the map draws: two or more options to press.
function isMapMenu(text: string): boolean {
  return parseMenuOptions(text).length >= 2;
}

// ---- the same menu again (Air India call, 2 Dec 2026) --------------------
//
// A menu that ran from its last option into "Sorry, we did not receive any
// response.", was read again after "Please try again.", and whose last words
// ("Please press two.") came as a Segment of their own: each was taken as a
// new menu, drew a box, and was asked about again, so the map showed four
// menus for three and 1 was pressed twice. Each is the same menu: it never
// draws a box, and once its key is pressed it is never asked about again.

// A sentence in which the line says it got no key, or one it can't use.
const REPROMPT_SENTENCE =
  /[^.!?]*\b(?:(?:did not|didn'?t) (?:receive|get|hear|catch)\b|no (?:response|input|selection)\b|invalid (?:entry|selection|option|input|choice)\b|not a valid\b|try again\b)[^.!?]*[.!?]*/gi;
const REPROMPT = new RegExp(REPROMPT_SENTENCE.source, 'i');
// Twilio's key presses landed 522 to 1,225 ms after the update (docs/runs.md,
// 24 Nov 2026). A line that takes a key stops reading at once; one that goes
// on for more than LINE_STOPS_MS after that ignored it (it takes no key while
// its prompt plays), and the key is pressed once more as soon as it stops.
const KEY_LANDED_MS = 1_300;
const LINE_STOPS_MS = 1_000;
// A menu the model listened on, then nothing more for this long: the line is
// waiting for a key (Air India's booking menu hung up some 8 s after it ended).
const MENU_QUIET_MS = 1_500;

function squash(text: string): string {
  return normalForm(text).replace(/\s/g, '');
}

// The last step, when it is a menu the map draws.
function lastMenu(c: CallState): string | null {
  const last = c.steps.at(-1);
  return last !== undefined && last.heard.kind === 'prompt' && isMapMenu(last.heard.text) ? last.heard.text : null;
}

// What was heard is the menu already on the map: some of its options again,
// options that go on after its last key (it was still being read), a part of
// its words, or the line asking for a key again.
export function sameMenu(menu: string, text: string): boolean {
  const known = parseMenuOptions(menu);
  const options = parseMenuOptions(text);
  if (options.length > 0) {
    // Anything besides options, the menu's own words or a "try again" is a new
    // prompt (Air India, 2 Dec 2026: "...press five. Please enter your
    // thirteen-digit ticket number." was taken for the menu still reading,
    // and 2 was pressed into the ticket number).
    if (!onlyMenuWords(menu, text)) return false;
    const again = options.every((o) => known.some((k) => k.key === o.key && squash(k.label) === squash(o.label)));
    const digits = (list: readonly { key: string }[]): number[] => list.flatMap((o) => (/^\d$/.test(o.key) ? [Number(o.key)] : []));
    const after = digits(known).length > 0 && digits(options).length === options.length && Math.min(...digits(options)) > Math.max(...digits(known));
    return again || after;
  }
  const rest = squash(text.replace(REPROMPT_SENTENCE, ' '));
  if (rest === '') return REPROMPT.test(text);
  return squash(menu).includes(rest);
}

// Every sentence of `text` names an option, asks for a key again, or is part
// of the menu's own words.
function onlyMenuWords(menu: string, text: string): boolean {
  const whole = squash(menu);
  const sentences = text.replace(REPROMPT_SENTENCE, ' ').match(/[^.!?]+[.!?]*/g) ?? [];
  return sentences.every((sentence) => {
    const words = squash(sentence);
    return words === '' || parseMenuOptions(sentence).length > 0 || whole.includes(words);
  });
}

const KEY_WORDS: Readonly<Record<string, string>> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '*': 'star|asterisk',
  '#': 'pound|hash',
};

// A single key a menu that reads out its options never names is refused: on
// the Air India call 4 was pressed on a menu that offered only 1 and 2. The
// menu is what was heard since the last Action, and the menu on the map when
// no key has been pressed from it yet.
function offersKey(c: CallState, heard: string, keys: string): boolean {
  const word = KEY_WORDS[keys];
  if (keys.length !== 1 || word === undefined) return true;
  const menu = lastMenu(c);
  const still = menu !== null && c.pendingAction?.action.kind !== 'key' ? menu : '';
  if (parseMenuOptions(heard).length === 0 && parseMenuOptions(still).length === 0) {
    // Nothing offered now, and the last menu already has its key (Air India, 2 Dec 2026: 5 pressed again on "This call may be
    // recorded"): there is nothing to press. Before any key, a menu not yet read in options leaves nothing to check.
    return c.pendingAction?.action.kind !== 'key';
  }
  const named = new RegExp(`(?:^|[^\\w*#])(?:${keys.replace(/[*#]/, '\\$&')}|${word})(?![\\w*#])`, 'i');
  return named.test(`${still} ${heard}`);
}

// The line asks for a booking, ticket, account or other number (Air India, 2 Dec
// 2026: "enter your thirteen-digit ticket number"). With none given, 0 once is
// the way to a person; waiting gets "no response" and the line hangs up.
const ASKS_FOR_NUMBER =
  /\b(?:enter|say|key in|type|provide|tell us)\b[^.!?]*\b(?:number|pnr|reference|confirmation|booking|ticket|code|digits)\b/i;
function zeroWayOut(c: CallState, heard: string, keys: string): boolean {
  return keys === '0' && !c.zeroForPerson && c.accountKind === 'none' && ASKS_FOR_NUMBER.test(heard);
}

// The line names `keys` as an option in `text` ("press one", "press 1").
function namedIn(text: string, keys: string): boolean {
  return parseMenuOptions(text).some((o) => o.key === keys);
}

// After an action, sound on the line and no words for this long is the queue's
// music: Air India played 2.5 minutes of it after "This call may be recorded".
export const WORDLESS_HOLD_MS = 20_000;
function wordlessHold(c: CallState, now: number): boolean {
  if (c.phase !== 'menu' || c.agent.mode !== 'off' || c.ask !== null || c.queued.length > 0 || c.pendingAction === null) return false;
  if (c.steps.length === 0 || c.lastSoundMs === null || now - c.lastSoundMs > 3_000) return false;
  return now - Math.max(c.pendingAction.at, c.lastWordsMs ?? 0) >= WORDLESS_HOLD_MS;
}

// The line said nothing more after a menu the model listened on.
function menuWaiting(c: CallState, now: number): boolean {
  if (c.segmenter.open || c.segmentStarts.length > 0 || c.lastSoundMs === null) return false;
  return now - c.lastSoundMs >= MENU_QUIET_MS && c.heard !== '' && c.confirming === null && c.speaking === null;
}

function refusedAsk(c: CallState, key: string, now: number, fx: Fx): CallState {
  const offered = parseMenuOptions(c.heard).map((o) => o.key);
  const a: ModelAsk = {
    purpose: 'menu',
    reason: c.reason,
    goalLabel: c.goalLabel,
    path: path(c),
    heard: c.heard,
    pieces: c.heardPieces,
    account: c.accountKind,
    spoken: c.spokenAnswers,
    said: c.saidTexts,
    refused: { key: key.length === 1 ? key : 'several', offered },
  };
  return ask({ ...c, refusedHeard: c.heard }, 'fast', a, now, fx, c.heardPieces.at(-1) ?? c.heard, c.heardConfidence);
}

function menuQuietAsk(c: CallState, now: number, fx: Fx): CallState {
  log(fx, 'info', 'the line went quiet after a menu: asked again', { callId: c.callId });
  const a: ModelAsk = {
    purpose: 'menu',
    reason: c.reason,
    goalLabel: c.goalLabel,
    path: path(c),
    heard: c.heard,
    pieces: c.heardPieces,
    account: c.accountKind,
    spoken: c.spokenAnswers,
    said: c.saidTexts,
    quiet: true,
  };
  return ask({ ...c, menuQuiet: 'asked' }, 'fast', a, now, fx, c.heardPieces.at(-1) ?? c.heard, c.heardConfidence);
}

// A Segment of the menu whose key was just pressed: the line asking again or
// still reading. Never asked about, never a box. If the line went on talking
// well after the key should have landed, it ignored the key, so the same key
// is pressed once more now, as the menu stops; a line that took the key stops
// reading at once, and what it reads next is a new menu.
function menuAgain(c: CallState, endedAtMs: number, pressed: { readonly action: Action; readonly at: number }, now: number, fx: Fx): CallState {
  const next: CallState = { ...c, heard: '', heardPieces: [], heardConfidence: 1, heardStartMs: null };
  const ignored = endedAtMs >= pressed.at + KEY_LANDED_MS + LINE_STOPS_MS;
  if (pressed.action.kind !== 'key' || c.keyResent || !ignored) {
    log(fx, 'info', 'the same menu again; already answered', { callId: c.callId });
    return next;
  }
  log(fx, 'info', 'the menu kept reading after its key: pressed again', { callId: c.callId });
  fx.push({ kind: 'keyUpdate', callId: c.callId, keys: pressed.action.keys });
  const sent = emit(next, { type: 'key_pressed', keys: pressed.action.keys, reason: 'The line kept reading the same menu, so the key was pressed again.' }, now, fx);
  return { ...sent, keyResent: true };
}

// The option that led to the next step: the last step's menu and the key
// pending from it, when that menu lists the key.
function optionInto(c: CallState): string | null {
  const last = c.steps.at(-1);
  const pending = c.pendingAction?.action;
  if (last === undefined || last.heard.kind !== 'prompt' || pending?.kind !== 'key') return null;
  // The option's words as heard when its key was pressed: the step's own text may be the model's shorter copy.
  return c.pendingOption ?? parseMenuOptions(last.heard.text).find((o) => o.key === pending.keys)?.label ?? null;
}

function promptText(heard: string, prompt: string | null): string {
  if (prompt !== null && hasWords(prompt) && normalForm(heard).includes(normalForm(prompt))) return prompt.trim();
  return heard;
}

// The latest Segments that fit in max characters, the newest always kept
// (cut from its start if it alone is longer).
function lastPieces(pieces: readonly string[], max: number): string[] {
  const kept: string[] = [];
  let total = 0;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i] ?? '';
    if (kept.length === 0 && p.length > max) return [p.slice(-max)];
    if (total + p.length > max) break;
    kept.unshift(p);
    total += p.length + 1;
  }
  return kept;
}

function menuSegment(c: CallState, text: string, confidence: number, heardAtMs: number, endedAtMs: number, serial: number, now: number, fx: Fx): CallState {
  const all = c.heard === '' ? text : `${c.heard} ${text}`;
  const menu = lastMenu(c);
  const again = menu !== null && sameMenu(menu, all);
  const pressed = c.pendingAction?.action.kind === 'key' ? c.pendingAction : null;
  if (again && pressed !== null) return menuAgain(c, endedAtMs, pressed, now, fx);
  // The line read the menu to its end and asked again: it waits for a key now.
  const repeated = REPROMPT.test(all) && (again || isMapMenu(all));
  const next: CallState = {
    ...c,
    menuQuiet: 'none',
    heard: (c.heard === '' ? text : `${c.heard} ${text}`).slice(-MAX_HEARD_CHARS),
    heardPieces: lastPieces([...c.heardPieces, text], MAX_HEARD_CHARS),
    heardConfidence: Math.min(c.heard === '' ? 1 : c.heardConfidence, confidence),
    heardStartMs: c.heardStartMs ?? heardAtMs,
  };
  return ask(
    next,
    'fast',
    {
      purpose: 'menu',
      reason: c.reason,
      goalLabel: c.goalLabel,
      path: path(c),
      heard: next.heard,
      pieces: next.heardPieces,
      account: c.accountKind,
      spoken: c.spokenAnswers,
      said: c.saidTexts,
      ...(repeated ? { repeated: true } : {}),
    },
    now,
    fx,
    text,
    confidence,
    serial,
  );
}

// The menu on the map, waited through, asked about again: answered without a
// second box. Only a key or another wait is taken here.
function answerMenuAgain(
  c: CallState,
  choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice'],
  reason: string,
  answer: Extract<ModelAnswer, { purpose: 'menu' }>,
  now: number,
  fx: Fx,
): CallState {
  let next: CallState = { ...c, heard: '', heardPieces: [], heardConfidence: 1, heardStartMs: null };
  if (choice.kind !== 'key') return { ...next, pendingAction: { action: { kind: 'wait' }, at: now }, pendingOption: null };
  const option = parseMenuOptions(c.heard).find((o) => o.key === choice.keys)?.label ?? null;
  fx.push({ kind: 'keyUpdate', callId: c.callId, keys: choice.keys });
  next = emit(next, { type: 'key_pressed', keys: choice.keys, reason }, now, fx);
  if (next.goalLabel === UNKNOWN_GOAL) next = { ...next, goalLabel: cleanGoal(answer.goalLabel) ?? UNKNOWN_GOAL };
  return { ...next, pendingAction: { action: { kind: 'key', keys: choice.keys }, at: now }, keyResent: false, pendingOption: option };
}

function menuAnswer(c: CallState, answer: Extract<ModelAnswer, { purpose: 'menu' }> | null, now: number, fx: Fx): CallState {
  let next: CallState = { ...c, ask: null, menuQuiet: 'none' };
  // Only the kind of choice is logged, never the words heard or said.
  log(fx, 'info', 'menu choice', { callId: c.callId, kind: answer?.choice.kind ?? 'none' });
  if (answer === null || answer.choice.kind === 'listen') {
    // A Wait_Action: act on the next Segment (Req 6.12), or ask once more if the line goes quiet after a menu.
    const menu = c.menuQuiet === 'none' && isMapMenu(c.heard) && !isBotLine(c) && c.speaking === null;
    return { ...next, menuQuiet: c.menuQuiet === 'asked' ? 'asked' : menu ? 'listened' : 'none' };
  }
  const heard = next.heard;
  const reason = oneLine(answer.reason || 'Chosen for the reason given.', MAX_REASON_CHARS);
  let choice = answer.choice;
  let zero = false;
  // Asked for a number the caller didn't give, no key but one 0 goes in: any
  // other would be read as the start of that number.
  const numberAsked = choice.kind === 'key' && c.accountKind === 'none' && ASKS_FOR_NUMBER.test(heard) && !namedIn(heard, choice.keys);
  if (choice.kind === 'key' && next.agent.mode === 'off' && (numberAsked || !offersKey(next, heard, choice.keys))) {
    if (zeroWayOut(next, heard, choice.keys)) {
      // The one key a menu need not offer: 0, once, to reach a person when the line asks for a number the caller didn't give.
      log(fx, 'info', 'asked for a number the caller did not give: pressed 0 for a person', { callId: c.callId });
      zero = true;
    } else {
      log(fx, 'warn', 'menu choice refused', { callId: c.callId, why: 'a key the menu did not offer', key: choice.keys.length === 1 ? choice.keys : 'several' });
      // Asked again at once, told what is offered: a line asking for a number hangs up within seconds (Air India, 2 Dec 2026).
      // Kept as heard either way, so the next Segment is asked about with it.
      if (next.refusedHeard !== heard && heard !== '') return refusedAsk(next, choice.keys, now, fx);
      return next;
    }
  }
  if (zero) next = { ...next, zeroForPerson: true };
  const refused = refusedChoice(next, heard, choice);
  if (refused !== null) {
    log(fx, 'warn', 'menu choice refused', { callId: c.callId, why: refused });
    choice = { kind: 'wait' };
  }
  // A person who gives their name is a person, whatever the model made of it
  // (Air India, 2 Dec 2026: "Welcome to Air India. My name is Nidhi. How may I
  // assist you?" was talked to as a voice assistant for 90 seconds). A line
  // that called itself a virtual assistant is still kept apart (personAllowed).
  const lastPiece = next.heardPieces.at(-1) ?? heard;
  if (choice.kind !== 'person' && choice.kind !== 'key' && NAMED_SELF.test(lastPiece) && !BOT_SELF.test(heard) && personAllowed(next, lastPiece)) {
    log(fx, 'info', 'a person gave their name: taken as a person', { callId: c.callId, was: choice.kind });
    choice = { kind: 'person' };
  }
  if (choice.kind === 'person' && !personAllowed(next, next.heardPieces.at(-1) ?? heard)) {
    log(fx, 'info', 'person refused: the voice assistant itself', { callId: c.callId });
    choice = { kind: 'wait' };
  }
  if (choice.kind === 'queue' && isBotLine(next) && ASSISTANT_WORKING.test(heard) && !TRANSFER.test(heard)) {
    log(fx, 'info', 'queue refused: the voice assistant is working on it', { callId: c.callId });
    choice = { kind: 'wait' };
  }
  if (choice.kind === 'person') {
    // A live person picked up during the menu or a voice assistant, or after
    // a hold that went back to the menu: the person check, never speech.
    const text = next.heardPieces.at(-1) ?? heard;
    next = { ...next, heard: '', heardPieces: [], heardConfidence: 1, heardStartMs: null, speaking: null };
    return confirmPerson(next, text, PERSON_FROM_MENU_CONFIDENCE, next.segmentSerial, now, fx);
  }
  if (next.agent.mode !== 'off' && (choice.kind === 'speech' || choice.kind === 'wait' || choice.kind === 'key')) {
    // The voice-assistant agent has the line: it answers and presses keys
    // itself. The engine still listens, for a person, the queue or an
    // Account_Number request, which it handles itself.
    return { ...next, heard: '', heardPieces: [], heardConfidence: 1, heardStartMs: null };
  }
  // A voice assistant is one step on the map (Apple call 2a76eb21): a spoken
  // answer marks it, and while it is the last step its announcements and
  // further questions add no step; the next stage hangs off it by a wait.
  const voice = choice.kind === 'speech' || (inVoiceAssistant(next) && (choice.kind === 'wait' || choice.kind === 'account'));
  if (voice) {
    if (!inVoiceAssistant(next)) {
      const heardItem: HeardItem = { kind: 'prompt', text: VOICE_ASSISTANT_PROMPT, heardAt: next.heardStartMs ?? now, confidence: clamp01(next.heardConfidence), goalLabels: [] };
      next = emit(next, { type: 'menu_heard', text: VOICE_ASSISTANT_PROMPT, confidence: clamp01(next.heardConfidence) }, now, fx);
      next = addStep(next, heardItem, now);
    }
    next = next.botLine ? next : { ...next, botLine: true };
  } else if (choice.kind !== 'queue') {
    const text = promptText(heard, answer.prompt);
    if (!hasWords(text)) return next;
    const menu = lastMenu(next);
    if ((choice.kind === 'key' || choice.kind === 'wait') && menu !== null && sameMenu(menu, heard)) return answerMenuAgain(next, choice, reason, answer, now, fx);
    // Only a real menu is a step on the map (Marriott call f4c75157, where a
    // greeting, a French option and a recording notice each drew a box): a
    // prompt waited through without two or more options to press is said in
    // the transcript only, and the Action before it stays pending.
    if (choice.kind === 'wait' && !isMapMenu(text)) {
      return { ...next, heard: '', heardPieces: [], heardConfidence: 1, heardStartMs: null };
    }
    const heardItem: HeardItem = { kind: 'prompt', text: mask(text), heardAt: next.heardStartMs ?? now, confidence: clamp01(next.heardConfidence), goalLabels: [] };
    next = emit(next, { type: 'menu_heard', text, confidence: clamp01(next.heardConfidence) }, now, fx);
    const via = optionInto(next);
    next = addStep(next, heardItem, now);
    // Its name on the map comes from the Planning_Model, never waited on.
    fx.push({ kind: 'labelStep', callId: c.callId, text, via });
  }
  const pressedOption = choice.kind === 'key' ? (parseMenuOptions(heard).find((o) => o.key === choice.keys)?.label ?? null) : null;
  next = { ...next, heard: '', heardPieces: [], heardConfidence: 1, heardStartMs: null };
  switch (choice.kind) {
    case 'key':
      fx.push({ kind: 'keyUpdate', callId: c.callId, keys: choice.keys });
      next = emit(next, { type: 'key_pressed', keys: choice.keys, reason }, now, fx);
      if (next.goalLabel === UNKNOWN_GOAL) next = { ...next, goalLabel: cleanGoal(answer.goalLabel) ?? UNKNOWN_GOAL };
      return { ...next, pendingAction: { action: { kind: 'key', keys: choice.keys }, at: now }, keyResent: false, pendingOption: pressedOption };
    case 'speech': {
      // Never the same sentence twice, and a person asked for at most twice
      // a call (Marriott call 3786dfaf); the model is told what was said.
      const agentAsks = next.saidTexts.filter((t) => AGENT_ASK.test(t)).length;
      // The problem is explained first, and a person is never asked for in
      // two answers in a row (owner, 1 Dec 2026). After that, a person already
      // asked for: only again when the line didn't understand or asks again
      // what is needed, and never more than AGENT_ASK_LIMIT.
      const firstAnswer = next.saidTexts.length === 0;
      const lastAsked = AGENT_ASK.test(next.saidTexts.at(-1) ?? '');
      const askAgain = !firstAnswer && !lastAsked && (agentAsks === 0 || (agentAsks < AGENT_ASK_LIMIT && ASKS_AGAIN.test(heard)));
      const chosen = AGENT_ASK.test(choice.phrase) && !askAgain ? withoutAgentAsk(choice.phrase) : choice.phrase;
      const phrase = chosen === '' && firstAnswer ? explainReason(next.reason) : chosen;
      const repeat = next.saidPhrases.includes(normalForm(phrase)) || (next.speaking?.stage === 'waiting' && sameText(next.speaking.phrase, phrase));
      if (phrase === '' || repeat) {
        log(fx, 'info', repeat ? 'spoken answer not said: said before' : 'spoken answer not said: a person already asked for', { callId: c.callId });
        return { ...next, pendingAction: { action: { kind: 'wait' }, at: now } };
      }
      // A talking voice assistant on a real company's line goes to the voice
      // agent, which opens with this answer and carries the conversation on.
      if (agentCanTake(next)) return handToAgent(next, phrase, heard, now, fx);
      // It waits its turn: played once the line falls quiet (call 2a76eb21).
      const speaking = {
        stage: 'waiting' as const,
        phrase,
        sinceMs: now,
        capMs: now + SPEAK_WAIT_CAP_MS,
        heard: c.heard,
        pieces: c.heardPieces,
        heardConfidence: c.heardConfidence,
        heardStartMs: c.heardStartMs,
      };
      next = { ...next, speaking, pendingAction: { action: { kind: 'wait' }, at: now } };
      return trySpeak(next, now, fx);
    }
    case 'account': {
      // The number itself never enters the engine: the runner keys or says the
      // one it holds for this call. The map records a Wait_Action, so the
      // map never carries it (safety.md).
      if (choice.how === 'key') {
        fx.push({ kind: 'accountKeys', callId: c.callId, suffix: choice.suffix });
        next = emit(next, { type: 'transcript_line', speaker: 'assistant', text: 'Keyed in your account number.' }, now, fx);
      } else {
        const [c1] = playClip(next, { name: 'account' }, LISTEN, fx);
        next = emit(c1, { type: 'transcript_line', speaker: 'assistant', text: 'Said your account number.' }, now, fx);
      }
      return { ...next, pendingAction: { action: { kind: 'wait' }, at: now } };
    }
    case 'wait':
      return { ...next, pendingAction: { action: { kind: 'wait' }, at: now } };
    case 'queue':
      next = { ...next, transferHeard: true };
      next = emit(next, { type: 'on_hold' }, now, fx);
      next = setOutcome(next, 'queue', 1, now);
      return { ...next, phase: 'hold', holdStartedAtMs: next.holdStartedAtMs ?? now };
  }
}

// ---- on hold: recording or person (Req 7) --------------------------------

function holdSegment(c: CallState, text: string, confidence: number, form: string, seenBefore: boolean, serial: number, now: number, fx: Fx): CallState {
  // Step 1: the loop check. Step 2: a phrase only recordings say.
  if (seenBefore || RECORDING_FORMS.some((p) => p !== '' && form.includes(p))) {
    return recording(c, text, now, fx);
  }
  // Step 3: the Fast_Model.
  return ask(c, 'fast', { purpose: 'hold', text, announcements: c.announcements, ...(isBotLine(c) ? { assistantLine: true } : {}) }, now, fx, text, confidence, serial);
}

function recording(c: CallState, text: string, now: number, fx: Fx): CallState {
  const next = line(c, 'menu', text, now, fx);
  return { ...next, announcements: [...next.announcements, mask(text)].slice(-8) };
}

function holdAnswer(c: CallState, answer: Extract<ModelAnswer, { purpose: 'hold' }> | null, now: number, fx: Fx): CallState {
  const pending = c.ask;
  const segmentSerial = pending?.serial ?? c.segmentSerial;
  let next: CallState = { ...c, ask: null };
  const text = pending?.text ?? '';
  let label = answer?.label ?? 'unsure';
  if (label === 'recording') {
    const evidence = answer?.evidence ?? '';
    if (evidence.trim() === '' || !normalForm(text).includes(normalForm(evidence)) || normalForm(evidence) === '') label = 'unsure';
  }
  switch (label) {
    case 'recording':
      return recording(next, text, now, fx);
    case 'menu': {
      // Back to the menu step (Req 7.11): the queue outcome is no longer the
      // last step. The hold clock keeps running for the Hold_Cap.
      const last = next.steps[next.steps.length - 1];
      const steps = last?.heard.kind === 'outcome' ? next.steps.slice(0, -1) : next.steps;
      next = { ...next, phase: 'menu', steps, pendingAction: last === undefined ? null : { action: last.action, at: last.at } };
      next = line(next, 'menu', text, now, fx);
      return menuSegment(next, text, pending?.confidence ?? 0, now, now, segmentSerial, now, fx);
    }
    case 'unsure':
      return line(next, 'menu', text, now, fx);
    case 'person':
      if (!personAllowed(next, text)) {
        log(fx, 'info', 'person refused: the voice assistant itself', { callId: c.callId });
        return line(next, 'menu', text, now, fx);
      }
      return confirmPerson(next, text, clamp01(answer?.confidence ?? pending?.confidence ?? 0), segmentSerial, now, fx);
  }
}

// Step 4 (Req 7.13 to 7.15).
function confirmPerson(c: CallState, text: string, confidence: number, segmentSerial: number, now: number, fx: Fx): CallState {
  const noNewSegment = c.segmentSerial === segmentSerial && !c.segmenter.open;
  if (text.trim().endsWith('?') && noNewSegment) {
    const deadlineMs = (c.lastSoundMs ?? now) + QUESTION_SILENCE_MS;
    if (now >= deadlineMs) return personFound({ ...c, pendingPersonText: text }, confidence, now, fx);
    return { ...c, confirming: { by: 'question', deadlineMs, confidence }, pendingPersonText: text };
  }
  return confirmByClip({ ...c, pendingPersonText: text }, confidence, now, fx);
}

function confirmByClip(c: CallState, confidence: number, now: number, fx: Fx): CallState {
  if (c.confirmationsUsed >= CONFIRMATION_LIMIT) return unsure(c, now, fx);
  const [c1, clipId] = playClip(c, { name: 'confirmation' }, LISTEN, fx);
  const next = line(c1, 'assistant', CONFIRMATION_TEXT, now, fx);
  return { ...next, confirming: { by: 'clip', clipId, confidence }, confirmationsUsed: c.confirmationsUsed + 1 };
}

function unsure(c: CallState, now: number, fx: Fx): CallState {
  const text = c.pendingPersonText ?? '';
  const next: CallState = { ...c, confirming: null, pendingPersonText: null };
  return text === '' ? next : line(next, 'menu', text, now, fx);
}

function personFound(c: CallState, confidence: number, now: number, fx: Fx): CallState {
  let next: CallState = { ...c, confirming: null };
  if (c.pendingPersonText) next = line(next, 'agent', c.pendingPersonText, now, fx);
  next = { ...next, pendingPersonText: null };
  next = emit(next, { type: 'person_detected', confidence }, now, fx);
  next = setOutcome(next, 'person', confidence, now);
  // The Hand_Over starts with the Notice (Req 8.1).
  const [c1, clipId] = playClip(next, { name: 'notice' }, LISTEN, fx);
  next = line(c1, 'assistant', DEMO_NOTICE, now, fx);
  log(fx, 'info', 'person detected', { callId: c.callId });
  return { ...next, phase: 'notice', noticeClipId: clipId };
}

// ---- the Hand_Over (Req 8) -----------------------------------------------

// Where the user is rung: their verified phone, looked up now, when they
// chose it and have one (task 15; safety.md: only a number its owner
// verified), else the browser.
function joinTarget(ctx: EngineContext, c: CallState, dialId: number): AfterClip & { kind: 'dial' | 'dial_phone' } {
  if (c.joinBy === 'phone' && c.accountId !== null) {
    const to = ctx.verifiedNumber?.(c.accountId) ?? null;
    if (to !== null) return { kind: 'dial_phone', to, dialId };
  }
  return { kind: 'dial', identity: browserIdentity(c.anonId), dialId };
}

function ringUser(ctx: EngineContext, c: CallState, fx: Fx): CallState {
  const [c1, dialId] = nextId(c);
  const target = joinTarget(ctx, c, dialId);
  if (target.kind === 'dial_phone') fx.push({ kind: 'dialPhone', callId: c.callId, to: target.to, dialId });
  else fx.push({ kind: 'dialBrowser', callId: c.callId, identity: target.identity, dialId });
  log(fx, 'info', 'ringing the user', { callId: c.callId, by: target.kind === 'dial_phone' ? 'phone' : 'browser' });
  return { ...c1, phase: 'ringing', dialId, joinDeadlineMs: null };
}

// The Automated_Answer, then the user rung again: the clip's TwiML
// replaces any Dial in progress (Req 8.4).
function answerMachineQuestion(ctx: EngineContext, c: CallState, now: number, fx: Fx): CallState {
  const [c1, dialId] = nextId(c);
  const [c2] = playClip(c1, { name: 'automated_answer' }, joinTarget(ctx, c1, dialId), fx);
  const next = line(c2, 'assistant', AUTOMATED_ANSWER_TEXT, now, fx);
  return { ...next, phase: 'ringing', dialId, joinDeadlineMs: null, machineAsked: false };
}

function handoverSegment(c: CallState, text: string, now: number, fx: Fx): CallState {
  const next = line(c, 'agent', text, now, fx);
  return ask(next, 'fast', { purpose: 'handover', text }, now, fx, text);
}

function handoverAnswer(ctx: EngineContext, c: CallState, answer: Extract<ModelAnswer, { purpose: 'handover' }> | null, now: number, fx: Fx): CallState {
  let next: CallState = { ...c, ask: null };
  const kind = answer?.kind ?? 'other';
  if (kind === 'objection') {
    // Stop listening at once, and still ring the user (Req 8.3).
    log(fx, 'info', 'objection: transcription stopped', { callId: c.callId });
    next = stopListening(next, fx);
    return { ...next, queued: [] };
  }
  if (kind === 'machine_question') {
    // During the Notice, answered once it has finished; it says as much itself.
    return next.phase === 'ringing' ? answerMachineQuestion(ctx, next, now, fx) : { ...next, machineAsked: true };
  }
  return next;
}

// Nobody joined (Req 8.9). The Apology is said to the person, and the call
// ends only once it has been: when its clip ends (its TwiML hangs up), when
// the line hangs up, or at APOLOGY_CAP_MS. Nothing more is transcribed or
// asked, but the Listen_Stream runs on, so a page listening in hears the
// Apology too (1 Dec 2026, Costco call 4f9931c: the stream stopped the moment
// the window passed, so the owner never heard it).
function missed(c: CallState, now: number, fx: Fx): CallState {
  if (c.listening) fx.push({ kind: 'sttClose', callId: c.callId });
  const quiet: CallState = { ...c, listening: false, segmenter: CLOSED, confirming: null, joinDeadlineMs: null, queued: [] };
  const [c1, clipId] = playClip(quiet, { name: 'apology' }, HANG_UP, fx);
  const next = line(c1, 'assistant', DEMO_APOLOGY, now, fx);
  log(fx, 'info', 'apology playing', { callId: c.callId });
  return { ...next, phase: 'apologising', apologyClipId: clipId, apologyCapMs: now + APOLOGY_CAP_MS };
}

// The Apology was said, or ran out of time: the call ends, missed.
function apologyOver(c: CallState, now: number, fx: Fx, hangUp: boolean): CallState {
  const quiet = stopListening(c, fx);
  return endCall({ ...quiet, apologyClipId: null, apologyCapMs: null }, 'missed', now, fx, hangUp, 'no_join');
}

function browserLeg(c: CallState, status: CallLegStatus, dialId: number, via: 'status' | 'action', now: number, fx: Fx): CallState {
  if (TAKE_OVER_PHASES.includes(c.phase)) return takeOverLeg(c, status, dialId, via, now, fx);
  // The end of a take-over's Dial that is already over, arriving late: the
  // call is listening again, so its reply only waits (never a hang-up).
  if (via === 'action' && c.takeOverDials.includes(dialId) && (c.phase === 'menu' || c.phase === 'hold')) {
    fx.push({ kind: 'waitAgain', callId: c.callId });
    return c;
  }
  if (c.phase !== 'ringing' || dialId !== c.dialId || !c.noticeDone) return c;
  switch (status) {
    case 'ringing': {
      if (c.joinDeadlineMs !== null) return c;
      // The window opens now, and the page counts down on the same clock (Costco call 4f9931c).
      const opened = emit(c, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS }, now, fx);
      return { ...opened, joinDeadlineMs: now + JOIN_WINDOW_MS };
    }
    case 'in-progress': {
      // Stop listening before the user's audio is bridged (Req 8.8).
      const next = stopListening(c, fx);
      const joined = emit(next, { type: 'user_joined' }, now, fx);
      log(fx, 'info', 'user joined', { callId: c.callId });
      return { ...joined, phase: 'joined', joinedAtMs: now, joinDeadlineMs: null, queued: [] };
    }
    case 'completed':
    case 'busy':
    case 'failed':
    case 'no-answer':
    case 'canceled':
      return missed(c, now, fx);
  }
}

// ---- Take over and hand back (1 Dec 2026) --------------------------------
//
// Before a person answers, the user may put themselves on the line. The
// Listen_Stream and STT stop first, so nothing they say is transcribed, and
// the engine presses no more keys and asks no model. Their leg is rung the
// way a join is (the browser, or their verified phone), with no Notice, since
// no person is on the line yet, and no Join_Window. Their own key presses go
// straight down the line and are never seen here. Handing back drops their leg; once its
// Dial is over the call listens again, and a person who answers later gets
// the whole hand-over: the Notice, the ring, the Join_Window, the apology.

const TAKE_OVER_PHASES: readonly CallState['phase'][] = ['taking_over', 'taken_over', 'handing_back'];

function takeOver(ctx: EngineContext, c: CallState, now: number, fx: Fx): CallState {
  if ((c.phase !== 'menu' && c.phase !== 'hold') || c.answeredAtMs === null || c.takeOvers >= TAKE_OVER_LIMIT) return c;
  const quiet = stopListening(c, fx);
  let next: CallState = {
    ...quiet,
    ask: null,
    queued: [],
    confirming: null,
    pendingPersonText: null,
    segmentStarts: [],
    heard: '',
    heardPieces: [],
    heardStartMs: null,
    pendingAction: null,
    takeOvers: c.takeOvers + 1,
    resumePhase: c.phase,
  };
  const [c1, dialId] = nextId(next);
  const target = joinTarget(ctx, c1, dialId);
  if (target.kind === 'dial_phone') fx.push({ kind: 'dialPhone', callId: c.callId, to: target.to, dialId });
  else fx.push({ kind: 'dialBrowser', callId: c.callId, identity: target.identity, dialId });
  log(fx, 'info', 'user taking over', { callId: c.callId, by: target.kind === 'dial_phone' ? 'phone' : 'browser' });
  next = { ...c1, phase: 'taking_over', dialId, joinDeadlineMs: null };
  return next;
}

function handBack(c: CallState, fx: Fx): CallState {
  if ((c.phase !== 'taking_over' && c.phase !== 'taken_over') || c.dialId === null) return c;
  fx.push({ kind: 'dropUserLeg', callId: c.callId, dialId: c.dialId });
  log(fx, 'info', 'user handing back', { callId: c.callId });
  return { ...c, phase: 'handing_back' };
}

const FINAL_LEG: ReadonlySet<CallLegStatus> = new Set(['completed', 'busy', 'failed', 'no-answer', 'canceled']);

function takeOverLeg(c: CallState, status: CallLegStatus, dialId: number, via: 'status' | 'action', now: number, fx: Fx): CallState {
  if (dialId !== c.dialId) return c;
  // Only the Dial's end decides: its action is the one report the call's next TwiML answers.
  const over = FINAL_LEG.has(status) && via === 'action';
  switch (c.phase) {
    case 'taking_over':
      if (status === 'in-progress') {
        // The user's leg answered; the stream stopped at the tap, before it rang.
        const joined = emit(c, { type: 'user_took_over' }, now, fx);
        log(fx, 'info', 'user took over', { callId: c.callId });
        return { ...joined, phase: 'taken_over', onLine: true, tookOverAtMs: c.tookOverAtMs ?? now };
      }
      return over ? listenAgain(c, now, fx) : c;
    case 'taken_over':
      // The user left the line without handing it back: the call ends with them.
      return over ? endCall(c, 'ended', now, fx, false, 'user_left') : c;
    case 'handing_back':
      return over ? listenAgain(c, now, fx) : c;
    default:
      return c;
  }
}

// The call listens again: from the hold once the user has been on the line,
// else from where it was when they asked to take over.
function listenAgain(c: CallState, now: number, fx: Fx): CallState {
  const phase = c.onLine ? 'hold' : (c.resumePhase ?? 'hold');
  fx.push({ kind: 'listenAgain', callId: c.callId });
  log(fx, 'info', 'listening again', { callId: c.callId, phase });
  let next: CallState = {
    ...c,
    phase,
    listening: true,
    streamLive: false,
    segmenter: CLOSED,
    dialId: null,
    joinDeadlineMs: null,
    noticeClipId: null,
    noticeDone: false,
    machineAsked: false,
    confirming: null,
    confirmationsUsed: 0,
    pendingPersonText: null,
    queued: [],
    segmentStarts: [],
    takeOverDials: c.dialId === null ? c.takeOverDials : [...c.takeOverDials, c.dialId],
    onLine: false,
    resumePhase: null,
    // On Hold waits again: the Hold_Cap counts from the hand-back.
    holdStartedAtMs: c.onLine ? now : c.holdStartedAtMs,
  };
  next = emit(next, { type: 'handed_back' }, now, fx);
  if (phase === 'hold' && next.holdOpenAtMs === null) next = emit(next, { type: 'on_hold' }, now, fx);
  return next;
}

// ---- Listen in (task 16) --------------------------------------------------

// From dialling until the user joins: the hand-over stops the Listen_Stream,
// and with it the audio. When nobody joins, it runs through the Apology.
const LISTEN_IN_PHASES: readonly CallState['phase'][] = ['planning', 'dialling', 'menu', 'hold', 'notice', 'ringing', 'apologising'];

// The page hears what the Listen_Stream carries, while the stream runs. Its
// audio goes only to the Anonymous_Id that started the call.
function listenAudio(c: CallState, ulaw: string, speakers: Speakers | undefined, fx: Fx): CallState {
  if (!c.listenIn || !c.streamLive || !LISTEN_IN_PHASES.includes(c.phase)) return c;
  fx.push({ kind: 'listenAudio', callId: c.callId, anonId: c.anonId, ulaw, ...(speakers === undefined ? {} : { speakers }) });
  return c;
}

// ---- Frames and Segments -------------------------------------------------

function frame(c: CallState, ulaw: string, silent: boolean, now: number, fx: Fx): CallState {
  // No Frame reaches STT before the answer, after an Objection or after the join (Req 8.3, 8.8).
  if (!c.listening || !['menu', 'hold', 'notice', 'ringing'].includes(c.phase)) return c;
  const step = stepSegment(c.segmenter, { ulaw, silent });
  let next: CallState = { ...c, segmenter: step.segmenter, lastSoundMs: silent ? c.lastSoundMs : now };
  for (const chunk of step.send) fx.push({ kind: 'sttSend', callId: c.callId, ulaw: chunk });
  next = { ...next, usage: { ...next.usage, sttFrames: next.usage.sttFrames + step.send.length } };
  if (step.started) {
    const startedAt = now - (step.send.length - 1) * 20;
    const serial = next.segmentSerial + 1;
    next = { ...next, segmentSerial: serial, segmentStarts: [...next.segmentStarts, { atMs: startedAt, serial }] };
    const confirming = next.confirming;
    if (confirming?.by === 'question') next = confirmByClip({ ...next, confirming: null }, confirming.confidence, now, fx);
    else if (confirming?.by === 'clip_heard') next = personFound(next, confirming.confidence, now, fx);
  }
  if (step.ended) {
    fx.push({ kind: 'sttCommit', callId: c.callId });
    // The line went quiet a Segment_Gap ago, or is still talking at the Max_Segment_Length.
    const endMs = next.segmenter.open || !silent ? now : now - SEGMENT_GAP_MS;
    const open = next.segmentStarts.at(-1);
    if (open !== undefined && open.endMs === undefined) next = { ...next, segmentStarts: [...next.segmentStarts.slice(0, -1), { ...open, endMs }] };
  }
  return next;
}

// One committed Segment's text, in whatever phase the call is in.
function segmentText(c: CallState, raw: string, confidence: number, now: number, fx: Fx): CallState {
  const [first, ...rest] = c.segmentStarts;
  const heardAtMs = first?.atMs ?? now;
  const serial = first?.serial ?? c.segmentSerial;
  let next: CallState = { ...c, segmentStarts: rest, ...(hasWords(spoken(raw)) ? { lastWordsMs: now } : {}) };
  // Sound tags alone ("[music]") need no model on hold. Before the hold they
  // may be the queue's music, so the menu step hears them as they are.
  const text = next.phase === 'menu' && !hasWords(spoken(raw)) && /\[[^\]]+\]/.test(raw) ? raw.trim() : spoken(raw);
  if (text === '' || (!hasWords(text) && next.phase !== 'menu') || !next.listening) return next;
  const form = normalForm(text);
  const seenBefore = next.segmentsHeard.includes(form);
  next = { ...next, segmentsHeard: [...next.segmentsHeard, form].slice(-50) };
  const queued: QueuedText = { text, confidence: clamp01(confidence), heardAtMs, endedAtMs: first?.endMs ?? now, serial, seenBefore };
  if (next.ask !== null || next.confirming !== null) return { ...next, queued: [...next.queued, queued] };
  return handleText(next, queued, now, fx);
}

// What a Segment says about the line itself (WestJet call 6d800d55).
function markLine(c: CallState, text: string): CallState {
  const botLine = c.botLine || BOT_SELF.test(text);
  const transferHeard = c.transferHeard || TRANSFER.test(text);
  return botLine === c.botLine && transferHeard === c.transferHeard ? c : { ...c, botLine, transferHeard };
}

function isBotLine(c: CallState): boolean {
  return c.botLine || inVoiceAssistant(c) || c.agent.mode !== 'off';
}

// A person can only be someone who picked up after the line passed the call
// on, or who introduces themselves by name, never a voice assistant's own
// question ("Are you satisfied with the information I provided?").
function personAllowed(c: CallState, text: string): boolean {
  if (!isBotLine(c) || c.transferHeard) return true;
  return HUMAN_INTRO.test(text) && !BOT_SELF.test(text);
}

function handleText(c0: CallState, q: QueuedText, now: number, fx: Fx): CallState {
  const c = markLine(c0, q.text);
  switch (c.phase) {
    case 'menu': {
      const heardLine = line(c, 'menu', q.text, now, fx);
      if (spokenOver(c, q.heardAtMs)) {
        log(fx, 'info', 'heard while On Hold was answering; not answered again', { callId: c.callId });
        return heardLine;
      }
      const s = c.speaking;
      if (s?.stage === 'waiting') {
        // The line moved on before the answer was played: drop it, and ask
        // again with everything heard since the last Action.
        log(fx, 'info', 'spoken answer dropped: the line said more first', { callId: c.callId });
        const restored: CallState = {
          ...heardLine,
          speaking: null,
          pendingAction: null,
          heard: s.heard,
          heardPieces: s.pieces,
          heardConfidence: s.heardConfidence,
          heardStartMs: s.heardStartMs,
        };
        return menuSegment(restored, q.text, q.confidence, q.heardAtMs, q.endedAtMs ?? now, q.serial, now, fx);
      }
      return menuSegment(heardLine, q.text, q.confidence, q.heardAtMs, q.endedAtMs ?? now, q.serial, now, fx);
    }
    case 'hold':
      return holdSegment(c, q.text, q.confidence, normalForm(q.text), q.seenBefore, q.serial, now, fx);
    case 'notice':
    case 'ringing':
      return handoverSegment(c, q.text, now, fx);
    default:
      return c;
  }
}

// Segments heard while an ask was out, one at a time.
function drain(c: CallState, now: number, fx: Fx): CallState {
  let next = c;
  while (next.ask === null && next.confirming === null && next.queued.length > 0 && next.phase !== 'ended') {
    const [first, ...rest] = next.queued;
    if (first === undefined) break;
    next = handleText({ ...next, queued: rest }, first, now, fx);
  }
  return next;
}

// ---- model answers -------------------------------------------------------

function addUsage(c: CallState, usage: ModelUsage | null): CallState {
  if (usage === null) return c;
  const u = c.usage;
  const n = (x: number): number => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
  return {
    ...c,
    usage:
      usage.model === 'fast'
        ? { ...u, fastIn: u.fastIn + n(usage.inputTokens), fastOut: u.fastOut + n(usage.outputTokens) }
        : { ...u, planningIn: u.planningIn + n(usage.inputTokens), planningOut: u.planningOut + n(usage.outputTokens) },
  };
}

function modelAnswer(
  ctx: EngineContext,
  calls: Record<string, CallState>,
  c: CallState,
  answer: ModelAnswer | null,
  now: number,
  fx: Fx,
): CallState | null {
  const pending = c.ask;
  if (pending === null) return c;
  const valid = answer !== null && answer.purpose === pending.purpose ? answer : null;
  switch (pending.purpose) {
    case 'goal':
      return c.phase === 'planning' ? dial(ctx, c, valid?.purpose === 'goal' ? cleanGoal(valid.goalLabel) : null, now, fx) : { ...c, ask: null };
    case 'menu':
      return c.phase === 'menu' ? menuAnswer(c, valid?.purpose === 'menu' ? valid : null, now, fx) : { ...c, ask: null };
    case 'hold':
      return c.phase === 'hold' ? holdAnswer(c, valid?.purpose === 'hold' ? valid : null, now, fx) : { ...c, ask: null };
    case 'handover':
      return c.phase === 'notice' || c.phase === 'ringing'
        ? handoverAnswer(ctx, c, valid?.purpose === 'handover' ? valid : null, now, fx)
        : { ...c, ask: null };
    case 'summary':
      finish(calls, c, valid?.purpose === 'summary' ? valid.text : null, now, fx);
      return null;
    case 'label':
      // Labels never travel through the engine's one ask (see labelStep).
      return { ...c, ask: null };
  }
}

// ---- deadlines -----------------------------------------------------------

function expire(ctx: EngineContext, calls: Record<string, CallState>, c: CallState, now: number, fx: Fx): CallState | null {
  let next = c;
  if (next.ask !== null && now >= next.ask.deadlineMs) {
    log(fx, 'info', 'model timed out', { callId: c.callId, purpose: next.ask.purpose });
    const after = modelAnswer(ctx, calls, next, null, now, fx);
    if (after === null) return null;
    next = drain(after, now, fx);
  }
  if (next.phase === 'ended') return next;
  // The Call_Length_Cap, counted from the create-call request (Req 5.6, 11.5).
  if (next.createdAtMs !== null && now >= next.createdAtMs + callLengthCapMs(next.companyId)) {
    log(fx, 'info', 'call length cap reached', { callId: c.callId });
    return endCall(next, 'ended', now, fx, true, 'length_cap');
  }
  // The Hold_Cap, for every company but the demo helpline (Req 10.7). The
  // hold runs from the first on hold Call_Event, through any menu heard on
  // the way, until a person answers or the user takes the line (a take-over
  // still ringing them, or being handed back, is still On Hold's wait).
  const waiting = next.phase === 'hold' || next.phase === 'menu' || next.phase === 'taking_over' || next.phase === 'handing_back';
  if (next.companyId !== DEMO_COMPANY && next.holdStartedAtMs !== null && waiting) {
    if (now >= next.holdStartedAtMs + HOLD_CAP_MS) {
      log(fx, 'info', 'hold cap reached', { callId: c.callId });
      return endCall(next, 'ended', now, fx, true, 'hold_cap');
    }
  }
  if (next.phase === 'apologising' && next.apologyCapMs !== null && now >= next.apologyCapMs) {
    log(fx, 'info', 'apology cap reached', { callId: c.callId });
    return apologyOver(next, now, fx, true);
  }
  if (next.phase === 'ringing' && next.joinDeadlineMs !== null && now >= next.joinDeadlineMs) {
    log(fx, 'info', 'join window passed', { callId: c.callId });
    return missed(next, now, fx);
  }
  if (next.phase === 'menu' && next.menuQuiet === 'listened' && next.ask === null && next.queued.length === 0 && menuWaiting(next, now)) {
    next = menuQuietAsk(next, now, fx);
  }
  if (wordlessHold(next, now)) {
    // Hold music with no words never makes a Segment with words, so no ask ever says "queue" (Air India, 2 Dec 2026).
    log(fx, 'info', 'sound and no words since the last action: on hold', { callId: c.callId });
    next = emit({ ...next, transferHeard: true }, { type: 'on_hold' }, now, fx);
    next = setOutcome(next, 'queue', 0.8, now);
    next = { ...next, phase: 'hold', holdStartedAtMs: next.holdStartedAtMs ?? now };
  }
  if (next.agent.mode === 'connecting' && next.agent.pendingTwiml !== null) next = tryAgent(next, now, fx);
  if (next.speaking?.stage === 'waiting') next = trySpeak(next, now, fx);
  else if (next.speaking?.stage === 'playing' && now >= next.speaking.capMs) next = { ...next, speaking: null, spokeUntilMs: now };
  const confirming = next.confirming;
  if (confirming?.by === 'question' && now >= confirming.deadlineMs) next = personFound(next, confirming.confidence, now, fx);
  else if (confirming?.by === 'clip_heard' && now >= confirming.deadlineMs) next = drain(unsure(next, now, fx), now, fx);
  return next;
}

// ---- the voice-assistant agent (1 Dec 2026) ------------------------------
//
// A talking voice assistant on a real company's line is handed to an
// ElevenLabs agent (calls/voice-agent.ts) that talks with it, in the
// assistant's voice, until a person answers. The engine stays in charge: it
// keeps listening, and any call update it makes (a key, a clip, the Notice,
// a ring, the wait, the hang-up) replaces the agent's TwiML and so ends it.
// If ElevenLabs can't take the line, the engine says the answer itself.

const AGENT_MAX_CONNECTS = 3;
// The line goes to the agent the moment ElevenLabs is ready, and the agent
// opens with nothing: it listens, and its own turn detection replies about a
// second after the bot's turn ends (or after a short silence if the bot has
// already asked and is waiting). The engine no longer waits for quiet first:
// on Apple's line it never heard quiet, ran to its 6 s cap and handed over
// just as the bot re-prompted (call eee1b729, 1 Dec 2026), and on Costco's a
// quiet gap still let the agent open into the bot's next sentence (4f9931c).

// Every Effect that replaces the call's TwiML, and so takes the line back.
const TAKES_THE_LINE: readonly Effect['kind'][] = ['keyUpdate', 'accountKeys', 'clipUpdate', 'dialBrowser', 'dialPhone', 'listenAgain', 'waitAgain', 'hangUp'];

// Never after the call has reached the queue: an assistant that speaks again
// from the queue gets the engine's own answer, so the agent is never left
// connected through the hold (Delta, 4 Dec 2026).
function agentCanTake(c: CallState): boolean {
  return c.agent.allowed && c.agent.mode === 'off' && c.agent.connects < AGENT_MAX_CONNECTS && c.phase === 'menu' && c.listening && c.holdStartedAtMs === null;
}

function handToAgent(c: CallState, phrase: string, botSaid: string, now: number, fx: Fx): CallState {
  const connectId = c.nextId;
  fx.push({ kind: 'connectAgent', callId: c.callId, connectId, companyId: c.companyId, reason: c.reason, botSaid: mask(botSaid), firstReply: phrase });
  log(fx, 'info', 'voice agent asked to take the line', { callId: c.callId, connect: c.agent.connects + 1 });
  const said = phrase === '' ? {} : { spokenAnswers: c.spokenAnswers + 1, saidPhrases: [...c.saidPhrases, normalForm(phrase)].slice(-10), saidTexts: [...c.saidTexts, mask(phrase)].slice(-10) };
  return {
    ...c,
    nextId: c.nextId + 1,
    // Only one On Hold voice: nothing of the engine's own waits to be played after the agent.
    speaking: null,
    agent: { ...c.agent, mode: 'connecting', connects: c.agent.connects + 1, connectId, firstReply: phrase, pendingTwiml: null, readySinceMs: null },
    ...said,
    // As a spoken answer: the voice assistant is one step on the map, and what follows hangs off it by a wait.
    pendingAction: { action: { kind: 'wait' }, at: now },
  };
}

function agentReady(c: CallState, connectId: number, twiml: string, now: number, fx: Fx): CallState {
  if (c.agent.mode !== 'connecting' || connectId !== c.agent.connectId) return c; // taken back already
  return tryAgent({ ...c, agent: { ...c.agent, pendingTwiml: twiml, readySinceMs: now } }, now, fx);
}

// Hands the line over as soon as ElevenLabs is ready: the agent, which opens
// silent and takes its turn when the bot's turn ends, does the waiting.
function tryAgent(c: CallState, now: number, fx: Fx): CallState {
  const a = c.agent;
  if (a.mode !== 'connecting' || a.pendingTwiml === null) return c;
  if (c.phase !== 'menu' || !c.listening) return { ...c, agent: { ...a, mode: 'off', pendingTwiml: null, readySinceMs: null, firstReply: null } };
  fx.push({ kind: 'agentTwiml', callId: c.callId, twiml: a.pendingTwiml });
  log(fx, 'info', 'voice agent has the line', { callId: c.callId });
  // What the agent says reaches the page through the bridge (agentSaid), in its own words, when it says it.
  return { ...c, agent: { ...a, mode: 'on', pendingTwiml: null, readySinceMs: null, firstReply: null } };
}

// The agent said something on the line (relayed by the agent bridge): On
// Hold's line on the page, in Listen in's transcript and in the summary.
function agentSaid(c: CallState, text: string, now: number, fx: Fx): CallState {
  if (c.agent.mode !== 'on' || c.phase !== 'menu' || text.trim() === '') return c;
  // What the agent says counts as said on this call, like the engine's own
  // phrases, so the engine's fallback never says it again (Marriott call f4c75157).
  const said = text.trim();
  const next: CallState = {
    ...c,
    saidPhrases: [...c.saidPhrases, normalForm(said)].slice(-10),
    saidTexts: [...c.saidTexts, mask(said)].slice(-10),
  };
  return emit(next, { type: 'speech_said', text: said }, now, fx);
}

// The Planning_Model's name for a map step (owner, 1 Dec 2026: "the boxes drawn
// on the map must be perfect and accurate"). Drawing only: the step's identity
// stays its menu_heard text. A name that isn't one short line is dropped.
function stepLabelled(c: CallState, text: string, label: string, usage: ModelUsage | null, now: number, fx: Fx): CallState {
  const next = addUsage(c, usage);
  const name = mask(label.replace(/\s+/g, ' ').trim());
  if (name === '' || name.length > STEP_LABEL_MAX_CHARS || !hasWords(name)) return next;
  return emit(next, { type: 'step_labelled', text, label: name }, now, fx);
}

// The bridge couldn't start the agent's conversation after the line was
// handed over: no more hand-offs on this call, and the engine says the reply
// itself (its clip replaces the <Connect>).
function agentBridgeFailed(c: CallState, phrase: string, now: number, fx: Fx): CallState {
  if (c.agent.mode !== 'on') return c;
  log(fx, 'warn', 'voice agent bridge failed; On Hold answers itself', { callId: c.callId });
  const next: CallState = { ...c, agent: { ...c.agent, allowed: false, mode: 'off', pendingTwiml: null, readySinceMs: null, firstReply: null } };
  if (phrase.trim() === '' || next.phase !== 'menu' || !next.listening || next.speaking !== null) {
    if (next.phase === 'menu' && next.listening) fx.push({ kind: 'waitAgain', callId: c.callId });
    return next;
  }
  const speaking = { stage: 'waiting' as const, phrase, sinceMs: now, capMs: now + SPEAK_WAIT_CAP_MS, heard: '', pieces: [], heardConfidence: 1, heardStartMs: null };
  return trySpeak({ ...next, speaking }, now, fx);
}

function agentFailed(c: CallState, connectId: number, now: number, fx: Fx): CallState {
  if (c.agent.mode !== 'connecting' || connectId !== c.agent.connectId) return c;
  log(fx, 'warn', 'voice agent could not take the line; On Hold answers itself', { callId: c.callId });
  const phrase = c.agent.firstReply;
  // No second try on this call: each would cost the line another wait.
  const next: CallState = {
    ...c,
    agent: { ...c.agent, allowed: false, mode: 'off', pendingTwiml: null, readySinceMs: null, firstReply: null },
    spokenAnswers: Math.max(0, c.spokenAnswers - 1),
  };
  if (phrase === null || next.phase !== 'menu' || !next.listening || next.speaking !== null) return next;
  const speaking = { stage: 'waiting' as const, phrase, sinceMs: now, capMs: now + SPEAK_WAIT_CAP_MS, heard: '', pieces: [], heardConfidence: 1, heardStartMs: null };
  return trySpeak({ ...next, speaking }, now, fx);
}

// The agent's stream ended on its own (its time limit, or ElevenLabs closed
// it): the call came back by the <Redirect> after it, and waits again.
function agentEnded(c: CallState, fx: Fx): CallState {
  if (c.agent.mode !== 'on') return c;
  log(fx, 'info', 'voice agent let the line go', { callId: c.callId });
  if (c.phase === 'menu' && c.listening) fx.push({ kind: 'waitAgain', callId: c.callId });
  return { ...c, agent: { ...c.agent, mode: 'off' } };
}

// After every input: the engine took the line back (a call update), or the
// call moved on from the voice assistant (the queue, a person, the end).
function agentAfterStep(c: CallState, fx: Fx): CallState {
  const took = fx.some((e) => 'callId' in e && e.callId === c.callId && TAKES_THE_LINE.includes(e.kind));
  const movedOn = c.phase !== 'menu' || !c.listening;
  if (!took && !movedOn) return c;
  if (c.agent.mode === 'on') {
    if (!took) fx.push({ kind: 'waitAgain', callId: c.callId });
    log(fx, 'info', 'voice agent taken off the line', { callId: c.callId });
  }
  return { ...c, agent: { ...c.agent, mode: 'off', pendingTwiml: null, readySinceMs: null, firstReply: null } };
}

// ---- the reducer ---------------------------------------------------------

function onCall(
  ctx: EngineContext,
  calls: Record<string, CallState>,
  c: CallState,
  input: Exclude<EngineInput, { kind: 'start' } | { kind: 'tick' }>,
  now: number,
  fx: Fx,
): CallState | null {
  switch (input.kind) {
    case 'created':
      return c;
    case 'createFailed':
      if (c.phase !== 'dialling') return c;
      log(fx, 'warn', 'Twilio refused the call', { callId: c.callId, code: input.code });
      return endCall(c, 'cut_off', now, fx, false, 'no_answer');
    case 'callStatus':
      return callStatus(c, input.status, now, fx);
    case 'streamStart':
      return c.phase === 'ended' || !c.listening ? c : { ...c, streamLive: true };
    case 'streamStop':
      return { ...c, streamLive: false };
    case 'frame':
      return frame(listenAudio(c, input.listenUlaw ?? input.ulaw, input.speakers, fx), input.ulaw, input.silent, now, fx);
    case 'sttCommitted':
      return drain(segmentText(c, input.text, input.confidence, now, fx), now, fx);
    case 'modelAnswer': {
      if (c.ask === null || input.askId !== c.ask.askId) return c;
      const withUsage = addUsage(c, input.usage);
      const after = modelAnswer(ctx, calls, withUsage, input.answer, now, fx);
      return after === null ? null : drain(after, now, fx);
    }
    case 'clipFinished':
      return clipFinished(ctx, c, input.clipId, now, fx);
    case 'agentReady':
      return agentReady(c, input.connectId, input.twiml, now, fx);
    case 'agentFailed':
      return agentFailed(c, input.connectId, now, fx);
    case 'agentEnded':
      return agentEnded(c, fx);
    case 'agentSaid':
      return agentSaid(c, input.text, now, fx);
    case 'stepLabelled':
      return stepLabelled(c, input.text, input.label, input.usage, now, fx);
    case 'agentBridgeFailed':
      return agentBridgeFailed(c, input.phrase, now, fx);
    case 'browserLeg':
      return browserLeg(c, input.status, input.dialId, input.via ?? 'status', now, fx);
    case 'appMessage':
      if (input.anonId !== c.anonId || c.phase === 'ended') return c;
      if (input.message === 'take_over') return takeOver(ctx, c, now, fx);
      if (input.message === 'hand_back') return handBack(c, fx);
      if (input.message === 'listen' || input.message === 'unlisten') {
        const on = input.message === 'listen' && LISTEN_IN_PHASES.includes(c.phase);
        if (on !== c.listenIn) log(fx, 'info', on ? 'listen in on' : 'listen in off', { callId: c.callId });
        return { ...c, listenIn: on };
      }
      log(fx, 'info', 'ended by the user', { callId: c.callId });
      return endCall(c, 'ended', now, fx, true, 'user');
  }
}

function callStatus(c: CallState, status: CallLegStatus, now: number, fx: Fx): CallState {
  if (c.phase === 'ended' || c.phase === 'planning') return c;
  switch (status) {
    case 'ringing':
      return c;
    case 'in-progress':
      return c.phase === 'dialling' ? answered(c, now, fx) : c;
    case 'completed':
      if (c.phase === 'apologising') return apologyOver(c, now, fx, false);
      return endCall(c, c.phase === 'joined' || c.phase === 'taken_over' ? 'ended' : 'cut_off', now, fx, false, 'company');
    case 'busy':
    case 'failed':
    case 'no-answer':
    case 'canceled':
      return endCall(c, 'cut_off', now, fx, false, 'no_answer');
  }
}

function clipFinished(ctx: EngineContext, c: CallState, clipId: number, now: number, fx: Fx): CallState {
  // The Apology has been said; its TwiML hangs up the line.
  if (c.phase === 'apologising' && clipId === c.apologyClipId) return apologyOver(c, now, fx, false);
  if (c.speaking?.stage === 'playing' && c.speaking.clipId === clipId) return { ...c, speaking: null, spokeUntilMs: now };
  if (c.phase === 'notice' && clipId === c.noticeClipId && !c.noticeDone) {
    // Only now may the user be rung, in the browser or on their phone (Req 8.2).
    const done: CallState = { ...c, noticeDone: true };
    return c.machineAsked ? answerMachineQuestion(ctx, done, now, fx) : ringUser(ctx, done, fx);
  }
  if (c.confirming?.by === 'clip' && c.confirming.clipId === clipId) {
    return { ...c, confirming: { by: 'clip_heard', deadlineMs: now + CONFIRMATION_WAIT_MS, confidence: c.confirming.confidence } };
  }
  return c;
}

export function reduce(ctx: EngineContext, state: EngineState, input: EngineInput): Step {
  const now = Math.max(state.nowMs, input.nowMs);
  const fx: Fx = [];
  const calls: Record<string, CallState> = { ...state.calls };
  for (const c of Object.values(state.calls)) {
    const after = expire(ctx, calls, c, now, fx);
    if (after !== null && calls[c.callId] !== undefined) calls[c.callId] = after;
  }
  if (input.kind === 'start') start(ctx, calls, input, fx);
  else if (input.kind !== 'tick') {
    const c = calls[input.callId];
    if (c !== undefined) {
      const after = onCall(ctx, calls, c, input, now, fx);
      if (after !== null && calls[c.callId] !== undefined) calls[c.callId] = after;
    }
  }
  for (const c of Object.values(calls)) {
    if (c.agent.mode !== 'off') calls[c.callId] = agentAfterStep(c, fx);
  }
  return { state: { calls, nowMs: now }, effects: fx };
}
