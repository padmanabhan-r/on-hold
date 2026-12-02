// Regression, from a real demo call (docs/runs.md, 1 Dec 2026): the Fast_Model
// spent the whole max_tokens of the menu ask on thinking and wrote no answer
// (stop_reason max_tokens, one empty `thinking` block), so every menu ask was
// read as "wait" and the engine never pressed a key. The fake below answers
// the way the API did on that call: with thinking on, a capped reply holds
// only a thinking block; with thinking off, it holds the JSON answer.
import { DEMO_MAIN_MENU } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import {
  anthropicFastModel,
  anthropicModels,
  FAST_MODEL_ID,
  PLANNING_MODEL_ID,
  type CreateMessage,
  type MessageRequest,
  type MessageResult,
} from '../../src/providers/anthropic.ts';

const ANSWERS: Record<string, string> = {
  menu: '{"action":"key","keys":"2","reason":"Billing and refunds is option two.","prompt":"","goalLabel":"billing"}',
  hold: '{"label":"recording","evidence":"please stay on the line","confidence":0.9}',
  handover: '{"kind":"other"}',
  goal: '{"goalLabel":"billing"}',
  summary: '{"summary":"The assistant pressed 2 for billing and waited on hold."}',
  agent: 'Sorry about that. I can look into the double charge for you.',
};

function fakeApi(kind: keyof typeof ANSWERS, seen: MessageRequest[]): CreateMessage {
  return async (request): Promise<MessageResult> => {
    seen.push(request);
    const thinkingOff = request.thinking.type === 'disabled' || request.thinking.type === 'between_tools';
    if (!thinkingOff) {
      // What the live call got back: the cap used up by thinking, no text.
      return { content: [{ type: 'thinking' }], stop_reason: 'max_tokens', usage: { input_tokens: 400, output_tokens: request.max_tokens } };
    }
    return { content: [{ type: 'text', text: ANSWERS[kind] ?? '' }], stop_reason: 'end_turn', usage: { input_tokens: 400, output_tokens: 60 } };
  };
}

const reason = 'I was charged twice for my electricity bill and need a refund';

describe('thinking never uses up an in-call answer', () => {
  it('presses the key the menu ask chooses on the full main menu', async () => {
    const seen: MessageRequest[] = [];
    const models = anthropicModels('test-key', fakeApi('menu', seen));
    const reply = await models.ask('fast', { purpose: 'menu', reason, goalLabel: 'billing', path: null, heard: DEMO_MAIN_MENU.prompt });
    expect(reply.answer).toMatchObject({ purpose: 'menu', choice: { kind: 'key', keys: '2' } });
    expect(seen[0]?.model).toBe(FAST_MODEL_ID);
    expect(seen[0]?.thinking).toEqual({ type: 'between_tools' });
  });

  it('turns thinking off on every ask, on Sonnet 5.5 for every role', async () => {
    for (const [kind, ask] of [
      ['hold', { purpose: 'hold', text: 'Please stay on the line.', announcements: [] }],
      ['handover', { purpose: 'handover', text: 'Sure, go ahead.' }],
      ['goal', { purpose: 'goal', reason, knownLabels: [] }],
      ['summary', { purpose: 'summary', transcript: [], path: null, status: 'ended', holdSeconds: 0 }],
    ] as const) {
      const seen: MessageRequest[] = [];
      const reply = await anthropicModels('test-key', fakeApi(kind, seen)).ask(kind === 'goal' || kind === 'summary' ? 'planning' : 'fast', ask);
      expect(reply.answer, kind).not.toBeNull();
      expect(seen[0]?.model, kind).toBe(PLANNING_MODEL_ID);
      expect(seen[0]?.thinking, kind).toEqual({ type: 'between_tools' });
    }
  });

  it("says why when a reply holds no usable answer, instead of passing it off as 'wait'", async () => {
    const thinkingOnly: CreateMessage = async () => ({ content: [{ type: 'thinking' }], stop_reason: 'max_tokens', usage: { input_tokens: 1, output_tokens: 300 } });
    const reply = await anthropicModels('test-key', thinkingOnly).ask('fast', { purpose: 'menu', reason, goalLabel: 'billing', path: null, heard: DEMO_MAIN_MENU.prompt });
    expect(reply.answer).toBeNull();
    expect(reply.problem).toBe('no usable answer (stop reason max_tokens)');
  });

  it("gives the simulated agent's reply room to be written", async () => {
    const seen: MessageRequest[] = [];
    const text = await anthropicFastModel('test-key', fakeApi('agent', seen)).complete('You are the agent.', [{ role: 'user', content: 'Hi' }], new AbortController().signal);
    expect(text).toBe(ANSWERS.agent);
    expect(seen[0]?.thinking).toEqual({ type: 'between_tools' });
  });
});
