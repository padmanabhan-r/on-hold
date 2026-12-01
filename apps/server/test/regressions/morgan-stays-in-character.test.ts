// Regression, from the owner's live call on 1 Dec 2026: after he joined, Morgan
// kept saying what "a real person" or "a real agent" would do, so the agent he
// had just been handed to sounded like a bot again. The system prompt told it
// to "describe what a real agent would do next". Morgan now handles the
// caller's issue inside the fiction, as a refunds agent would, and only says it
// is a simulated agent of a fictional company when sincerely asked (Req 3.6).
import { DEMO_AGENT_GOODBYE, DEMO_AGENT_GREETING, DEMO_AGENT_SAY_AGAIN, DEMO_AGENT_SIMULATED } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { AGENT_SYSTEM_PROMPT, SimulatedAgent, usableReply } from '../../src/demo-helpline/agent.ts';
import type { FastModel } from '../../src/providers/anthropic.ts';

const OUT_OF_CHARACTER = /\b(?:a |the )?real (?:person|agent|human|representative)\b|\bwould (?:normally|usually) (?:do|handle)\b|\bin a real call\b/i;

describe('Morgan stays in character', () => {
  it('never tells the model to describe what a real agent would do', () => {
    expect(AGENT_SYSTEM_PROMPT).not.toMatch(/real agent would|real person would|describe what/i);
  });

  it('tells the model to handle the issue as the refunds agent, in short spoken replies', () => {
    expect(AGENT_SYSTEM_PROMPT).toMatch(/stay in character/i);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/refund/i);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/never say what a real/i);
  });

  it('keeps the rules: no numbers or passwords asked for, nothing sold, honest when sincerely asked', () => {
    expect(AGENT_SYSTEM_PROMPT).toMatch(/card number/i);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/Never offer, sell or upgrade/);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/simulated agent of a fictional company/);
    expect(DEMO_AGENT_SIMULATED).toMatch(/simulated agent of a fictional company/);
  });

  it.each([DEMO_AGENT_GREETING, DEMO_AGENT_SAY_AGAIN, DEMO_AGENT_GOODBYE])('says no out-of-character line: %j', (line) => {
    expect(line).not.toMatch(OUT_OF_CHARACTER);
    expect(line).not.toMatch(/simulated|demo|fictional/i);
  });

  it('drops a model reply that steps out of character, and asks again instead', () => {
    expect(usableReply('A real agent would look into the double charge for you.')).toBeNull();
    expect(usableReply('Okay, I can see it here. I have put the second charge through as a refund.')).not.toBeNull();
  });

  it('keeps a reply that says a card number is not needed, and still drops one that asks for it', () => {
    expect(usableReply("No, you don't need to give me your card number. I can see everything on your bill.")).not.toBeNull();
    expect(usableReply('Sure. What is the card number you paid with?')).toBeNull();
    expect(usableReply('Can you read me your account number?')).toBeNull();
    expect(usableReply('Please tell me your card number, not your PIN.')).toBeNull();
    expect(usableReply("Just don't read me any card or bank details, I won't need those.")).not.toBeNull();
  });

  it('ends its own part of the call with its own goodbye, said as Morgan', async () => {
    const model: FastModel = { complete: async () => 'Sure, one moment.' };
    const made: string[] = [];
    const agent = new SimulatedAgent({ model, clips: { ensure: async (text) => (made.push(text), `${made.length}.mp3`) }, now: () => 0 });
    await agent.start('CA1');
    const step = await agent.turn('CA1', 'Thanks, goodbye');
    expect(step.hangUp).toBe(true);
    expect(made.at(-1)).toBe(DEMO_AGENT_GOODBYE);
  });
});
