// Regression, from the owner's third Air India call (2 Dec 2026): 3 for
// international and 2 for baggage went out on time, then the line asked for a
// thirteen-digit ticket number the caller didn't have ("I haven't booked a
// ticket yet"). The model reached for a key twice; both were refused as keys the
// menu didn't offer, nothing was pressed, and Air India said "no response" and
// hung up. Now 0, once, goes through when the line asks for a number the caller
// didn't give; the prompt prefers a path that needs no booking, and asks for a
// person rather than waiting through a number it can't give.
import { describe, expect, it } from 'vitest';
import type { EngineContext, Effect, ModelAnswer } from '../../src/calls/state.ts';
import { anthropicModels, type CreateMessage, type MessageRequest } from '../../src/providers/anthropic.ts';
import { EngineDriver } from '../support/engine-driver.ts';

const LOUD = Buffer.alloc(160, 0x10).toString('base64');
const QUIET = Buffer.alloc(160, 0xff).toString('base64');
const REASON = "I'm planning a trip from New York to Delhi and want to know the extra baggage allowance and fees. I haven't booked a ticket yet.";
const MAIN = 'If you are a first class and business class passenger, please press one. For domestic travel inquiries or assistance please press two. For international travel inquiries or assistance, please press three.';
const BAGGAGE = 'To inquire about booking, please press one. For baggage-related information, press two. For refunds, press three. For check-in assistance, press four.';
const TICKET = 'Please enter your thirteen-digit ticket number.';

const menu = (choice: Extract<ModelAnswer, { purpose: 'menu' }>['choice']): ModelAnswer => ({ purpose: 'menu', choice, reason: 'A turn.', prompt: null, goalLabel: null });

class Call {
  readonly d = new EngineDriver();
  readonly id = 'call-1';
  fx: Effect[] = [];
  constructor() {
    const ctx: EngineContext = { ...this.d.ctx, voiceAgent: false };
    Object.defineProperty(this.d, 'ctx', { value: ctx });
  }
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
    this.feed({ kind: 'modelAnswer', nowMs: this.later(400), callId: this.id, askId: ask.askId, answer, usage: null });
  }
  segment(text: string, ms = 2_000): void {
    for (let t = 0; t < ms; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: LOUD, silent: false });
    for (let t = 0; t < 700; t += 20) this.feed({ kind: 'frame', nowMs: this.later(20), callId: this.id, ulaw: QUIET, silent: true });
    this.feed({ kind: 'sttCommitted', nowMs: this.later(300), callId: this.id, text, confidence: 0.9 });
  }
  answered(): void {
    this.feed({ kind: 'start', nowMs: this.later(0), callId: this.id, anonId: 'anon-a', companyId: 'company-a', reason: REASON });
    this.answer({ purpose: 'goal', goalLabel: 'baggage' });
    this.feed({ kind: 'created', nowMs: this.later(300), callId: this.id });
    this.feed({ kind: 'callStatus', nowMs: this.later(2_000), callId: this.id, status: 'in-progress' });
    this.feed({ kind: 'streamStart', nowMs: this.later(100), callId: this.id });
  }
  keys(): string[] {
    return this.fx.flatMap((e) => (e.kind === 'keyUpdate' ? [e.keys] : []));
  }
}

function toTheTicketQuestion(): Call {
  const call = new Call();
  call.answered();
  call.segment(MAIN, 3_000);
  call.answer(menu({ kind: 'key', keys: '3' }));
  call.segment(BAGGAGE, 3_000);
  call.answer(menu({ kind: 'key', keys: '2' }));
  call.segment(TICKET, 2_000);
  return call;
}

describe('asked for a ticket number the caller does not have (Air India, third call)', () => {
  it('presses 0 once for a person, though the line never offered it', () => {
    const call = toTheTicketQuestion();
    call.answer(menu({ kind: 'key', keys: '0' }));
    expect(call.keys()).toEqual(['3', '2', '0']);
  });

  it('presses 0 only once a call, and still refuses any other key the line did not offer', () => {
    const call = toTheTicketQuestion();
    call.answer(menu({ kind: 'key', keys: '9' }));
    expect(call.keys()).toEqual(['3', '2']);
    call.segment(TICKET, 2_000);
    call.answer(menu({ kind: 'key', keys: '0' }));
    call.segment(TICKET, 2_000);
    call.answer(menu({ kind: 'key', keys: '0' }));
    expect(call.keys()).toEqual(['3', '2', '0']);
  });

  it('still presses an option the line names in the same breath as the number', () => {
    const call = new Call();
    call.answered();
    call.segment('To check your PNR status, enter your PNR number. For a new booking, press one.', 3_000);
    call.answer(menu({ kind: 'key', keys: '1' }));
    expect(call.keys()).toEqual(['1']);
  });

  it('asks again at once when a key is refused, saying which keys the line offers now (fourth Air India call)', () => {
    const call = new Call();
    call.answered();
    call.segment(MAIN, 3_000);
    call.answer(menu({ kind: 'key', keys: '3' }));
    call.segment(BAGGAGE, 3_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    call.segment('For any other queries, press six. Please enter your 13-digit ticket number followed by hash.', 2_000);
    // The model reached back to the booking option of the menu before.
    call.answer(menu({ kind: 'key', keys: '1' }));
    const asked = call.fx.filter((e) => e.kind === 'askModel').at(-1);
    expect(asked?.kind === 'askModel' && asked.ask.purpose === 'menu' ? asked.ask.refused : null).toEqual({ key: '1', offered: ['6'] });
    call.answer(menu({ kind: 'key', keys: '6' }));
    expect(call.keys()).toEqual(['3', '2', '6']);
  });

  it('names a menu by the option chosen from the whole menu heard, though the step keeps a shorter copy', () => {
    const call = new Call();
    call.answered();
    call.segment(MAIN, 3_000);
    // The model copies only the menu's first sentence as the prompt it answers.
    call.answer({ purpose: 'menu', choice: { kind: 'key', keys: '3' }, reason: 'International.', prompt: 'If you are a first class and business class passenger, please press one.', goalLabel: null });
    call.segment(BAGGAGE, 3_000);
    call.answer(menu({ kind: 'key', keys: '2' }));
    const vias = call.fx.flatMap((e) => (e.kind === 'labelStep' ? [e.via] : []));
    expect(vias).toEqual([null, 'International travel inquiries or assistance']);
  });

  it('tells the model to prefer a path that needs no booking, and never to wait through a number it cannot give', async () => {
    const sent: MessageRequest[] = [];
    const create: CreateMessage = (request) => {
      sent.push(request);
      return Promise.resolve({ content: [{ type: 'text', text: '{"reason": "x", "action": "listen"}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
    };
    await anthropicModels('test-key', create).ask('fast', { purpose: 'menu', reason: REASON, goalLabel: 'baggage', path: null, heard: TICKET, pieces: [TICKET] });
    const system = sent[0]?.system ?? '';
    expect(system).toMatch(/booking \(or other queries\) over baggage information/);
    // A question, not a task: other queries or an agent over self-service steps (fifth Air India call).
    expect(system).toMatch(/question rather than a task/);
    expect(system).toMatch(/any other queries/);
    // And a short checklist, read last on every menu ask (seventh Air India call).
    const user = sent[0]?.messages[0]?.content ?? '';
    expect(user).toMatch(/Before you answer: \(1\)/);
    expect(user).toMatch(/never choose an option to make a new booking/);
    expect(system).toMatch(/press "0" once/);
    expect(system).toMatch(/never "wait" through it/);
  });
});

describe('general inquiries, then the queue with music and no words (sixth Air India call)', () => {
  const OTHER = 'To hear this information again, press zero. For rescheduling, press one. For booking cancellation, press two. For general inquiries, press five.';
  function toTheQueue(): Call {
    const call = new Call();
    call.answered();
    call.segment(MAIN, 3_000);
    call.answer(menu({ kind: 'key', keys: '3' }));
    call.segment(`${BAGGAGE} For any other queries, press six.`, 3_000);
    call.answer(menu({ kind: 'key', keys: '6' }));
    call.segment(OTHER, 3_000);
    call.answer(menu({ kind: 'key', keys: '5' }));
    call.segment('This call may be recorded for training and quality purposes.', 2_000);
    return call;
  }

  it('presses nothing on a notice that offers no option, once the last menu has its key', () => {
    const call = toTheQueue();
    call.answer(menu({ kind: 'key', keys: '5' }));
    expect(call.keys()).toEqual(['3', '6', '5']);
  });

  it('goes on hold after 20 seconds of sound with no words', () => {
    const call = toTheQueue();
    call.answer(menu({ kind: 'wait' }));
    const onHold = () => call.fx.some((e) => e.kind === 'emit' && e.event.type === 'on_hold');
    for (let t = 0; t < 15_000; t += 20) call.feed({ kind: 'frame', nowMs: call.later(20), callId: call.id, ulaw: LOUD, silent: false });
    expect(onHold()).toBe(false);
    for (let t = 0; t < 8_000; t += 20) call.feed({ kind: 'frame', nowMs: call.later(20), callId: call.id, ulaw: LOUD, silent: false });
    expect(onHold()).toBe(true);
    expect(call.d.state.calls[call.id]?.phase).toBe('hold');
  });
});

describe('a person who gives their name (eighth Air India call)', () => {
  it('is taken as a person even when the model would talk to her as a voice assistant', () => {
    const call = new Call();
    call.answered();
    call.segment(MAIN, 3_000);
    call.answer(menu({ kind: 'key', keys: '3' }));
    call.segment('This call may be recorded for training and quality purposes.', 2_000);
    call.answer(menu({ kind: 'wait' }));
    call.segment('Welcome to Air India. My name is Nidhi. How may I assist you?', 3_000);
    call.answer(menu({ kind: 'speech', phrase: 'I have a question about baggage.' }));
    const types = call.fx.flatMap((e) => (e.kind === 'emit' ? [e.event.type] : []));
    expect(types).toContain('person_detected');
    expect(types).not.toContain('speech_said');
  });

  it('is not taken for a person when the line says it is a virtual assistant, or only names the company', () => {
    for (const text of ["Hi, my name is Ava, Air India's virtual assistant. How can I help?", 'Welcome. This is Air India customer care. How may I help you?']) {
      const call = new Call();
      call.answered();
      call.segment(text, 3_000);
      call.answer(menu({ kind: 'speech', phrase: 'A question about baggage.' }));
      const types = call.fx.flatMap((e) => (e.kind === 'emit' ? [e.event.type] : []));
      expect(types, text).not.toContain('person_detected');
    }
  });
});

