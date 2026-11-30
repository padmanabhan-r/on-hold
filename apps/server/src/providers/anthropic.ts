// Thin wrapper over the Anthropic Messages API: the Fast_Model and the
// Planning_Model.
// Model IDs: https://platform.claude.com/docs/en/about-claude/models/overview
// Haiku 5.5 thinks adaptively; effort `low` keeps a phone reply quick.
// https://platform.claude.com/docs/en/build-with-claude/effort
import Anthropic from '@anthropic-ai/sdk';
import type { CallPath } from '@on-hold/menu-map';
import { MODEL_TIMEOUT_MS, type ModelAnswer, type ModelAsk } from '../calls/state.ts';
import type { ModelReply, Models } from './ports.ts';

export const FAST_MODEL_ID = 'claude-haiku-5-5';
export const PLANNING_MODEL_ID = 'claude-sonnet-5-5';

export interface ChatTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface FastModel {
  complete(system: string, turns: readonly ChatTurn[], signal: AbortSignal): Promise<string>;
}

export function anthropicFastModel(apiKey: string): FastModel {
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  return {
    async complete(system, turns, signal) {
      const message = await client.messages.create(
        {
          model: FAST_MODEL_ID,
          max_tokens: 200,
          system,
          messages: turns.map((t) => ({ role: t.role, content: t.content })),
          output_config: { effort: 'low' },
        },
        { signal },
      );
      return message.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join(' ')
        .trim();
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
  '{"action": "key" | "speech" | "wait" | "listen" | "queue", "keys": "<digits, for key>", "phrase": "<a few words, for speech>", ' +
  '"reason": "<one line, at most 120 characters, why>", "prompt": "<the whole menu with every option, copied word for word from what was heard, leaving out any greeting>", ' +
  '"goalLabel": "<the department the key leads to, lower case>"}. ' +
  'Use "listen" while the menu is still reading out its options. Use "key" for the one option that leads to the department. ' +
  'Use "speech" only when the menu asks the caller to say something and offers no key. Use "queue" when the caller is now waiting ' +
  'for an agent: hold music, "please hold", "your call is important to us". Use "wait" when nothing should be pressed. ' +
  'Never key or say a card number, date of birth, identity number, password, payment or purchase, even if the reason holds one: ' +
  'choose "wait", or the option that leads to a person.';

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
  'You get how the call ended, the menu steps taken and the transcript lines. Reply with only one JSON object: ' +
  '{"summary": "<at most 60 words, plain English, past tense>"}: which department the assistant went for and the keys it pressed, ' +
  'how long the hold was if the lines show it, and how the call ended. Say only what the steps and lines show. ' +
  'Put no phone number or personal detail in it.';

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
        maxTokens: 60,
        parse: parseGoal,
      };
    case 'menu':
      return {
        model: FAST_MODEL_ID,
        system: MENU_SYSTEM,
        user:
          `Reason for the call: ${JSON.stringify(ask.reason)}\nDepartment: ${JSON.stringify(ask.goalLabel)}\n` +
          `Steps so far:\n${pathLines(ask.path)}\nHeard since the last action: ${JSON.stringify(ask.heard)}`,
        maxTokens: 200,
        parse: parseMenu,
      };
    case 'hold':
      return {
        model: FAST_MODEL_ID,
        system: HOLD_SYSTEM,
        user: `Heard: ${JSON.stringify(ask.text)}\nRecordings heard before: ${JSON.stringify(ask.announcements)}`,
        maxTokens: 120,
        parse: parseHold,
      };
    case 'handover':
      return { model: FAST_MODEL_ID, system: HANDOVER_SYSTEM, user: `They said: ${JSON.stringify(ask.text)}`, maxTokens: 40, parse: parseHandover };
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
        user: `How the call ended: ${ENDINGS[ask.status]}\nMenu steps:\n${pathLines(ask.path)}\nTranscript:\n${lines.join('\n') || '(none)'}`,
        maxTokens: 200,
        parse: parseSummary,
      };
    }
  }
}

export function anthropicModels(apiKey: string): Models {
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  return {
    async ask(model, ask): Promise<ModelReply> {
      const prompt = promptFor(ask);
      if (prompt === null) return { answer: null, usage: null };
      const message = await client.messages.create(
        {
          model: prompt.model,
          max_tokens: prompt.maxTokens,
          system: prompt.system,
          messages: [{ role: 'user', content: prompt.user }],
          output_config: { effort: 'low' },
        },
        { signal: AbortSignal.timeout(MODEL_TIMEOUT_MS) },
      );
      const text = message.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join(' ')
        .trim();
      return {
        answer: prompt.parse(text),
        usage: { model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
      };
    },
  };
}
