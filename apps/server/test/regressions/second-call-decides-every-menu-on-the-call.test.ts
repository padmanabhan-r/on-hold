// Regression, from the owner (2 Dec 2026): "It cannot just press based on the
// previous interaction." A later call to a company was dialled with the keys
// an earlier call had pressed, sent blind at the create-call, and drawn on
// the map before anything was heard. Now every call is placed with no keys,
// and presses nothing until it hears a menu on this call and decides on it.
// The real reducer and runner; Twilio, STT and the models are fakes at the
// providers/ boundary.
import { DEMO_BILLING_MENU, DEMO_MAIN_MENU, type CallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { CallRunner } from '../../src/calls/runner.ts';
import type { MenuChoice } from '../../src/calls/state.ts';
import { createLogger } from '../../src/log.ts';
import type { CallControl, CreateCallRequest } from '../../src/providers/ports.ts';

const ASSISTANT = ['+1', '415', '555', '0100'].join('');
const DEMO_NUMBER = ['+1', '415', '555', '0199'].join('');
const ANON = 'c'.repeat(32);
const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setUp() {
  const creates: CreateCallRequest[] = [];
  const keys: string[] = [];
  const events: CallEvent[] = [];
  const choices: MenuChoice[] = [];
  let heard: ((text: string, confidence: number) => void) | null = null;
  const control: CallControl = {
    createCall: async (request) => {
      creates.push(request);
      return { ok: true, sid: `CA${String(creates.length).repeat(32)}` };
    },
    pressKeys: async (_callId, k) => {
      keys.push(k);
    },
    playClip: async () => undefined,
    stopStream: async () => undefined,
    dialBrowser: async () => undefined,
    dropUserLeg: async () => false,
    listenAgain: async () => undefined,
    waitAgain: async () => undefined,
    dialPhone: async () => undefined,
    hangUp: async () => undefined,
  };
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
        if (ask.purpose === 'goal') return { answer: { purpose: 'goal', goalLabel: 'refunds' }, usage: null };
        if (ask.purpose === 'menu') {
          const choice = choices.shift() ?? { kind: 'wait' };
          return { answer: { purpose: 'menu', choice, reason: 'The option for a refund.', prompt: null, goalLabel: 'refunds' }, usage: null };
        }
        if (ask.purpose === 'summary') return { answer: { purpose: 'summary', text: 'The call ended.' }, usage: null };
        return { answer: null, usage: null };
      },
    },
    records: { write: () => undefined },
    events: { deliver: (_anon, event) => events.push(event) },
    logger: createLogger(() => undefined),
    clock: { now: Date.now },
  });

  async function answered(callId: string): Promise<void> {
    expect(runner.start({ callId, anonId: ANON, companyId: 'demo-helpline', reason: 'I was charged twice and need a refund' }).ok).toBe(true);
    await tick();
    runner.callStatus(callId, 'in-progress');
    runner.streamStarted(callId);
    runner.media(callId, LOUD); // opens the STT session
    await tick();
  }

  async function hear(text: string): Promise<void> {
    heard?.(text, 0.9);
    await tick();
    await tick();
  }

  return { runner, creates, keys, events, choices, answered, hear };
}

describe('a second call to the same company', () => {
  it('presses nothing before it hears a menu, and decides each menu on the call', async () => {
    const t = setUp();
    // The first call works the menu: 2, then 1.
    t.choices.push({ kind: 'key', keys: '2' }, { kind: 'key', keys: '1' });
    await t.answered('call-1');
    await t.hear(DEMO_MAIN_MENU.prompt);
    await t.hear(DEMO_BILLING_MENU.prompt);
    expect(t.keys).toEqual(['2', '1']);
    t.runner.endByUser('call-1', ANON);
    await tick();
    await tick();

    // The second call: placed with no keys, and nothing pressed or drawn at the answer.
    await t.answered('call-2');
    expect(t.creates).toHaveLength(2);
    expect(Object.keys(t.creates[1] ?? {}).sort()).toEqual(['callId', 'from', 'timeLimit', 'to']);
    expect(t.keys).toEqual(['2', '1']);
    const second = () => t.events.filter((e) => e.callId === 'call-2').map((e) => e.type);
    expect(second()).not.toContain('key_pressed');
    expect(second()).not.toContain('menu_heard');
    expect(t.runner.engineState.calls['call-2']?.steps).toEqual([]);

    // It hears the menu, and only then presses the key it chose for this call.
    t.choices.push({ kind: 'key', keys: '2' });
    await t.hear(DEMO_MAIN_MENU.prompt);
    expect(t.keys).toEqual(['2', '1', '2']);
    const types = second();
    expect(types.indexOf('menu_heard')).toBeGreaterThan(-1);
    expect(types.indexOf('key_pressed')).toBeGreaterThan(types.indexOf('menu_heard'));
  });
});
