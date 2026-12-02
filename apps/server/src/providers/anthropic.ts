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
// menu, past Model_Timeout. Sonnet 5.5 turns thinking off with
// `{type: "between_tools"}`, which with no tools means no thinking.
// https://platform.claude.com/docs/en/build-with-claude/effort
//
// Both roles run on Sonnet 5.5 (owner, 2 Dec 2026): the Fast_Model's live
// decisions too, for steadier judgement on real helplines.
import Anthropic from '@anthropic-ai/sdk';
import type { CallPath } from '@on-hold/menu-map';
import { MODEL_TIMEOUT_MS, type AccountKind, type ModelAnswer, type ModelAsk, type SummaryWho } from '../calls/state.ts';
import type { ModelReply, Models } from './ports.ts';

export const FAST_MODEL_ID = 'claude-sonnet-5-5';
export const PLANNING_MODEL_ID = 'claude-sonnet-5-5';
// A map step's name waits on nothing, so it may take longer than an in-call
// decision (one timed out at 4 s on the Air India call of 2 Dec 2026).
export const LABEL_TIMEOUT_MS = 12_000;

// The request field that turns thinking off (see above).
export const THINKING_OFF = { type: 'between_tools' } as const;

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
          thinking: THINKING_OFF,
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
  // The first balanced {...}, so a reply that adds a second object or a note
  // after the first still parses as the first.
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const value: unknown = JSON.parse(text.slice(start, i + 1));
          return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function parseGoal(text: string): ModelAnswer | null {
  const json = firstJsonObject(text);
  return typeof json?.goalLabel === 'string' ? { purpose: 'goal', goalLabel: json.goalLabel } : null;
}

const MENU_SYSTEM =
  "You work a company's automated phone line for a caller. The line is either a keyed menu (\"press 1 for billing\") or a " +
  'voice assistant that asks questions out loud, or both, and in the end a live person picks up. You get the caller\'s reason, ' +
  'the department they need, the steps taken so far, how many spoken answers you have given, everything you have already said, ' +
  'and the words heard since the last action. Reply with only one JSON object: ' +
  '{"reason": "<one line, at most 120 characters, why; decide this first>", "action": "key" | "speech" | "account" | "wait" | "listen" | "queue" | "person", ' +
  '"keys": "<digits, for key>", "phrase": "<what to say, for speech, matching the reason above>", ' +
  '"how": "<key or say, for account>", "suffix": "<# if the menu says to end the number with the pound or hash key, else empty, for account>", ' +
  '"prompt": "<for a keyed menu, the whole menu with every option, copied word for word ' +
  'from what was heard, leaving out any greeting; empty for a spoken question>", ' +
  '"goalLabel": "<the department the key leads to, lower case>"}. ' +
  'Keyed menus: use "key" for the one option that leads to the department. ' +
  'The words come from speech recognition, one piece per line, with a pause between pieces. Its punctuation and the place where ' +
  'one piece ends can be wrong: a word that ends a piece, such as "for", may belong to the start of the next one. Choose "key" as ' +
  'soon as you have heard the option that leads to the department, with its key, and the menu has gone on to a later option or ' +
  'paused after it; you do not need the menu to finish or repeat. ' +
  'Press only a key the menu offers: never a key it did not read out, and never a key from an earlier menu. ' +
  'A keyed menu with two or more options that has been read to its end (it paused after its options, began to read them again, ' +
  'or said it got no response, an invalid entry or "please try again") gets "key" at once, never "wait" or "listen": menus ' +
  'hang up on callers who do not press, often within seconds. When no option names the department exactly, choose the ' +
  'closest one: the option for the caller\'s kind of trip, product or request, a general one such as "travel inquiries", ' +
  '"booking", "other inquiries" or "all other questions", or the option for an agent or representative. Only an optional ' +
  'extra (below) or an option in another language is left unpressed. ' +
  'A language choice is answered at once: the caller speaks English, so "To continue in English, press 1." gets "key" 1 the ' +
  'moment it is heard, even when it is the only option heard so far. Never press a key for another language ("Pour ' +
  'continuer en français, appuyez sur le 2", "Para español, oprima nueve"): that gets "wait". ' +
  'Optional extras, such as a survey, a callback or a text message ("press one for a short survey", "to decline, press two or ' +
  'stay on the line"), get "wait" unless the reason asks for them. ' +
  'Spoken lines: answer with "speech" only when the newest piece asks the caller a question or asks them to say or choose ' +
  'something, such as "How may I help you today?", "What are you calling about?", "Would you like me to send you a text?", ' +
  '"Are you a member?" or "Are you still there?", even when a key is offered for another language. Never answer a statement, an ' +
  'announcement, a promise, an offer made without a question or an advert, such as "Okay.", "One moment.", "I can send you a ' +
  'text message with a link", "Just so you know, the best way is online", "Currently, text messaging is only available on US ' +
  'numbers" or "Calls may be recorded": choose "wait", or "queue" when it says it is ' +
  'transferring you or asks you to hold. Answer the question actually asked, briefly and truthfully, in at most 16 words in all, ' +
  'a request for a person included, from ' +
  'the caller\'s reason only: "What are you calling about?" gets the reason in a few words; an offer such as a text message, a ' +
  'link or the app gets "No, thank you."; a yes-or-no question the reason does not answer gets "I\'m not sure."; a question for ' +
  'details the reason does not hold, such as a model, a date, a name, a serial or order number, gets "I\'m not sure." Never guess. ' +
  'Say only what the reason states in so many words; never infer. "My iPhone" does not say whether it is new or one already ' +
  'owned, when it was bought, its model or its condition. A question offering a choice the reason does not settle, such as ' +
  '"Are you looking to add coverage to a new iPhone or one you already own?", gets "I\'m not sure.", never one of the options. ' +
  'Explain the problem first: your first spoken answer explains the caller\'s problem in one natural sentence from the reason, ' +
  'such as "I have a question about AppleCare+ coverage for my iPhone.", and never asks for a person. Ask to speak with a person ' +
  'only at the right time: when the line offers a transfer or an agent, says it cannot help, or offers self-service the caller ' +
  'does not need (a text, a link, the app) after you have explained the problem, or after about two exchanges that got nowhere. ' +
  'Then ask once, politely, in words that fit the department and the moment ("Thanks. Could I speak with someone in reservations ' +
  'about this, please?"), joined to your answer when it helps ("No, thank you. Could I speak with someone about this, please?"). ' +
  'Never ask for a person in two answers in a row. Once anything you said asked for a person, do not ask again: answer only the question ' +
  '("No, thank you.", "I\'m not sure."), unless the line says it did not understand or asks again what you need, and then ' +
  'in different words. When the line says it did not understand ("having a hard time understanding you", "you can say ' +
  'things like ..."), answer shorter: two to five words in the style of its examples ("New reservation."), and shorter ' +
  'again each time it says so. Never say a sentence you have already said on this call. If the line asks whether it is ' +
  'talking to a person, a bot or a machine, say "I\'m an automated assistant calling for a customer." ' +
  'Use "person" when a live person has picked up and is speaking to the caller: they give their own name, say how they can ' +
  'help, or ask for the caller\'s name or details the way a person would, such as "Thank you for calling. My name is James. May ' +
  'I have your first and last name, please?". A greeting that gives someone\'s own first name ("Welcome to Air India. My ' +
  'name is Nidhi. How may I assist you?") is a person, even when it also welcomes you to the company: only a line that ' +
  'calls itself a virtual, digital, automated or AI assistant is a bot. Never answer a person with "speech". A voice assistant that has introduced ' +
  'itself ("I am Ava, WestJet\'s virtual assistant") is never a person, whatever it asks ("Are you satisfied with the ' +
  'information I provided?", "Is there anything else?"): a person comes only after it passes the call on. ' +
  'Use "queue" when the caller is now waiting for an agent: the line says it is transferring or connecting the call to an ' +
  'agent, associate or representative, gives a wait time or the next available agent, or plays hold music or "your call is ' +
  'important to us". A voice assistant saying it is working on your question ("Please hold on while I get that sorted for ' +
  'you.", "One moment while I look that up.", "Let me check.") is not the queue: choose "wait". ' +
  'Use "wait" when nothing should be pressed or said. ' +
  'Never key or say a card number, date of birth, identity number, password, payment or purchase, even if the reason holds one: ' +
  'choose "wait", or ask for a person, or the option that leads to a person. ' +
  'Use "account" when the line asks the caller to enter or say their account, reference, customer or membership number and the ' +
  'caller gave one: "how" is "key" when it says enter or type it and the number can be keyed, else "say". You never see the ' +
  'number; the system enters it. Never use "account" for a card number, PIN, password, date of birth, ID number, phone number or ' +
  'payment, or when the caller gave no number: then choose an option the line offers for other queries, help or a person ' +
  '("For any other queries, press six"), or say "Agent." if it takes speech, or else press "0" once (most lines take 0 as a ' +
  'request for a person); never "wait" through it, because a line that gets no answer hangs up. ' +
  'Only keys named in what the line said since the last action can be pressed; options from earlier menus no longer apply. ' +
  'When the reason says the caller has no booking, ticket, order or account yet, never choose a self-service option that looks ' +
  'up an existing one: options named "... information", "... status", "check ...", "track ..." or "manage ..." ask for its ' +
  'number next and hang up without one (Air India\'s "For baggage-related information, press two" asks for a ticket number). ' +
  'Choose instead an option for new bookings or reservations, "any other queries", general inquiries, or speaking with ' +
  'someone, even when the self-service option names the topic: for "I haven\'t booked yet" and a baggage question, choose ' +
  'booking (or other queries) over baggage information. ' +
  'When the caller has a question rather than a task (they want to know something, not make, change or cancel anything), ' +
  'and no option names their question exactly, choose the option for "any other queries", "all other inquiries", a ' +
  'representative or an agent: a person answers questions, while options to make a booking, pay or check a status are ' +
  'self-service steps that end in a text message or a recording and hang up (Air India\'s "For new booking, press one" ' +
  'sends a booking link and ends the call). Never choose an option to make a new booking, buy, pay or sign up for a caller ' +
  'who only has a question, however close its topic. If no option names the question exactly and no option for other ' +
  'queries or an agent has been read yet, choose "listen" to hear the rest of the menu, even after several options: menus ' +
  'usually end with that option (Air India reads "For any other queries, press six" a second after its fifth option). ' +
  'Use "listen" only while a keyed menu is still reading and the department\'s option has not been heard yet, or while a voice ' +
  'assistant is still talking and has not asked anything yet; never once a keyed menu has been read to its end.';

const HOLD_SYSTEM =
  'A caller is on hold with a company. You get one stretch of what was heard and the recordings heard before it, and ' +
  'whether the line had an automated voice assistant. ' +
  'Say what it is. Reply with only one JSON object: {"label": "person" | "recording" | "menu" | "unsure", ' +
  '"evidence": "<for recording: words copied exactly from the text that show it is recorded>", "confidence": <0 to 1>}. ' +
  '"person": a live person has picked up and is speaking to the caller, such as greeting them or asking how they can help. ' +
  '"recording": a hold message, an announcement, an advert or a message that repeats. ' +
  '"menu": a new automated menu offering options to press or say, or a voice assistant speaking. ' +
  '"unsure": anything else, such as noise or cut-off words. When the line had a voice assistant, its own questions and ' +
  'offers ("Are you satisfied with the information I provided?", "Is there anything else I can help with?") are "menu", ' +
  'never "person": a person introduces themselves by name or as an agent, or greets the caller after a transfer.';

const HANDOVER_SYSTEM =
  'An automated assistant told the person who answered a phone call that it is calling for a customer who will join in a ' +
  'moment, and that the call may be transcribed. You get what the ' +
  'person said next. Reply with only one ' +
  'JSON object: {"kind": "objection" | "machine_question" | "other"}. "objection": they refuse the call or ask for the ' +
  'transcription or recording to stop. "machine_question": they ask whether the caller is a person, a machine or a bot. ' +
  '"other": anything else.';

// A map step's name (owner, 1 Dec 2026: "the boxes drawn on the map must be
// perfect and accurate"). Planning_Model, off the call's critical path.
const LABEL_SYSTEM =
  "You name one step of a company's automated phone menu for a map a caller reads at a glance. You get the menu's words " +
  'as heard and, when known, the option the caller chose to reach it. Reply with only one JSON object: ' +
  '{"label": "<1 to 4 words, sentence case, no punctuation at the end>"}. ' +
  'A menu that offers only languages ("To continue in English, press 1") is "Language choice", even when it is the first menu. ' +
  'Otherwise the first menu of a call is "Main menu", and a menu reached by an option is named by that option, shortened ' +
  '("Billing and refunds"). Use the menu\'s own words; never invent a department, a number or a name. ' +
  'At most 24 characters.';

// Read last, on every menu ask (Air India, 2 Dec 2026: rules only in the
// system prompt were weighed away, and "new booking" was pressed for a question).
const MENU_CHECKLIST =
  '\nBefore you answer: (1) Does the caller want to know something (a question) or to do something (a task)? ' +
  '(2) For a question, never choose an option to make a new booking, buy, pay or sign up; and when the caller has no booking, ' +
  'ticket, order or account for it, never one to look up or check a status, a ticket or an account. Choose instead the ' +
  'option for any other queries, general inquiries, a representative or an agent. ' +
  '(3) If no such option has been read yet and the menu may go on, answer "listen".';

export function parseLabel(text: string): ModelAnswer | null {
  const label = str(firstJsonObject(text)?.label);
  if (label === null) return null;
  const clean = label.replace(/\s+/g, ' ').replace(/[.!?;:,]+$/, '').trim();
  return clean !== '' && clean.length <= 40 && /\p{L}/u.test(clean) ? { purpose: 'label', label: clean } : null;
}

const SUMMARY_SYSTEM =
  "On Hold, an automated assistant, made a customer-service phone call for a customer. Write the summary the customer reads when it ends. " +
  'You get how the call ended, the menu steps taken, the time spent on hold and what happened, line by line. Each line says who ' +
  "said or did it: the company's automated system (a phone menu, a recording or a voice assistant), a person at the company, or " +
  "On Hold's assistant. The customer is never transcribed. Reply with only one JSON object: " +
  '{"summary": "<at most 60 words, plain English, past tense>"}: what On Hold did (the department it went for, the keys it pressed, ' +
  'what it said), how long the hold was (from the time on hold given; leave the hold out if there was none), and how the call ended. ' +
  "Never say On Hold's assistant asked or said something the company's system or person said: a question from the company is the " +
  "company's question. Use the ending exactly as given; never call an ending normal. " +
  'Say only what you are given, and never remark on anything that is missing or not shown. ' +
  'Put no phone number or personal detail in it.';

// What On Hold has already said on this call, one per line, so the model
// never says the same sentence twice (Marriott call 3786dfaf).
function saidLines(said: readonly string[] | undefined): string {
  return said === undefined || said.length === 0 ? '(nothing yet)' : said.map((t) => `- ${JSON.stringify(t)}`).join('\n');
}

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

// Who said or did each line, in the plain words the summary ask uses.
const WHO_SAID: Record<SummaryWho, (text: string) => string> = {
  company_system: (t) => `The company's automated system: ${t}`,
  company_person: (t) => `A person at the company: ${t}`,
  on_hold: (t) => `On Hold's assistant: ${t}`,
  on_hold_said: (t) => `On Hold's assistant said: ${JSON.stringify(t)}`,
  on_hold_pressed: (t) => `On Hold's assistant pressed ${t}`,
  event: (t) => `(${t})`,
};
const SPEAKER_WHO = { menu: 'company_system', agent: 'company_person', assistant: 'on_hold' } as const;

// How each final status reads to the Planning_Model when no ending is given.
const ENDINGS = {
  ended: 'ended normally',
  missed: "a person answered, but the customer didn't join in time, so the assistant apologised and ended the call",
  cut_off: 'the call was cut off',
} as const;

export const MAX_PHRASE_CHARS = 140;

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
      // Up to two short sentences: an answer and a request for a person.
      return phrase.length >= 1 && phrase.length <= MAX_PHRASE_CHARS ? { ...base, choice: { kind: 'speech', phrase } } : null;
    }
    case 'account': {
      const how = json.how === 'say' ? 'say' : json.how === 'key' ? 'key' : null;
      if (how === null) return null;
      return { ...base, choice: { kind: 'account', how, suffix: json.suffix === '#' ? '#' : '' } };
    }
    case 'wait':
    case 'listen':
    case 'queue':
    case 'person':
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
          `Reason for the call: ${JSON.stringify(ask.reason)}`,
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
          `Spoken answers given so far on this call: ${String(ask.spoken ?? 0)}\n` +
          `What you have already said on this call (never say any of it again):\n${saidLines(ask.said)}\n` +
          `Steps so far:\n${pathLines(ask.path)}\nHeard since the last action, one piece of speech per line, in order:\n` +
          heardLines(ask.pieces, ask.heard) +
          MENU_CHECKLIST +
          (ask.repeated === true
            ? '\nThe line has read this menu to its end and asked again: it is waiting for a key now. Choose the closest option.'
            : '') +
          (ask.quiet === true ? '\nThe line has gone quiet after these options: it is waiting for a key now. Choose the closest option.' : '') +
          (ask.refused === undefined
            ? ''
            : `\nYour last choice, key ${ask.refused.key}, is not offered by what the line just said; options from earlier menus no longer apply. ` +
              `Keys it offers now: ${ask.refused.offered.length > 0 ? ask.refused.offered.join(', ') : 'none'}. Choose again now: an offered option ` +
              'for other queries, help or a person; or, if it asks for a number the caller did not give, press "0".'),
        maxTokens: 300,
        parse: parseMenu,
      };
    case 'hold':
      return {
        model: FAST_MODEL_ID,
        system: HOLD_SYSTEM,
        user: `Heard: ${JSON.stringify(ask.text)}\nRecordings heard before: ${JSON.stringify(ask.announcements)}${ask.assistantLine === true ? '\nThe line had an automated voice assistant before this.' : ''}`,
        maxTokens: 200,
        parse: parseHold,
      };
    case 'handover':
      return { model: FAST_MODEL_ID, system: HANDOVER_SYSTEM, user: `They said: ${JSON.stringify(ask.text)}`, maxTokens: 100, parse: parseHandover };
    case 'label':
      return {
        model: PLANNING_MODEL_ID,
        system: LABEL_SYSTEM,
        user: `Menu heard: ${JSON.stringify(ask.text)}\nOption chosen to reach it: ${ask.via === null ? '(none: it is the first menu, or reached without a key)' : JSON.stringify(ask.via)}`,
        maxTokens: 60,
        parse: parseLabel,
      };
    case 'summary': {
      // The latest lines, up to about 4,000 characters, already masked by the engine.
      const lines: string[] = [];
      let size = 0;
      const timeline = ask.timeline ?? ask.transcript.map((l) => ({ who: SPEAKER_WHO[l.speaker], text: l.text }));
      for (const line of [...timeline].reverse()) {
        const text = WHO_SAID[line.who](line.text);
        if (size + text.length > 4_000) break;
        lines.unshift(text);
        size += text.length;
      }
      return {
        model: PLANNING_MODEL_ID,
        system: SUMMARY_SYSTEM,
        user: `How the call ended: ${ask.ending ?? ENDINGS[ask.status]}\nTime on hold: ${holdLength(ask.holdSeconds)}\nMenu steps:\n${pathLines(ask.path)}\nWhat happened, in order:\n${lines.join('\n') || '(none)'}`,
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
          thinking: THINKING_OFF,
          output_config: { effort: 'low' },
        },
        AbortSignal.timeout(ask.purpose === 'label' ? LABEL_TIMEOUT_MS : MODEL_TIMEOUT_MS),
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
