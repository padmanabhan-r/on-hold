// Regression, from a hand-run probe of the menu prompt on the Apple Support
// voice assistant (1 Dec 2026). Asked "Are you looking to add coverage to a
// new iPhone or one you already own?", with the reason "I have a question
// about AppleCare+ coverage for my iPhone", the model once answered "It's an
// iPhone I already own." The reason never said so. An answer the reason
// does not state is "I'm not sure.", never one of the options offered; the
// rule is in the menu prompt and in the voice agent's prompt.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../../src/config.ts';
import { voiceAgentPrompt } from '../../src/calls/voice-agent.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';

interface Transcript {
  readonly reason: string;
  readonly segments: readonly { readonly at: number; readonly text: string }[];
}
const APPLE = JSON.parse(readFileSync(join(SERVER_ROOT, 'test/fixtures/transcripts/apple-support-voice-assistant.json'), 'utf8')) as Transcript;
// "...Are you looking to add coverage to a new iPhone or one you already own? ..."
const CHOICE = APPLE.segments.find((s) => /new iPhone or one you already own/.test(s.text))?.text ?? '';

describe('an answer the reason does not state is "I\'m not sure."', () => {
  it('the Apple turn that offered a choice is in the fixture', () => {
    expect(CHOICE).toMatch(/a new iPhone or one you already own\?/);
    expect(APPLE.reason).not.toMatch(/new|already|own|bought/i);
  });

  it('the menu prompt forbids inferring and picking an option the reason does not settle', async () => {
    const seen: MessageRequest[] = [];
    const capture: CreateMessage = async (request) => {
      seen.push(request);
      return { content: [{ type: 'text', text: '{"reason":"Not in the reason.","action":"speech","phrase":"I\'m not sure."}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
    };
    const reply = await anthropicModels('test-key', capture).ask('fast', { purpose: 'menu', reason: APPLE.reason, goalLabel: 'support', path: null, heard: CHOICE, pieces: [CHOICE] } as never);
    const system = JSON.stringify(seen[0]?.system ?? '');
    expect(system).toMatch(/Say only what the reason states in so many words; never infer/);
    expect(system).toMatch(/new or one already owned/);
    expect(system).toMatch(/never one of the options/);
    expect(reply.answer).toMatchObject({ purpose: 'menu', choice: { kind: 'speech', phrase: "I'm not sure." } });
  });

  it("the voice agent's prompt says the same", () => {
    const p = voiceAgentPrompt();
    expect(p).toMatch(/Never infer or invent/);
    expect(p).toMatch(/new or one already owned/);
    expect(p).toMatch(/never one of the options/);
  });
});
