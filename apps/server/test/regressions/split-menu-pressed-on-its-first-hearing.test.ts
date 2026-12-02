// Regression, from the AWS server's first live call and the phone checkpoint
// calls of 1 Dec 2026 (docs/runs.md): speech-to-text committed the demo
// helpline's main menu as two Segments split mid-sentence, the first ending
// "... flickering lights, press one for" and the second starting "Billing and
// refunds, press two". The engine sent both to the Fast_Model as one run-on
// string, which reads "press one for Billing and refunds, press two", and the
// model waited every time, so no key was pressed until the menu repeated some
// 17 s later. Run against the real model on that text: the old ask waited 6
// times out of 6 (and once, given the run-on text another way, pressed 1); the
// ask below pressed 2 nine times out of 9, and still waited on the first
// Segment alone 9 times out of 9, keyed the whole menu and the billing menu,
// queued on "please hold" and refused a card number, 3 times out of 3 each.
import { DEMO_BILLING_MENU, DEMO_MAIN_MENU } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import type { Effect, ModelAnswer, ModelAsk } from '../../src/calls/state.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');

// The two Segments the live calls heard for the main menu's first reading.
const FIRST_PIECE =
  'Cobweb Lane Power and Light is a fictional company, and this line is a demo. Thank you for calling Cobweb Lane Power and Light. ' +
  'We keep the lights on even after midnight. To report a power cut or flickering lights, press one for';
const SECOND_PIECE = 'Billing and refunds, press two. If your meter is moving on its own, press three';

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];

  feed(input: Parameters<EngineDriver['feed']>[0]): void {
    this.fx.push(...this.d.feed(input));
  }

  later(ms: number): number {
    this.d.now += ms;
    return this.d.now;
  }

  answer(answer: ModelAnswer): void {
    const ask = this.d.state.calls[this.id]?.ask;
    if (ask === null || ask === undefined) throw new Error('no ask out');
    this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: { model: 'fast', inputTokens: 200, outputTokens: 20 } });
  }

  segment(text: string, ms = 2_000): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < 700; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }

  menuAsks(): Extract<ModelAsk, { purpose: 'menu' }>[] {
    return this.fx.flatMap((e) => (e.kind === 'askModel' && e.ask.purpose === 'menu' ? [e.ask] : []));
  }

  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'demo-helpline', reason: 'I was charged twice and need a refund', tree: null });
    this.answer({ purpose: 'goal', goalLabel: 'billing' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }
}

function capture(seen: MessageRequest[]): CreateMessage {
  return async (request) => {
    seen.push(request);
    return { content: [{ type: 'text', text: '{"action":"listen","reason":"Still reading.","prompt":"","goalLabel":"billing"}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
  };
}

describe('a menu heard in two Segments split mid-sentence', () => {
  it('asks about the second Segment with both pieces, each on its own', () => {
    const call = new Call();
    call.answered();
    call.segment(FIRST_PIECE, 12_000);
    call.answer({ purpose: 'menu', choice: { kind: 'listen' }, reason: 'Still reading.', prompt: null, goalLabel: null });
    call.segment(SECOND_PIECE, 5_000);
    const [first, second] = call.menuAsks();
    expect(first?.pieces).toEqual([FIRST_PIECE]);
    expect(second?.pieces).toEqual([FIRST_PIECE, SECOND_PIECE]);
    // The run-on text is still kept for the menu_heard event and the map.
    expect(second?.heard).toBe(`${FIRST_PIECE} ${SECOND_PIECE}`);
  });

  it('starts the pieces again after an Action', () => {
    const call = new Call();
    call.answered();
    call.segment(DEMO_MAIN_MENU.prompt, 12_000);
    call.answer({ purpose: 'menu', choice: { kind: 'key', keys: '2' }, reason: '2 is billing.', prompt: null, goalLabel: null });
    // The next menu (the main menu's own words again are that menu, already answered: never asked about).
    call.segment(DEMO_BILLING_MENU.prompt, 5_000);
    expect(call.menuAsks().at(-1)?.pieces).toEqual([DEMO_BILLING_MENU.prompt]);
  });

  it('shows the model each piece on its own line, and says a piece can end in the wrong place', async () => {
    const seen: MessageRequest[] = [];
    await anthropicModels('test-key', capture(seen)).ask('fast', {
      purpose: 'menu',
      reason: 'I was charged twice and need a refund',
      goalLabel: 'billing',
      path: null,
      heard: `${FIRST_PIECE} ${SECOND_PIECE}`,
      pieces: [FIRST_PIECE, SECOND_PIECE],
    });
    const user = String(seen[0]?.messages[0]?.content ?? '');
    expect(user).toContain(`\n- ${JSON.stringify(FIRST_PIECE)}\n- ${JSON.stringify(SECOND_PIECE)}`);
    expect(user).not.toContain(JSON.stringify(`${FIRST_PIECE} ${SECOND_PIECE}`));
    expect(seen[0]?.system).toContain('may belong to the start of the next one');
    expect(seen[0]?.system).toContain('you do not need the menu to finish or repeat');
  });
});
