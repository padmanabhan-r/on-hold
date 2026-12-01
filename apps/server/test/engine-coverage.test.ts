// The Safety_Properties are only as strong as the runs they see. This checks
// that the generated command lists reach every part of a call the properties
// are about: dialling, the hold, a person, the Notice, the join, an Objection,
// a missed join, both caps, a refused start, and a take-over handed back.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { commandsArb, EngineDriver } from './support/engine-driver.ts';
import { NUM_RUNS } from './support/fast-check.ts';

type Seen = Record<string, number>;

function tally(driver: EngineDriver, seen: Seen): void {
  const found = new Set<string>();
  for (const step of driver.steps) {
    const input = step.input;
    if (input.kind === 'modelAnswer' && input.answer?.purpose === 'handover' && input.answer.kind === 'objection') {
      const before = step.before.calls[input.callId];
      if (before?.ask?.purpose === 'handover' && before.ask.askId === input.askId) found.add('objection');
    }
    for (const e of step.effects) {
      if (e.kind === 'createCall') found.add(e.sendDigits === null ? 'dialled' : 'dialled with SendDigits');
      if (e.kind === 'startRefused') found.add(`refused ${e.reason}`);
      if (e.kind === 'clipUpdate') found.add(`clip ${e.clip.name}`);
      if (e.kind === 'dialBrowser') found.add('browser rung');
      if (e.kind === 'dialPhone') found.add('phone rung');
      if (e.kind === 'listenAudio') found.add('listen audio');
      if (e.kind === 'clipUpdate' && e.then.kind === 'dial_phone') found.add('phone rung after the automated answer');
      if (e.kind === 'sttSend') found.add('frame to STT');
      if (e.kind === 'writeRecord') found.add('record written');
      if (e.kind === 'log' && /cap reached|dial rules refused/.test(e.message)) found.add(e.message);
      if (e.kind === 'emit') found.add(e.event.type === 'call_ended' ? `ended ${e.event.status}` : e.event.type);
    }
  }
  for (const key of found) seen[key] = (seen[key] ?? 0) + 1;
}

describe('engine driver coverage', () => {
  it('reaches every part of a call in some of the generated runs', () => {
    const seen: Seen = {};
    // Twice the properties' runs: the rarest parts (a number the dial rules
    // refuse at the create-call) need more of them since take-overs joined the mix.
    for (const commands of fc.sample(commandsArb, { numRuns: NUM_RUNS * 2, seed: 42 })) tally(new EngineDriver().run(commands), seen);
    const needed = [
      'dialled',
      'dialled with SendDigits',
      'refused one_call_per_user',
      'refused not_on_allow_list',
      'refused company_concurrency',
      'refused dial_rule',
      'the dial rules refused the number before dialling',
      'frame to STT',
      'menu_heard',
      'key_pressed',
      'on_hold',
      'clip confirmation',
      'person_detected',
      'clip notice',
      'browser rung',
      'phone rung',
      'listen audio',
      'user_joined',
      'objection',
      'clip automated_answer',
      'clip apology',
      'ended missed',
      'ended cut_off',
      'ended ended',
      'summary',
      'record written',
      'call length cap reached',
      'hold cap reached',
      'user_took_over',
      'handed_back',
    ];
    const missing = needed.filter((key) => (seen[key] ?? 0) === 0);
    expect(missing, JSON.stringify(seen)).toEqual([]);
  });
});
