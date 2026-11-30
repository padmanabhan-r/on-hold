// Thin wrapper over the Anthropic Messages API for the Fast_Model.
// Model IDs: https://platform.claude.com/docs/en/about-claude/models/overview
// Haiku 5.5 thinks adaptively; effort `low` keeps a phone reply quick.
// https://platform.claude.com/docs/en/build-with-claude/effort
import Anthropic from '@anthropic-ai/sdk';

export const FAST_MODEL_ID = 'claude-haiku-5-5';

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
