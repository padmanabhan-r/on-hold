// Thin wrapper over the Anthropic Messages API: the Fast_Model and the
// Planning_Model.
// Model IDs: https://platform.claude.com/docs/en/about-claude/models/overview
// Haiku 5.5 thinks adaptively; effort `low` keeps a phone reply quick.
// https://platform.claude.com/docs/en/build-with-claude/effort
import Anthropic from '@anthropic-ai/sdk';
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
    default:
      return null; // answered in later tasks; until then the engine acts as on a timeout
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
