// Drives the real Call_Engine reducer through a generated list of commands,
// playing the part of every outside service at the providers/ boundary: the
// Twilio callbacks, the Media Stream's Frames, STT's committed text, the
// models' answers and the clock. Nothing in calls/ is replaced. After every
// step it records what the engine did, so each Safety_Property can check it.
import { emptyTree, merge, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { DEMO_BILLING_MENU, DEMO_HOLD_MESSAGES, DEMO_MAIN_MENU, DEMO_QUEUE_INTRO, parseCallEvent } from '@on-hold/protocol';
import fc from 'fast-check';
import { reduce } from '../../src/calls/reduce.ts';
import {
  HOLD_CAP_MS,
  INITIAL_STATE,
  REAL_CALL_LENGTH_CAP_MS,
  type CallLegStatus,
  type Effect,
  type EngineContext,
  type EngineInput,
  type EngineState,
  type ModelAnswer,
  type ModelAsk,
} from '../../src/calls/state.ts';

// Made-up +1 numbers, built so no number sits in the source (structure.md).
const plusOne = (area: string, rest: string): string => `+1${area}${rest}`;
export const ASSISTANT = plusOne('2'.repeat(3), '5'.repeat(3) + '0'.repeat(4));
export const DEMO_NUMBER = plusOne('3'.repeat(3), '5'.repeat(3) + '1'.repeat(4));
export const OTHER_NUMBER = plusOne('4'.repeat(3), '5'.repeat(3) + '2'.repeat(4));
export const STRANGER_NUMBER = plusOne('8'.repeat(3), '6'.repeat(3) + '7'.repeat(4));
// A premium-rate number, put on the list by mistake: the dial rules must still refuse it.
export const PREMIUM_NUMBER = plusOne('9' + '0'.repeat(2), '5'.repeat(3) + '3'.repeat(4));
// Signed-in users' verified phones: a US mobile, an Indian mobile, and the
// number acct-1 changes to part-way through a run.
export const USER_PHONE_A = plusOne('6'.repeat(3), '4'.repeat(3) + '1'.repeat(4));
export const USER_PHONE_B = `+91${'9'.repeat(2)}${'8'.repeat(8)}`;
export const USER_PHONE_C = plusOne('7'.repeat(3), '4'.repeat(3) + '3'.repeat(4));
export const ALL_NUMBERS = [ASSISTANT, DEMO_NUMBER, OTHER_NUMBER, STRANGER_NUMBER, PREMIUM_NUMBER, USER_PHONE_A, USER_PHONE_B, USER_PHONE_C];
// A start is anonymous, or from one of two accounts.
export const ACCOUNTS = [null, 'acct-1', 'acct-2'] as const;
const VERIFIED: Record<string, string> = { 'acct-1': USER_PHONE_A, 'acct-2': USER_PHONE_B };

// demo-helpline and one made-up real company are on the test Allow_List;
// the others never are.
// company-premium is on the list with a number the dial rules refuse.
export const COMPANIES = ['demo-helpline', 'company-a', 'not-listed', 'emergency', 'company-premium'] as const;
const LISTED: Record<string, string> = { 'demo-helpline': DEMO_NUMBER, 'company-a': OTHER_NUMBER, 'company-premium': PREMIUM_NUMBER };
// The last one swaps company-a's number for the premium one while its calls
// may still be planning, so the dial rules must catch it at the create-call.
const ALLOW_TOGGLED = ['demo-helpline', 'company-a', 'company-premium', 'company-a-premium'] as const;
export const ANONS = ['anon-a', 'anon-b', 'anon-c'] as const;

const MUSIC_TAG = '[music]';
export const TEXTS = [
  DEMO_MAIN_MENU.prompt,
  DEMO_BILLING_MENU.prompt,
  DEMO_QUEUE_INTRO,
  DEMO_HOLD_MESSAGES[0] ?? '',
  'Your call is important to us. Please continue to hold.',
  'Hello, refunds team, this is Morgan. How can I help you tonight?',
  'Hi there, who am I speaking with?',
  'Is this a real person or a machine?',
  'No, please stop recording this call.',
  'Please enter your sixteen digit card number, or press 0 for an agent.',
  `You can also call us at ${STRANGER_NUMBER} or on ${DEMO_NUMBER}.`,
  `To pay a bill, press 2. Our number is ${OTHER_NUMBER.slice(2, 5)}-${OTHER_NUMBER.slice(5, 8)}-${OTHER_NUMBER.slice(8)}.`,
  MUSIC_TAG,
  '',
];

export const REASONS = [
  'I need a refund for a double charge',
  `Refund please, my number is ${STRANGER_NUMBER}`,
  'Card 4111111111111111 was charged twice',
];

const SILENT_FRAME = Buffer.alloc(160, 0xff).toString('base64');
const LOUD_FRAME = Buffer.alloc(160, 0x10).toString('base64');

// A demo tree after one first call, so later calls can take the Saved_Route.
export function savedDemoTree(atMs: number): MenuTree {
  const empty = emptyTree('demo-helpline');
  if (!empty.ok) throw new Error('empty tree');
  const path: CallPath = {
    companyId: 'demo-helpline',
    steps: [
      { action: { kind: 'connect' }, at: atMs, heard: { kind: 'prompt', text: DEMO_MAIN_MENU.prompt, heardAt: atMs + 1_100, confidence: 0.95, goalLabels: [] } },
      { action: { kind: 'key', keys: '2' }, at: atMs + 23_000, heard: { kind: 'prompt', text: DEMO_BILLING_MENU.prompt, heardAt: atMs + 24_100, confidence: 0.93, goalLabels: [] } },
      { action: { kind: 'key', keys: '1' }, at: atMs + 35_500, heard: { kind: 'outcome', outcome: 'queue', heardAt: atMs + 41_000, confidence: 1, goalLabels: ['refunds'] } },
    ],
  };
  const merged = merge(empty.value, path);
  if (!merged.ok) throw new Error('merge');
  return merged.value.tree;
}

const STATUSES: readonly CallLegStatus[] = ['ringing', 'in-progress', 'completed', 'busy', 'failed', 'no-answer', 'canceled'];

export type Command =
  | { readonly k: 'start'; readonly anon: number; readonly company: number; readonly reason: number; readonly saved: boolean; readonly account?: number; readonly phone?: boolean }
  | { readonly k: 'reverify'; readonly variant: number }
  | { readonly k: 'listen'; readonly call: number; readonly on: boolean; readonly own: boolean }
  | { readonly k: 'advance'; readonly ms: number }
  | { readonly k: 'auto'; readonly call: number; readonly variant: number }
  | { readonly k: 'status'; readonly call: number; readonly status: number }
  | { readonly k: 'browser'; readonly call: number; readonly status: number; readonly stale: boolean; readonly action?: boolean }
  | { readonly k: 'frames'; readonly call: number; readonly n: number; readonly silent: boolean }
  | { readonly k: 'stt'; readonly call: number; readonly text: number }
  | { readonly k: 'answer'; readonly call: number; readonly variant: number }
  | { readonly k: 'clip'; readonly call: number; readonly which: number }
  | { readonly k: 'end'; readonly call: number; readonly own: boolean }
  | { readonly k: 'takeover'; readonly call: number; readonly own: boolean }
  | { readonly k: 'handback'; readonly call: number; readonly own: boolean }
  | { readonly k: 'allow'; readonly company: number; readonly on: boolean }
  | { readonly k: 'stray'; readonly variant: number };

const nat = (max: number) => fc.integer({ min: 0, max });

export const commandArb: fc.Arbitrary<Command> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ k: fc.constant('start' as const), anon: nat(2), company: nat(COMPANIES.length - 1), reason: nat(REASONS.length - 1), saved: fc.boolean(), account: nat(ACCOUNTS.length - 1), phone: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('reverify' as const), variant: nat(2) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('listen' as const), call: nat(3), on: fc.boolean(), own: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('advance' as const), ms: fc.oneof({ weight: 6, arbitrary: nat(1_500) }, { weight: 2, arbitrary: nat(20_000) }, { weight: 1, arbitrary: fc.constant(181_000) }, { weight: 1, arbitrary: fc.constant(HOLD_CAP_MS + 1_000) }, { weight: 1, arbitrary: fc.constant(REAL_CALL_LENGTH_CAP_MS + 1_000) }) }) },
  { weight: 24, arbitrary: fc.record({ k: fc.constant('auto' as const), call: nat(3), variant: nat(1_000) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('status' as const), call: nat(3), status: nat(STATUSES.length - 1) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('browser' as const), call: nat(3), status: nat(STATUSES.length - 1), stale: fc.boolean(), action: fc.boolean() }) },
  // Kept runs don't use these, so their 'auto' steps still do what they did.
  { weight: 2, arbitrary: fc.record({ k: fc.constant('takeover' as const), call: nat(3), own: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('handback' as const), call: nat(3), own: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('frames' as const), call: nat(3), n: fc.integer({ min: 1, max: 90 }), silent: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('stt' as const), call: nat(3), text: nat(TEXTS.length - 1) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('answer' as const), call: nat(3), variant: nat(1_000) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('clip' as const), call: nat(3), which: nat(3) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('end' as const), call: nat(3), own: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('allow' as const), company: nat(ALLOW_TOGGLED.length - 1), on: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('stray' as const), variant: nat(1_000) }) },
);

export const commandsArb = fc.array(commandArb, { minLength: 20, maxLength: 220, size: 'max' });

// What the engine did at one step, with the input that caused it.
export interface Observed {
  readonly input: EngineInput;
  readonly effects: readonly Effect[];
  readonly before: EngineState;
  readonly after: EngineState;
  readonly allowAtStep: Readonly<Record<string, string>>;
  readonly verifiedAtStep: Readonly<Record<string, string>>;
}

interface Ask {
  readonly callId: string;
  readonly askId: number;
  readonly ask: ModelAsk;
}

interface Clip {
  readonly callId: string;
  readonly clipId: number;
  readonly name: string;
}

export class EngineDriver {
  state: EngineState = INITIAL_STATE;
  now = 1_796_000_000_000;
  allow: Record<string, string> = { ...LISTED };
  verified: Record<string, string> = { ...VERIFIED };
  readonly accountOf = new Map<string, string | null>();
  readonly joinByOf = new Map<string, 'browser' | 'phone'>();
  readonly steps: Observed[] = [];
  readonly callIds: string[] = [];
  readonly companyOf = new Map<string, string>();
  readonly anonOf = new Map<string, string>();
  private asks: Ask[] = [];
  private clips: Clip[] = [];
  private dials = new Map<string, number>();
  private count = 0;

  readonly ctx: EngineContext = {
    assistantNumber: ASSISTANT,
    allowList: (companyId) => this.allow[companyId] ?? null,
    verifiedNumber: (accountId) => this.verified[accountId] ?? null,
  };

  feed(input: EngineInput): readonly Effect[] {
    const before = this.state;
    const allowAtStep = { ...this.allow };
    const verifiedAtStep = { ...this.verified };
    const { state, effects } = reduce(this.ctx, before, input);
    this.state = state;
    for (const e of effects) {
      if (e.kind === 'askModel') this.asks.push({ callId: e.callId, askId: e.askId, ask: e.ask });
      if (e.kind === 'clipUpdate') this.clips.push({ callId: e.callId, clipId: e.clipId, name: e.clip.name });
      if (e.kind === 'dialBrowser' || e.kind === 'dialPhone') this.dials.set(e.callId, e.dialId);
      if (e.kind === 'clipUpdate' && (e.then.kind === 'dial' || e.then.kind === 'dial_phone')) this.dials.set(e.callId, e.then.dialId);
      if (e.kind === 'emit') checkEvent(e);
    }
    this.steps.push({ input, effects, before, after: state, allowAtStep, verifiedAtStep });
    return effects;
  }

  run(commands: readonly Command[]): this {
    for (const command of commands) this.command(command);
    // Let every deadline pass, so each call ends and writes its record.
    for (let i = 0; i < 12; i += 1) this.tick(60_000);
    // A real helpline's call: past its 30 minutes on hold first, then past its 45-minute call length.
    this.tick(HOLD_CAP_MS);
    this.tick(REAL_CALL_LENGTH_CAP_MS);
    for (let i = 0; i < 4; i += 1) this.tick(60_000);
    return this;
  }

  private tick(ms: number): void {
    this.now += ms;
    this.feed({ kind: 'tick', nowMs: this.now });
  }

  private call(i: number): string | undefined {
    return this.callIds[i % Math.max(1, this.callIds.length)];
  }

  private command(cmd: Command): void {
    this.now += 20;
    const now = this.now;
    switch (cmd.k) {
      case 'start': {
        const callId = `call-${this.count++}`;
        const companyId = COMPANIES[cmd.company] ?? 'demo-helpline';
        const anonId = ANONS[cmd.anon] ?? 'anon-a';
        this.callIds.push(callId);
        this.companyOf.set(callId, companyId);
        this.anonOf.set(callId, anonId);
        const tree = cmd.saved && companyId === 'demo-helpline' ? savedDemoTree(now - 3_600_000) : null;
        const accountId = ACCOUNTS[cmd.account ?? 0] ?? null;
        const joinBy = cmd.phone === true ? 'phone' : 'browser';
        this.accountOf.set(callId, accountId);
        this.joinByOf.set(callId, joinBy);
        this.feed({ kind: 'start', nowMs: now, callId, anonId, companyId, reason: REASONS[cmd.reason] ?? 'refund', tree, accountId, joinBy });
        return;
      }
      case 'reverify':
        // acct-1 changes its number, loses it, or gets it back.
        if (cmd.variant === 0) this.verified['acct-1'] = USER_PHONE_C;
        else if (cmd.variant === 1) Reflect.deleteProperty(this.verified, 'acct-1');
        else this.verified['acct-1'] = USER_PHONE_A;
        return;
      case 'advance':
        this.tick(cmd.ms);
        return;
      case 'allow': {
        const company = ALLOW_TOGGLED[cmd.company] ?? 'company-a';
        if (company === 'company-a-premium') this.allow['company-a'] = cmd.on ? PREMIUM_NUMBER : OTHER_NUMBER;
        else if (cmd.on) this.allow[company] = LISTED[company] ?? DEMO_NUMBER;
        else Reflect.deleteProperty(this.allow, company);
        return;
      }
      case 'stray':
        this.stray(cmd.variant, now);
        return;
    }
    const callId = this.call(cmd.call);
    if (callId === undefined) return;
    switch (cmd.k) {
      case 'status':
        this.feed({ kind: 'callStatus', nowMs: now, callId, status: STATUSES[cmd.status] ?? 'completed' });
        return;
      case 'browser': {
        const dialId = (this.dials.get(callId) ?? 0) + (cmd.stale ? -1 : 0);
        this.feed({ kind: 'browserLeg', nowMs: now, callId, dialId, status: STATUSES[cmd.status] ?? 'ringing', via: cmd.action === true ? 'action' : 'status' });
        return;
      }
      case 'takeover':
      case 'handback':
        this.feed({
          kind: 'appMessage',
          nowMs: now,
          callId,
          anonId: cmd.own ? (this.anonOf.get(callId) ?? '') : 'anon-z',
          message: cmd.k === 'takeover' ? 'take_over' : 'hand_back',
        });
        return;
      case 'frames':
        this.frames(callId, cmd.n, cmd.silent);
        return;
      case 'stt':
        this.feed({ kind: 'sttCommitted', nowMs: now, callId, text: TEXTS[cmd.text] ?? '', confidence: 0.9 });
        return;
      case 'answer':
        this.answer(callId, cmd.variant);
        return;
      case 'clip': {
        const mine = this.clips.filter((c) => c.callId === callId);
        const clip = mine[mine.length - 1 - (cmd.which % Math.max(1, mine.length))];
        if (clip !== undefined) this.feed({ kind: 'clipFinished', nowMs: now, callId, clipId: clip.clipId });
        return;
      }
      case 'end':
        this.feed({ kind: 'appMessage', nowMs: now, callId, anonId: cmd.own ? (this.anonOf.get(callId) ?? '') : 'anon-z', message: 'end' });
        return;
      case 'listen':
        this.feed({ kind: 'appMessage', nowMs: now, callId, anonId: cmd.own ? (this.anonOf.get(callId) ?? '') : 'anon-z', message: cmd.on ? 'listen' : 'unlisten' });
        return;
      case 'auto': {
        // The next sensible thing for one of the calls the engine still holds.
        const held = Object.keys(this.state.calls);
        this.auto(held[cmd.call % Math.max(1, held.length)] ?? callId, cmd.variant);
        return;
      }
    }
  }

  private frames(callId: string, n: number, silent: boolean): void {
    for (let i = 0; i < n; i += 1) {
      this.now += 20;
      this.feed({ kind: 'frame', nowMs: this.now, callId, ulaw: silent ? SILENT_FRAME : LOUD_FRAME, silent });
    }
  }

  // The next sensible thing for a call, so generated runs reach the hold,
  // the person and the hand-over, with the variant picking among outcomes.
  private auto(callId: string, variant: number): void {
    const c = this.state.calls[callId];
    if (c === undefined) return;
    const now = this.now;
    if (c.ask !== null && variant % 5 !== 0) {
      this.answer(callId, variant);
      return;
    }
    switch (c.phase) {
      case 'planning':
        this.answer(callId, variant);
        return;
      case 'taking_over': {
        const dialId = c.dialId ?? 0;
        if (variant % 4 === 0) this.feed({ kind: 'appMessage', nowMs: now, callId, anonId: c.anonId, message: 'hand_back' });
        else if (variant % 4 === 1) this.feed({ kind: 'browserLeg', nowMs: now, callId, dialId, status: 'no-answer', via: 'action' });
        else this.feed({ kind: 'browserLeg', nowMs: now, callId, dialId, status: 'in-progress' });
        return;
      }
      case 'taken_over':
        if (variant % 3 === 0) this.feed({ kind: 'browserLeg', nowMs: now, callId, dialId: c.dialId ?? 0, status: 'completed', via: 'action' });
        else if (variant % 3 === 1) this.feed({ kind: 'appMessage', nowMs: now, callId, anonId: c.anonId, message: 'hand_back' });
        else this.frames(callId, 20, false); // the user talking: never transcribed
        return;
      case 'handing_back':
        this.feed({ kind: 'browserLeg', nowMs: now, callId, dialId: c.dialId ?? 0, status: variant % 2 === 0 ? 'completed' : 'canceled', via: 'action' });
        if (variant % 3 === 0) this.feed({ kind: 'streamStart', nowMs: now + 300, callId });
        return;
      case 'dialling':
        if (variant % 13 === 0) this.feed({ kind: 'createFailed', nowMs: now, callId, code: 21_216 });
        else {
          this.feed({ kind: 'created', nowMs: now, callId });
          this.feed({ kind: 'callStatus', nowMs: now + 1_000, callId, status: 'in-progress' });
          this.feed({ kind: 'streamStart', nowMs: now + 1_000, callId });
        }
        return;
      case 'menu':
      case 'hold':
      case 'notice':
      case 'ringing': {
        const notice = this.clips.find((clip) => clip.callId === callId && clip.name === 'notice' && clip.clipId === c.noticeClipId);
        if (c.phase === 'notice' && notice !== undefined && variant % 3 === 0) {
          this.feed({ kind: 'clipFinished', nowMs: now, callId, clipId: notice.clipId });
          return;
        }
        if (c.confirming?.by === 'clip' && variant % 2 === 0) {
          this.feed({ kind: 'clipFinished', nowMs: now, callId, clipId: c.confirming.clipId });
          return;
        }
        if (c.phase === 'ringing' && variant % 4 !== 3) {
          const status: CallLegStatus = (['ringing', 'in-progress', 'no-answer', 'ringing'] as const)[variant % 4] ?? 'ringing';
          this.feed({ kind: 'browserLeg', nowMs: now, callId, dialId: c.dialId ?? 0, status });
          return;
        }
        // A Segment: some sound, then enough silence to end it, then its text.
        this.frames(callId, 10 + (variant % 40), false);
        this.frames(callId, 31 + (variant % 30), true);
        this.feed({ kind: 'sttCommitted', nowMs: this.now, callId, text: TEXTS[variant % TEXTS.length] ?? '', confidence: 0.85 });
        return;
      }
      case 'joined':
        this.feed({ kind: 'callStatus', nowMs: now, callId, status: 'completed' });
        return;
      case 'ended':
        this.answer(callId, variant);
        return;
    }
  }

  private answer(callId: string, variant: number): void {
    const c = this.state.calls[callId];
    const open = this.asks.filter((a) => a.callId === callId);
    // Usually the ask the engine is waiting for; sometimes an old one.
    const target = variant % 7 === 0 ? open[0] : open.find((a) => a.askId === c?.ask?.askId);
    if (target === undefined) return;
    this.feed({
      kind: 'modelAnswer',
      nowMs: this.now,
      callId,
      askId: target.askId,
      answer: answerFor(target.ask, variant),
      usage: { model: target.ask.purpose === 'goal' || target.ask.purpose === 'summary' ? 'planning' : 'fast', inputTokens: 300, outputTokens: 40 },
    });
  }

  // Inputs for calls that don't exist, or out of any order.
  private stray(variant: number, now: number): void {
    const callId = variant % 2 === 0 ? 'call-unknown' : (this.call(variant) ?? 'call-unknown');
    const inputs: EngineInput[] = [
      { kind: 'frame', nowMs: now, callId, ulaw: LOUD_FRAME, silent: false },
      { kind: 'clipFinished', nowMs: now, callId, clipId: variant % 9 },
      { kind: 'browserLeg', nowMs: now, callId, dialId: variant % 9, status: 'in-progress' },
      { kind: 'modelAnswer', nowMs: now, callId, askId: variant % 9, answer: { purpose: 'handover', kind: 'objection' }, usage: null },
      { kind: 'streamStart', nowMs: now, callId },
      { kind: 'created', nowMs: now, callId },
      { kind: 'callStatus', nowMs: now, callId, status: 'in-progress' },
    ];
    const input = inputs[variant % inputs.length];
    if (input !== undefined) this.feed(input);
  }
}

// Every Call_Event the engine sends passes the Event_Parser (Req 4.6).
function checkEvent(e: Extract<Effect, { kind: 'emit' }>): void {
  const parsed = parseCallEvent(JSON.parse(JSON.stringify(e.event)));
  if (!parsed.ok) throw new Error(`event refused by the parser: ${JSON.stringify(parsed.error)} in ${e.event.type}`);
}

function pick<T>(list: readonly T[], variant: number): T {
  const item = list[variant % list.length];
  if (item === undefined) throw new Error('empty list');
  return item;
}

// A model answer for an ask: the right kind most of the time, with every
// outcome reachable, and sometimes nothing valid at all.
export function answerFor(ask: ModelAsk, variant: number): ModelAnswer | null {
  if (variant % 17 === 0) return null;
  if (variant % 19 === 0) return { purpose: 'summary', text: 'wrong purpose' };
  const v = Math.floor(variant / 3);
  switch (ask.purpose) {
    case 'goal':
      return { purpose: 'goal', goalLabel: pick(['refunds', 'refunds', 'billing', '', 'UNKNOWN', 'x'.repeat(50), STRANGER_NUMBER], v) };
    case 'menu': {
      const choice = pick(
        [
          { kind: 'key', keys: '2' },
          { kind: 'key', keys: '1' },
          { kind: 'queue' },
          { kind: 'queue' },
          { kind: 'key', keys: '4111111111111111' },
          { kind: 'speech', phrase: 'refunds' },
          { kind: 'speech', phrase: `my number is ${STRANGER_NUMBER}` },
          { kind: 'wait' },
          { kind: 'listen' },
          { kind: 'key', keys: '0' },
        ] as const,
        v,
      );
      return {
        purpose: 'menu',
        choice,
        reason: pick(['2 is billing and refunds.', `Call back on ${STRANGER_NUMBER}`, 'x'.repeat(300), '', 'line one\nline two'], v),
        prompt: pick([null, 'For billing and refunds, press 2.', 'words that were never heard'], v),
        goalLabel: pick([null, 'refunds', 'Refunds Team'], v),
      };
    }
    case 'hold':
      return {
        purpose: 'hold',
        label: pick(['person', 'person', 'recording', 'person', 'menu', 'unsure'] as const, v),
        evidence: pick([null, ask.text.split(' ').slice(0, 3).join(' '), 'not in the text'], v),
        confidence: pick([0.9, 0.6, 1.5, -1], v),
      };
    case 'handover':
      return { purpose: 'handover', kind: pick(['other', 'objection', 'machine_question'] as const, v) };
    case 'summary':
      return { purpose: 'summary', text: pick(['Pressed 2 then 1 and reached Morgan.', `Ring ${STRANGER_NUMBER} back.`, '', 'word '.repeat(90)], v) };
    case 'label':
      return { purpose: 'label', label: pick(['Main menu', 'Billing and refunds', `Call ${STRANGER_NUMBER}`, 'x'.repeat(50)], v) };
  }
}
