// The caller's Account_Number (safety.md, "The account or reference number"):
// keyed only when the menu asks for an account or reference number, and found
// nowhere else: no Call_Event, log line, Call_Record, saved menu or model ask
// carries it, a menu reading it back is masked, and the runner lets go of it
// when the call ends. The real reducer and runner; Twilio, STT and the models
// are fakes at the providers/ boundary.
import { describe, expect, it } from 'vitest';
import { CallRunner } from '../../src/calls/runner.ts';
import type { MenuChoice, ModelAsk } from '../../src/calls/state.ts';
import { createLogger } from '../../src/log.ts';
import type { CallControl } from '../../src/providers/ports.ts';

const ASSISTANT = ['+1', '415', '555', '0100'].join('');
const DEMO_NUMBER = ['+1', '415', '555', '0199'].join('');
const ANON = 'b'.repeat(32);
const ACCOUNT = '44712290';
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

interface Run {
  readonly runner: CallRunner;
  readonly keys: string[];
  readonly clips: unknown[];
  readonly logs: string[];
  readonly events: unknown[];
  readonly records: unknown[];
  readonly merges: unknown[];
  readonly asks: ModelAsk[];
  hear(text: string): Promise<void>;
}

// Each menu ask is answered with the next choice in `choices`.
function run(choices: MenuChoice[], account: { value: string; kind: 'digits' | 'mixed' } | null = { value: ACCOUNT, kind: 'digits' }): Run {
  const keys: string[] = [];
  const clips: unknown[] = [];
  const logs: string[] = [];
  const events: unknown[] = [];
  const records: unknown[] = [];
  const merges: unknown[] = [];
  const asks: ModelAsk[] = [];
  let heard: ((text: string, confidence: number) => void) | null = null;
  const control: CallControl = {
    createCall: async () => ({ ok: true, sid: `CA${'1'.repeat(32)}` }),
    pressKeys: async (_callId, k) => {
      keys.push(k);
    },
    playClip: async (_callId, _id, clip) => {
      clips.push(clip);
    },
    stopStream: async () => undefined,
    dialBrowser: async () => undefined,
    dropUserLeg: async () => false,
    listenAgain: async () => undefined,
    waitAgain: async () => undefined,
    dialPhone: async () => undefined,
    hangUp: async () => undefined,
  };
  const logger = createLogger((line) => logs.push(line));
  const runner = new CallRunner({
    ctx: { assistantNumber: ASSISTANT, allowList: (id) => (id === 'demo-helpline' ? DEMO_NUMBER : null) },
    control,
    stt: {
      open: (_callId, onCommit) => {
        heard = onCommit;
        return { send: () => undefined, commit: () => undefined, close: () => undefined };
      },
    },
    models: {
      ask: async (_model, ask) => {
        asks.push(ask);
        if (ask.purpose === 'goal') return { answer: { purpose: 'goal', goalLabel: 'billing' }, usage: null };
        if (ask.purpose === 'menu') {
          const choice = choices.shift() ?? { kind: 'wait' };
          return { answer: { purpose: 'menu', choice, reason: 'The menu asked for it.', prompt: null, goalLabel: 'billing' }, usage: null };
        }
        if (ask.purpose === 'summary') return { answer: { purpose: 'summary', text: 'The call ended.' }, usage: null };
        return { answer: null, usage: null };
      },
    },
    store: {
      get: () => null,
      merge: (key, path) => {
        merges.push({ key, path });
        return { ok: true, tree: null } as never;
      },
    },
    records: { write: (record) => records.push(record) },
    events: { deliver: (_anon, event) => events.push(event) },
    logger,
    clock: { now: Date.now },
  });
  return {
    runner,
    keys,
    clips,
    logs,
    events,
    records,
    merges,
    asks,
    async hear(text: string) {
      heard?.(text, 0.9);
      await tick();
      await tick();
    },
  };
}

async function placed(r: Run, account: { value: string; kind: 'digits' | 'mixed' } | null = { value: ACCOUNT, kind: 'digits' }): Promise<void> {
  expect(r.runner.start({ callId: 'call-1', anonId: ANON, companyId: 'demo-helpline', reason: 'I was charged twice', accountNumber: account }).ok).toBe(true);
  await tick();
  r.runner.callStatus('call-1', 'in-progress');
  r.runner.streamStarted('call-1');
  // Open the STT session: one Frame of speech.
  r.runner.media('call-1', Buffer.alloc(160, 0x10).toString('base64'));
  await tick();
}

// Everything the call wrote down, as one string.
function written(r: Run): string {
  return JSON.stringify([r.logs, r.events, r.records, r.merges, r.asks]);
}

const spacedOut = (value: string) => [value, [...value].join(' '), [...value].join('-'), [...value].join(', ')];

describe('the Account_Number never leaves the call', () => {
  it('keys it with the pound key when the menu asks for the account number, and nothing else ever holds it', async () => {
    const r = run([{ kind: 'account', how: 'key', suffix: '#' }]);
    await placed(r);
    await r.hear('Please enter your account number followed by the pound key.');
    expect(r.keys).toEqual([`${ACCOUNT}#`]);
    // A menu that reads it back is masked before the engine sees it.
    await r.hear('You entered 4 4 7 1 2 2 9 0. Thank you.');
    r.runner.endByUser('call-1', ANON);
    await tick();
    await tick();
    expect(r.records.length).toBe(1);
    expect(r.runner.holdsAccountNumber('call-1')).toBe(false);
    for (const form of spacedOut(ACCOUNT)) expect(written(r)).not.toContain(form);
    expect(written(r)).toContain('[account number]');
    // The menu ask knew one was given, never what it was.
    const menuAsk = r.asks.find((a) => a.purpose === 'menu');
    expect(menuAsk).toMatchObject({ purpose: 'menu', account: 'digits' });
  });

  it('never keys it for a menu that did not ask for an account number, or that asks for a card number or PIN', async () => {
    for (const prompt of [
      'For billing and refunds, press two.',
      'Please enter your card number followed by the pound key.',
      'Please enter your account PIN.',
    ]) {
      const r = run([{ kind: 'account', how: 'key', suffix: '#' }]);
      await placed(r);
      await r.hear(prompt);
      expect(r.keys, prompt).toEqual([]);
      for (const form of spacedOut(ACCOUNT)) expect(written(r), prompt).not.toContain(form);
    }
  });

  it('says one with letters one character at a time, and never keys it', async () => {
    const r = run(
      [
        { kind: 'account', how: 'key', suffix: '' },
        { kind: 'account', how: 'say', suffix: '' },
      ],
      { value: 'AB4471', kind: 'mixed' },
    );
    await placed(r, { value: 'AB4471', kind: 'mixed' });
    await r.hear('Please say your customer reference number.');
    expect(r.keys).toEqual([]);
    await r.hear('Please say your customer reference number.');
    expect(r.clips).toContainEqual({ name: 'account', text: 'A, B, 4, 4, 7, 1' });
    for (const form of spacedOut('AB4471')) expect(written(r)).not.toContain(form);
  });

  it('does nothing with an account choice when the caller gave no number', async () => {
    const r = run([{ kind: 'account', how: 'key', suffix: '#' }], null);
    await placed(r, null);
    await r.hear('Please enter your account number followed by the pound key.');
    expect(r.keys).toEqual([]);
    expect(r.asks.find((a) => a.purpose === 'menu')).toMatchObject({ account: 'none' });
  });
});

describe('the menu ask about an Account_Number', () => {
  it('tells the model only that one was given, and reads its account answer', async () => {
    const { anthropicModels } = await import('../../src/providers/anthropic.ts');
    const seen: { system?: unknown; messages?: unknown }[] = [];
    const models = anthropicModels('test-key', async (request) => {
      seen.push(request as never);
      return {
        content: [{ type: 'text', text: '{"action":"account","how":"key","suffix":"#","reason":"The menu asks for the account number.","prompt":"","goalLabel":"billing"}' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 10 },
      };
    });
    const reply = await models.ask('fast', {
      purpose: 'menu',
      reason: 'I was charged twice',
      goalLabel: 'billing',
      path: null,
      heard: 'Please enter your account number followed by the pound key.',
      account: 'digits',
    });
    expect(reply.answer).toMatchObject({ purpose: 'menu', choice: { kind: 'account', how: 'key', suffix: '#' } });
    const sent = JSON.stringify(seen);
    expect(sent).toContain('Account or reference number: the caller gave one');
    expect(sent).not.toMatch(/\d{6,}/);
  });
});
