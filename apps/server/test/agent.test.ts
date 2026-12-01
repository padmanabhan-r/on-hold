// The Simulated_Agent's rules with a fake Fast_Model (call-engine Req 3.5–3.9).
import { DEMO_AGENT_GOODBYE, DEMO_AGENT_GREETING, DEMO_AGENT_SAY_AGAIN, DEMO_AGENT_SIMULATED } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { AGENT_GATHER_LIMIT, AGENT_SYSTEM_PROMPT, AGENT_TALK_LIMIT_MS, SimulatedAgent, usableReply } from '../src/demo-helpline/agent.ts';
import { clipFileName } from '../src/demo-helpline/clips.ts';
import type { ChatTurn, FastModel } from '../src/providers/anthropic.ts';
import { clipStore, CountingSpeechMaker, storedClipDir, TEST_VOICE_ID } from './support/helpline.ts';

class FakeModel implements FastModel {
  calls: { system: string; turns: readonly ChatTurn[] }[] = [];
  readonly #answer: (turns: readonly ChatTurn[]) => Promise<string>;
  constructor(answer: (turns: readonly ChatTurn[]) => Promise<string>) {
    this.#answer = answer;
  }
  complete(system: string, turns: readonly ChatTurn[]): Promise<string> {
    this.calls.push({ system, turns });
    return this.#answer(turns);
  }
}

const file = (text: string): string => clipFileName(text, TEST_VOICE_ID);

function setUp(answer: (turns: readonly ChatTurn[]) => Promise<string> = async () => 'Of course. I can see the refund request on your account.') {
  let now = 1_000_000;
  const model = new FakeModel(answer);
  const maker = new CountingSpeechMaker();
  const agent = new SimulatedAgent({
    model,
    clips: clipStore([storedClipDir()], maker),
    now: () => now,
    modelTimeoutMs: 50,
  });
  return { agent, model, maker, advance: (ms: number) => (now += ms) };
}

describe('simulated agent', () => {
  it('greets with DEMO_AGENT_GREETING, from a stored clip', async () => {
    const { agent, maker } = setUp();
    expect(await agent.start('CA1')).toEqual({ clips: [file(DEMO_AGENT_GREETING)], hangUp: false, why: 'greeting' });
    expect(maker.requests).toEqual([]);
  });

  it.each(['Are you a real person?', 'Am I talking to a bot?', 'is this a human', 'Can I speak to a real person please'])(
    'says it is a simulated agent of a fictional company when asked %j, without asking the model',
    async (question) => {
      const { agent, model } = setUp();
      await agent.start('CA1');
      const step = await agent.turn('CA1', question);
      expect(step).toEqual({ clips: [file(DEMO_AGENT_SIMULATED)], hangUp: false, why: 'simulated' });
      expect(DEMO_AGENT_SIMULATED).toMatch(/simulated agent of a fictional company/);
      expect(model.calls).toEqual([]);
    },
  );

  it('answers a turn with at most two sentences from the model, spoken in a new clip', async () => {
    const { agent, model, maker } = setUp(async () => 'Sure thing. Your refund is on its way. Anything else? Have a spooky night.');
    await agent.start('CA1');
    const step = await agent.turn('CA1', 'I need a refund for last month');
    expect(step.why).toBe('reply');
    expect(maker.requests).toEqual(['Sure thing. Your refund is on its way.']);
    expect(step.clips).toEqual([file('Sure thing. Your refund is on its way.')]);
    expect(model.calls[0]?.turns.at(-1)).toEqual({ role: 'user', content: 'I need a refund for last month' });
    expect(AGENT_SYSTEM_PROMPT).toMatch(/simulated agent of a fictional company/);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/Never offer, sell/);
  });

  it('plays the stored "say that again" clip when the model gives no reply in time', async () => {
    const { agent, maker } = setUp(() => new Promise<string>(() => {}));
    await agent.start('CA1');
    expect(await agent.turn('CA1', 'Hello?')).toEqual({ clips: [file(DEMO_AGENT_SAY_AGAIN)], hangUp: false, why: 'say-again' });
    expect(maker.requests).toEqual([]);
  });

  it('never speaks a reply that asks for a secret', async () => {
    expect(usableReply('Can you read me your card number? Thanks.')).toBeNull();
    expect(usableReply('What is your date of birth?')).toBeNull();
    const { agent } = setUp(async () => 'Please tell me your password.');
    await agent.start('CA1');
    expect((await agent.turn('CA1', 'Hi')).why).toBe('say-again');
  });

  it('ends with one goodbye line when the caller says goodbye', async () => {
    const { agent } = setUp();
    await agent.start('CA1');
    expect(await agent.turn('CA1', 'Thanks, goodbye')).toEqual({ clips: [file(DEMO_AGENT_GOODBYE)], hangUp: true, why: 'goodbye' });
  });

  it('ends after two empty Gathers in a row, but not after one', async () => {
    const { agent } = setUp();
    await agent.start('CA1');
    expect(await agent.turn('CA1', '')).toEqual({ clips: [], hangUp: false, why: 'listen' });
    expect(await agent.turn('CA1', '  ')).toEqual({ clips: [file(DEMO_AGENT_GOODBYE)], hangUp: true, why: 'silence' });
  });

  it('ends once 120 s have passed since the greeting began', async () => {
    const { agent, advance } = setUp();
    await agent.start('CA1');
    advance(AGENT_TALK_LIMIT_MS - 1);
    expect((await agent.turn('CA1', 'One more thing')).hangUp).toBe(false);
    advance(1);
    expect(await agent.turn('CA1', 'And another')).toEqual({ clips: [file(DEMO_AGENT_GOODBYE)], hangUp: true, why: 'time-up' });
  });

  it('counts the 120 s from when the greeting begins, after the hold, when started ahead of it', async () => {
    const { agent, advance } = setUp();
    await agent.start('CA1', 33_460);
    advance(33_460 + AGENT_TALK_LIMIT_MS - 1);
    expect((await agent.turn('CA1', 'One more thing')).hangUp).toBe(false);
    advance(1);
    expect((await agent.turn('CA1', 'And another')).why).toBe('time-up');
  });

  it(`ends at the ${AGENT_GATHER_LIMIT}th speech Gather`, async () => {
    const { agent } = setUp();
    await agent.start('CA1');
    for (let i = 1; i < AGENT_GATHER_LIMIT; i++) expect((await agent.turn('CA1', `question ${i}`)).hangUp).toBe(false);
    expect((await agent.turn('CA1', 'last question')).why).toBe('gather-limit');
  });
});
