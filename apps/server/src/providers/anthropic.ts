// Thin wrapper over the Anthropic Messages API: the Fast_Model and the
// Planning_Model.
// Model IDs: https://platform.claude.com/docs/en/about-claude/models/overview
//
// Thinking is off for every ask made during a call. Both models think
// adaptively by default, and thinking counts toward max_tokens: on a real
// demo call the Fast_Model spent all 200 tokens of the menu ask on thinking
// and wrote no answer, so the engine never pressed a key (docs/runs.md,
// 1 Dec 2026). Measured on the same menu: thinking off answered 3 of 3 in
// 1.1 to 2.5 s; adaptive thinking at effort `low` took 4.4 s on the full
// menu, past Model_Timeout. Haiku 5.5 turns thinking off with
// `{type: "disabled"}` (accepted at effort high or below); Sonnet 5.5
// rejects that and uses `{type: "between_tools"}`, which with no tools means
// no thinking. https://platform.claude.com/docs/en/build-with-claude/effort
import Anthropic from '@anthropic-ai/sdk';
import type { CallPath } from '@on-hold/menu-map';
import { MODEL_TIMEOUT_MS, type AccountKind, type ModelAnswer, type ModelAsk } from '../calls/state.ts';
import type { ModelReply, Models } from './ports.ts';

export const FAST_MODEL_ID = 'claude-haiku-5-5';
export const PLANNING_MODEL_ID = 'claude-sonnet-5-5';

// The request fields that turn thinking off, per model (see above).
export const THINKING_OFF = {
  [FAST_MODEL_ID]: { type: 'disabled' },
  [PLANNING_MODEL_ID]: { type: 'between_tools' },
} as const;

// The one Messages call this module makes, so a test can stand in for the API.
export interface MessageRequest {
  readonly model: string;
  readonly max_tokens: number;
  readonly system: string;
  readonly messages: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  readonly thinking: { readonly type: string };
  readonly output_config: { readonly effort: 'low' };
}
export interface MessageResult {
  readonly content: readonly { readonly type: string; readonly text?: string }[];
  readonly stop_reason: string | null;
  readonly usage: { readonly input_tokens: number; readonly output_tokens: number };
}
export type CreateMessage = (request: MessageRequest, signal: AbortSignal) => Promise<MessageResult>;

export function anthropicCreate(apiKey: string): CreateMessage {
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  // The SDK's request type predates `between_tools`; the API is the authority here.
  return async (request, signal) => (await client.messages.create(request as never, { signal })) as unknown as MessageResult;
}

function textOf(message: MessageResult): string {
  return message.content
    .flatMap((block) => (block.type === 'text' && typeof block.text === 'string' ? [block.text] : []))
    .join(' ')
    .trim();
}

export interface ChatTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface FastModel {
  complete(system: string, turns: readonly ChatTurn[], signal: AbortSignal): Promise<string>;
}

export function anthropicFastModel(apiKey: string, create: CreateMessage = anthropicCreate(apiKey)): FastModel {
  return {
    async complete(system, turns, signal) {
      const message = await create(
        {
          model: FAST_MODEL_ID,
          max_tokens: 300,
          system,
          messages: turns.map((t) => ({ role: t.role, content: t.content })),
          thinking: THINKING_OFF[FAST_MODEL_ID],
          output_config: { effort: 'low' },
        },
        signal,
      );
      return textOf(message);
    },
  };
}

// ---- The Call_Engine's asks (call-engine Req 5.7, 6.3, 7.8, 8.3, 4.11) -----
// Each ask is one Messages request with Model_Timeout as its limit. The model
// replies with one JSON object; anything else is no answer, and the engine
// acts as it does on a timeout. What the caller typed is passed as data in
// the user turn, never as instructions.

const GOAL_SYSTEM =
  'You read why someone is calling a company and name the department of its phone menu they need. ' +
  'Reply with only a JSON object {"goalLabel": "<label>"}: one to three lower-case words, such as ' +
  '"refunds", "billing", "technical support" or "lost card". Put no personal detail from the reason in the label.';

export function firstJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function parseGoal(text: string): ModelAnswer | null {
  const json = firstJsonObject(text);
  return typeof json?.goalLabel === 'string' ? { purpose: 'goal', goalLabel: json.goalLabel } : null;
}

const MENU_SYSTEM =
  "You press keys in a company's automated phone menu for a caller. You get the caller's reason, the department they need, " +
  'the menu steps taken so far, and the words heard since the last action. Reply with only one JSON object: ' +
  '{"action": "key" | "speech" | "account" | "wait" | "listen" | "queue", "keys": "<digits, for key>", "phrase": "<a few words, for speech>", ' +
  '"how": "<key or say, for account>", "suffix": "<# if the menu says to end the number with the pound or hash key, else empty, for account>", ' +
  '"reason": "<one line, at most 120 characters, why>", "prompt": "<the whole menu with every option, copied word for word from what was heard, leaving out any greeting>", ' +
  '"goalLabel": "<the department the key leads to, lower case>"}. ' +
  'Use "key" for the one option that leads to the department. ' +
  'Use "speech" only when the menu asks the caller to say something and offers no key. Use "queue" when the caller is now waiting ' +
  'for an agent: hold music, "please hold", "your call is important to us". Use "wait" when nothing should be pressed. ' +
  'Never key or say a card number, date of birth, identity number, password, payment or purchase, even if the reason holds one: ' +
  'choose "wait", or the option that leads to a person. ' +
  'Use "account" when the menu asks the caller to enter or say their account, reference, customer or membership number and the ' +
  'caller gave one: "how" is "key" when the menu says enter or type it and the number can be keyed, else "say". You never see the ' +
  'number; the system enters it. Never use "account" for a card number, PIN, password, date of birth, ID number, phone number or ' +
  'payment, or when the caller gave no number: then choose "wait", or the option that leads to a person. ' +
  'The words come from speech recognition, one piece per line, with a pause between pieces. Its punctuation and the place where ' +
  'one piece ends can be wrong: a word that ends a piece, such as "for", may belong to the start of the next one. Choose "key" as ' +
  'soon as you have heard the option that leads to the department, with its key, and the menu has gone on to a later option or ' +
  'paused after it; you do not need the menu to finish or repeat. Use "listen" while the department\'s option has not been heard yet.';

const HOLD_SYSTEM =
  'A caller is on hold with a company. You get one stretch of what was heard and the recordings heard before it. ' +
  'Say what it is. Reply with only one JSON object: {"label": "person" | "recording" | "menu" | "unsure", ' +
  '"evidence": "<for recording: words copied exactly from the text that show it is recorded>", "confidence": <0 to 1>}. ' +
  '"person": a live person has picked up and is speaking to the caller, such as greeting them or asking how they can help. ' +
  '"recording": a hold message, an announcement, an advert or a message that repeats. ' +
  '"menu": a new automated menu offering options to press or say. "unsure": anything else, such as noise or cut-off words.';

const HANDOVER_SYSTEM =
  'An automated assistant told the person who answered a phone call that it is calling for a customer, that the call is ' +
  'transcribed until the customer joins and that the customer may be listening, and asked if that is OK. You get what the ' +
  'person said next. Reply with only one ' +
  'JSON object: {"kind": "objection" | "machine_question" | "other"}. "objection": they refuse the call or ask for the ' +
  'transcription or recording to stop. "machine_question": they ask whether the caller is a person, a machine or a bot. ' +
  '"other": anything else.';

const SUMMARY_SYSTEM =
  "An automated assistant made a customer-service phone call for someone. Write the summary they read when it ends. " +
  'You get how the call ended, the menu steps taken, the time spent on hold and the transcript lines. Reply with only one JSON object: ' +
  '{"summary": "<at most 60 words, plain English, past tense>"}: which department the assistant went for and the keys it pressed, ' +
  'how long the hold was (from the time on hold given; leave the hold out if there was none), and how the call ended. ' +
  'Say only what you are given, and never remark on anything that is missing or not shown. ' +
  'Put no phone number or personal detail in it.';

// The Segments heard since the last action, one per line as `- "text"`: run
// together, a Segment that ends mid-sentence ("press one for") reads as part
// of the next option ("for Billing and refunds, press two").
function heardLines(pieces: readonly string[] | undefined, heard: string): string {
  const list = pieces !== undefined && pieces.length > 0 ? pieces : [heard];
  return list.map((p) => `- ${JSON.stringify(p)}`).join('\n');
}

// m:ss, or h:mm:ss from an hour, as the app shows hold time.
export function holdLength(seconds: number): string {
  if (seconds <= 0) return 'none';
  const s = Math.floor(seconds);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return s < 3600 ? `${Math.floor(s / 60)}:${pad(s % 60)}` : `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export function parseSummary(text: string): ModelAnswer | null {
  const summary = str(firstJsonObject(text)?.summary)?.trim() ?? '';
  return /\p{L}/u.test(summary) ? { purpose: 'summary', text: summary } : null;
}

// How each final status reads to the Planning_Model.
const ENDINGS = {
  ended: 'ended normally',
  missed: "a person answered, but the customer didn't join in time, so the assistant apologised and ended the call",
  cut_off: 'the call was cut off',
} as const;

export function parseMenu(text: string): ModelAnswer | null {
  const json = firstJsonObject(text);
  if (json === null) return null;
  const reason = str(json.reason) ?? '';
  const prompt = str(json.prompt);
  const goalLabel = str(json.goalLabel);
  const base = { purpose: 'menu' as const, reason, prompt: prompt === '' ? null : prompt, goalLabel: goalLabel === '' ? null : goalLabel };
  switch (json.action) {
    case 'key': {
      const keys = str(json.keys)?.replace(/\s/g, '') ?? '';
      return /^[0-9*#]{1,32}$/.test(keys) ? { ...base, choice: { kind: 'key', keys } } : null;
    }
    case 'speech': {
      const phrase = str(json.phrase)?.trim() ?? '';
      return phrase.length >= 1 && phrase.length <= 80 ? { ...base, choice: { kind: 'speech', phrase } } : null;
    }
    case 'account': {
      const how = json.how === 'say' ? 'say' : json.how === 'key' ? 'key' : null;
      if (how === null) return null;
      return { ...base, choice: { kind: 'account', how, suffix: json.suffix === '#' ? '#' : '' } };
    }
    case 'wait':
    case 'listen':
    case 'queue':
      return { ...base, choice: { kind: json.action } };
    default:
      return null;
  }
}

export function parseHold(text: string): ModelAnswer | null {
  const json = firstJsonObject(text);
  if (json === null) return null;
  const label = json.label;
  if (label !== 'person' && label !== 'recording' && label !== 'menu' && label !== 'unsure') return null;
  const confidence = typeof json.confidence === 'number' && Number.isFinite(json.confidence) ? Math.min(1, Math.max(0, json.confidence)) : 0.5;
  return { purpose: 'hold', label, evidence: str(json.evidence), confidence };
}

export function parseHandover(text: string): ModelAnswer | null {
  const kind = firstJsonObject(text)?.kind;
  return kind === 'objection' || kind === 'machine_question' || kind === 'other' ? { purpose: 'handover', kind } : null;
}

// Whether the caller gave an Account_Number, never the number (safety.md).
function accountLine(account: AccountKind | undefined): string {
  if (account === 'digits') return 'the caller gave one (digits only; the system enters it, you never see it)';
  if (account === 'mixed') return 'the caller gave one with letters (it can only be said; the system says it, you never see it)';
  return 'none given';
}

// The Active_Path as a few short lines for the menu ask.
function pathLines(path: CallPath | null): string {
  if (path === null) return '(none yet)';
  return path.steps
    .map((step) => {
      const action = step.action.kind === 'key' ? `pressed ${step.action.keys}` : step.action.kind === 'speech' ? `said "${step.action.phrase}"` : step.action.kind;
      const heard = step.heard.kind === 'prompt' ? `heard "${step.heard.text}"` : `reached ${step.heard.outcome}`;
      return `${action}, then ${heard}`;
    })
    .join('\n');
}

interface Prompt {
  readonly model: string;
  readonly system: string;
  readonly user: string;
  readonly maxTokens: number;
  readonly parse: (text: string) => ModelAnswer | null;
}

function promptFor(ask: ModelAsk): Prompt | null {
  switch (ask.purpose) {
    case 'goal':
      return {
        model: PLANNING_MODEL_ID,
        system: GOAL_SYSTEM,
        user:
          `Reason for the call: ${JSON.stringify(ask.reason)}` +
          (ask.knownLabels.length === 0 ? '' : `\nDepartments already known for this company; use one exactly if it fits: ${JSON.stringify(ask.knownLabels)}`),
        maxTokens: 120,
        parse: parseGoal,
      };
    case 'menu':
      return {
        model: FAST_MODEL_ID,
        system: MENU_SYSTEM,
        user:
          `Reason for the call: ${JSON.stringify(ask.reason)}\nDepartment: ${JSON.stringify(ask.goalLabel)}\n` +
          `Account or reference number: ${accountLine(ask.account)}\n` +
          `Steps so far:\n${pathLines(ask.path)}\nHeard since the last action, one piece of speech per line, in order:\n` +
          heardLines(ask.pieces, ask.heard),
        maxTokens: 300,
        parse: parseMenu,
      };
    case 'hold':
      return {
        model: FAST_MODEL_ID,
        system: HOLD_SYSTEM,
        user: `Heard: ${JSON.stringify(ask.text)}\nRecordings heard before: ${JSON.stringify(ask.announcements)}`,
        maxTokens: 200,
        parse: parseHold,
      };
    case 'handover':
      return { model: FAST_MODEL_ID, system: HANDOVER_SYSTEM, user: `They said: ${JSON.stringify(ask.text)}`, maxTokens: 100, parse: parseHandover };
    case 'summary': {
      // The latest lines, up to about 4,000 characters, already masked by the engine.
      const lines: string[] = [];
      let size = 0;
      for (const line of [...ask.transcript].reverse()) {
        const text = `${line.speaker}: ${line.text}`;
        if (size + text.length > 4_000) break;
        lines.unshift(text);
        size += text.length;
      }
      return {
        model: PLANNING_MODEL_ID,
        system: SUMMARY_SYSTEM,
        user: `How the call ended: ${ENDINGS[ask.status]}\nTime on hold: ${holdLength(ask.holdSeconds)}\nMenu steps:\n${pathLines(ask.path)}\nTranscript:\n${lines.join('\n') || '(none)'}`,
        maxTokens: 400,
        parse: parseSummary,
      };
    }
  }
}

export function anthropicModels(apiKey: string, create: CreateMessage = anthropicCreate(apiKey)): Models {
  return {
    async ask(model, ask): Promise<ModelReply> {
      const prompt = promptFor(ask);
      if (prompt === null) return { answer: null, usage: null };
      const message = await create(
        {
          model: prompt.model,
          max_tokens: prompt.maxTokens,
          system: prompt.system,
          messages: [{ role: 'user', content: prompt.user }],
          thinking: prompt.model === FAST_MODEL_ID ? THINKING_OFF[FAST_MODEL_ID] : THINKING_OFF[PLANNING_MODEL_ID],
          output_config: { effort: 'low' },
        },
        AbortSignal.timeout(MODEL_TIMEOUT_MS),
      );
      const answer = prompt.parse(textOf(message));
      return {
        answer,
        usage: { model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
        // A reply the engine can't use is said out loud, never taken silently as "wait".
        ...(answer === null ? { problem: `no usable answer (stop reason ${message.stop_reason ?? 'none'})` } : {}),
      };
    },
  };
}
