// The Replay_Runner (call-engine Req 11.11, 11.12): plays a Call_Fixture's
// audio through the real call runner and engine, Frame by Frame on a virtual
// clock, with fakes at the providers/ boundary that play the fixture back:
//
// - STT returns, for each committed Segment, the words batch STT heard
//   inside that Segment's time on the recording, with their confidence.
// - The models answer from what the fixture holds: the keys its call pressed
//   after each menu, `queue` for the queue line or hold music, `recording` for
//   a hold message, `person` for the agent's greeting. No model output has
//   been recorded yet, so these stand in for it; they decide nothing the
//   checks below look at except through the engine's own steps.
// - Twilio accepts the call, runs each clip for its length, rings the browser,
//   and stops sending audio once the stream is stopped.
//
// It needs no key and no network, and runs far faster than real time.
import { emptyTree, merge, normalForm, type MenuTree } from '@on-hold/menu-map';
import { DEMO_AGENT_GREETING, DEMO_GOAL_LABEL, DEMO_QUEUE_INTRO, type CallEvent } from '@on-hold/protocol';
import { CallRunner } from '../../../src/calls/runner.ts';
import type { AfterClip, CallRecord, ClipRef, ModelAnswer, ModelAsk } from '../../../src/calls/state.ts';
import { createLogger } from '../../../src/log.ts';
import type { CallControl, Clock, CreateCallResult, MenuStore, ModelReply, Models, SpeechToText, SttSession } from '../../../src/providers/ports.ts';
import type { Fixture, WordEvent } from './fixture.ts';

const plusOne = (area: string, rest: string): string => `+1${area}${rest}`;
const ASSISTANT = plusOne('2'.repeat(3), '5'.repeat(3) + '0'.repeat(4));
const DEMO = plusOne('3'.repeat(3), '5'.repeat(3) + '1'.repeat(4));
const START_MS = 1_796_000_000_000;
const STT_DELAY_MS = 300;
const MODEL_DELAY_MS = 500;
const MENU_GATHER_TIMEOUT_MS = 6_000; // the demo helpline's wait for a key after its prompt
const CLIP_MS: Record<string, number> = { notice: 9_000, confirmation: 1_500, automated_answer: 3_000, apology: 6_000, phrase: 2_000 };

export class VirtualClock implements Clock {
  private t = START_MS;
  private tasks: { at: number; n: number; fn: () => void }[] = [];
  private n = 0;
  now(): number {
    return this.t;
  }
  after(ms: number, fn: () => void): void {
    this.tasks.push({ at: this.t + ms, n: this.n++, fn });
  }
  // Runs every task due by `ms`, in time order, with the clock at each one's time.
  async advanceTo(ms: number): Promise<void> {
    for (;;) {
      this.tasks.sort((a, b) => a.at - b.at || a.n - b.n);
      const next = this.tasks[0];
      if (next === undefined || next.at > ms) break;
      this.tasks.shift();
      this.t = Math.max(this.t, next.at);
      next.fn();
      await settle();
    }
    this.t = Math.max(this.t, ms);
    await settle();
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

export interface Committed {
  readonly fromMs: number;
  readonly toMs: number;
  readonly text: string;
}

// STT that plays back the recording's words for each Segment's time.
class FixtureStt implements SpeechToText {
  readonly commits: Committed[] = [];
  sent = 0;
  sentAfterStop = 0;
  stopped = false;
  private sends: number[] = [];
  private readonly fixture: Fixture;
  private readonly clock: VirtualClock;
  private readonly fixtureTime: () => number;
  constructor(fixture: Fixture, clock: VirtualClock, fixtureTime: () => number) {
    this.fixture = fixture;
    this.clock = clock;
    this.fixtureTime = fixtureTime;
  }
  open(_callId: string, onCommitted: (text: string, confidence: number) => void): SttSession {
    return {
      send: () => {
        this.sent += 1;
        if (this.stopped) this.sentAfterStop += 1;
        this.sends.push(this.fixtureTime());
      },
      commit: () => {
        const at = this.sends;
        this.sends = [];
        // Frames sent in one go at a Segment's start are its pre-roll: 20 ms apart, ending now.
        const first = at[0] ?? this.fixtureTime();
        const sameStart = at.filter((t) => t === first).length;
        const fromMs = first - (sameStart - 1) * 20;
        const toMs = (at[at.length - 1] ?? first) + 20;
        const words = this.fixture.words.filter((w) => (w.atMs + w.endMs) / 2 >= fromMs && (w.atMs + w.endMs) / 2 < toMs);
        const text = words.map((w) => w.text).join(' ');
        this.commits.push({ fromMs, toMs, text });
        this.clock.after(STT_DELAY_MS, () => onCommitted(text, confidence(words)));
      },
      close: () => {
        this.sends = [];
      },
    };
  }
}

function confidence(words: readonly WordEvent[]): number {
  if (words.length === 0) return 0;
  const mean = words.reduce((sum, w) => sum + w.logprob, 0) / words.length;
  return Math.min(1, Math.max(0, Math.exp(mean)));
}

// The models, answering from what the fixture holds.
class FixtureModels implements Models {
  readonly asks: ModelAsk[] = [];
  private readonly fixture: Fixture;
  private readonly clock: VirtualClock;
  constructor(fixture: Fixture, clock: VirtualClock) {
    this.fixture = fixture;
    this.clock = clock;
  }
  ask(_model: 'fast' | 'planning', ask: ModelAsk): Promise<ModelReply> {
    this.asks.push(ask);
    const answer = this.answer(ask);
    return new Promise((resolve) => this.clock.after(MODEL_DELAY_MS, () => resolve({ answer, usage: { model: _model, inputTokens: 0, outputTokens: 0 } })));
  }
  private contains(text: string, line: string): boolean {
    const form = normalForm(line);
    return form !== '' && normalForm(text).includes(form);
  }
  private answer(ask: ModelAsk): ModelAnswer | null {
    switch (ask.purpose) {
      case 'goal':
        return { purpose: 'goal', goalLabel: DEMO_GOAL_LABEL };
      case 'menu': {
        const menu = this.fixture.heard.find((h) => h.constant?.endsWith('MENU.prompt') === true && this.contains(ask.heard, h.heard));
        if (menu !== undefined) {
          const key = this.fixture.keys.find((k) => k.atMs > menu.endMs);
          if (key !== undefined) return { purpose: 'menu', choice: { kind: 'key', keys: key.keys }, reason: 'The key the fixture call pressed.', prompt: menu.heard, goalLabel: null };
        }
        const queue = this.contains(ask.heard, DEMO_QUEUE_INTRO) || /^(\[music\]\s*)+$/i.test(ask.heard.trim());
        return { purpose: 'menu', choice: queue ? { kind: 'queue' } : { kind: 'listen' }, reason: queue ? 'A queue.' : 'The menu has not finished.', prompt: null, goalLabel: null };
      }
      case 'hold': {
        if (this.contains(ask.text, DEMO_AGENT_GREETING) || /how can i help/i.test(ask.text)) return { purpose: 'hold', label: 'person', evidence: null, confidence: 0.9 };
        const spoken = ask.text.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
        return spoken === '' ? { purpose: 'hold', label: 'unsure', evidence: null, confidence: 0.5 } : { purpose: 'hold', label: 'recording', evidence: spoken, confidence: 0.8 };
      }
      case 'handover':
        return { purpose: 'handover', kind: 'other' };
      case 'summary':
        return { purpose: 'summary', text: 'Replayed call.' };
      case 'label':
        return { purpose: 'label', label: ask.via ?? 'Main menu' };
    }
  }
}

export type BrowserPlan = 'join' | 'ignore';

export interface TwilioAction {
  readonly atMs: number; // fixture time
  readonly kind: 'create' | 'keys' | 'clip' | 'stop' | 'dial' | 'hangup';
  readonly detail: string;
}

class FixtureTwilio implements CallControl {
  readonly actions: TwilioAction[] = [];
  runner: CallRunner | null = null;
  streamOn = true;
  private readonly clock: VirtualClock;
  private readonly fixtureTime: () => number;
  private readonly browser: BrowserPlan;
  private readonly onStop: () => void;
  constructor(clock: VirtualClock, fixtureTime: () => number, browser: BrowserPlan, onStop: () => void) {
    this.clock = clock;
    this.fixtureTime = fixtureTime;
    this.browser = browser;
    this.onStop = onStop;
  }
  private note(kind: TwilioAction['kind'], detail: string): void {
    this.actions.push({ atMs: this.fixtureTime(), kind, detail });
  }
  createCall(request: { sendDigits: string | null }): Promise<CreateCallResult> {
    this.note('create', request.sendDigits ?? '');
    return new Promise((resolve) => this.clock.after(300, () => resolve({ ok: true, sid: 'CA-replay' })));
  }
  pressKeys(_callId: string, keys: string): Promise<void> {
    this.note('keys', keys);
    return Promise.resolve();
  }
  playClip(callId: string, clipId: number, clip: ClipRef, then: AfterClip): Promise<void> {
    this.note('clip', `${clip.name} then ${then.kind}`);
    this.clock.after(CLIP_MS[clip.name] ?? 2_000, () => {
      this.runner?.clipFinished(callId, clipId);
      if (then.kind === 'dial') this.ring(callId, then.dialId);
      if (then.kind === 'hang_up') this.runner?.callStatus(callId, 'completed');
    });
    return Promise.resolve();
  }
  stopStream(): Promise<void> {
    this.note('stop', '');
    this.streamOn = false;
    this.onStop();
    return Promise.resolve();
  }
  dialBrowser(callId: string, _identity: string, dialId: number): Promise<void> {
    this.note('dial', String(dialId));
    this.ring(callId, dialId);
    return Promise.resolve();
  }
  dialPhone(callId: string, _to: string, dialId: number): Promise<void> {
    this.note('dial', String(dialId));
    this.ring(callId, dialId);
    return Promise.resolve();
  }
  hangUp(): Promise<void> {
    this.note('hangup', '');
    return Promise.resolve();
  }
  dropUserLeg(): Promise<boolean> {
    return Promise.resolve(false);
  }
  listenAgain(): Promise<void> {
    this.streamOn = true;
    return Promise.resolve();
  }
  waitAgain(): Promise<void> {
    return Promise.resolve();
  }
  private ring(callId: string, dialId: number): void {
    this.clock.after(300, () => this.runner?.browserLeg(callId, dialId, 'ringing'));
    if (this.browser === 'join') this.clock.after(3_000, () => this.runner?.browserLeg(callId, dialId, 'in-progress'));
  }
}

class MemoryStore implements MenuStore {
  readonly trees = new Map<string, MenuTree>();
  readonly merges: number[] = [];
  get(key: string): MenuTree | null {
    return this.trees.get(key) ?? null;
  }
  merge(key: string, path: Parameters<MenuStore['merge']>[1]) {
    const base = this.trees.get(key) ?? (emptyTree(path.companyId).ok ? (emptyTree(path.companyId) as { ok: true; value: MenuTree }).value : null);
    if (base === null) return { ok: false as const, error: { code: 'company_mismatch' as const, stepIndex: null } };
    const merged = merge(base, path);
    if (!merged.ok) return merged;
    this.trees.set(key, merged.value.tree);
    this.merges.push(path.steps.length);
    return { ok: true as const, value: merged.value.tree };
  }
}

export interface ReplayResult {
  readonly fixture: Fixture;
  readonly events: CallEvent[];
  readonly twilio: readonly TwilioAction[];
  readonly commits: readonly Committed[];
  readonly records: readonly CallRecord[];
  readonly logs: readonly string[];
  readonly sttFrames: number;
  readonly sttFramesAfterStop: number;
  readonly eventTimes: readonly number[]; // fixture time of each event
  readonly tree: MenuTree | null;
  readonly asks: readonly ModelAsk[];
}

export interface ReplayOptions {
  readonly browser?: BrowserPlan;
  readonly tailMs?: number; // virtual time to run on after the audio ends
}

export async function replay(fixture: Fixture, opts: ReplayOptions = {}): Promise<ReplayResult> {
  const clock = new VirtualClock();
  let answeredAt = START_MS;
  const fixtureTime = (): number => clock.now() - answeredAt;
  let streamOn = true;
  const stt = new FixtureStt(fixture, clock, fixtureTime);
  const models = new FixtureModels(fixture, clock);
  const twilio = new FixtureTwilio(clock, fixtureTime, opts.browser ?? 'join', () => {
    streamOn = false;
    stt.stopped = true;
  });
  const store = new MemoryStore();
  const events: CallEvent[] = [];
  const eventTimes: number[] = [];
  const records: CallRecord[] = [];
  const logs: string[] = [];
  const runner = new CallRunner({
    ctx: { assistantNumber: ASSISTANT, allowList: (id) => (id === 'demo-helpline' ? DEMO : null) },
    control: twilio,
    stt,
    models,
    store,
    records: { write: (r) => records.push(r) },
    events: {
      deliver: (_anon, event) => {
        events.push(event);
        eventTimes.push(fixtureTime());
      },
    },
    logger: createLogger((line) => logs.push(line)),
    clock,
  });
  twilio.runner = runner;
  const callId = 'replay-call';
  const started = runner.start({ callId, anonId: 'anon-replay', companyId: 'demo-helpline', reason: 'I need a refund for a double charge' });
  if (!started.ok) throw new Error(`${fixture.name}: start refused (${started.reason})`);
  // The goal, the create-call request and Twilio's answer.
  await clock.advanceTo(clock.now() + 2_000);
  answeredAt = clock.now();
  runner.callStatus(callId, 'in-progress');
  runner.streamStarted(callId);
  const frames = fixture.audio.length / 160;
  for (let i = 0; i < frames; i += 1) {
    await clock.advanceTo(answeredAt + i * 20);
    if (!streamOn) continue;
    const frame = fixture.audio.subarray(i * 160, (i + 1) * 160);
    runner.media(callId, Buffer.from(frame).toString('base64'));
  }
  // After the clip the line goes quiet: the stream sends silent Frames (a
  // clip cut from a call stops; the call doesn't), and the clock ticks.
  const end = answeredAt + frames * 20 + (opts.tailMs ?? 1_000);
  const quiet = Buffer.alloc(160, 0xff).toString('base64');
  for (let t = answeredAt + frames * 20; t <= end; t += 20) {
    await clock.advanceTo(t);
    if (streamOn) runner.media(callId, quiet);
    if ((t - answeredAt) % 200 === 0) runner.tick();
  }
  if (Object.keys(runner.engineState.calls).length > 0 && records.length === 0) {
    runner.callStatus(callId, 'completed');
    await clock.advanceTo(clock.now() + 6_000);
  }
  return {
    fixture,
    events,
    twilio: twilio.actions,
    commits: stt.commits,
    records,
    logs,
    sttFrames: stt.sent,
    sttFramesAfterStop: stt.sentAfterStop,
    eventTimes,
    tree: store.get('demo-helpline#anon-replay'),
    asks: models.asks,
  };
}

// The Replay_Runner's checks (Req 11.12). Each failure names the fixture and
// the Segment.
export function replayFailures(result: ReplayResult): string[] {
  const { fixture } = result;
  const failures: string[] = [];
  const segmentBefore = (atMs: number): string => {
    const seg = [...result.commits].reverse().find((c) => c.toMs <= atMs + 1);
    return seg === undefined ? 'no Segment' : `the Segment at ${seg.fromMs}–${seg.toMs} ms ("${seg.text.slice(0, 60)}")`;
  };
  const pressed = result.twilio.filter((a) => a.kind === 'keys');
  const expected = fixture.keys;
  pressed.forEach((press, i) => {
    const want = expected[i];
    if (want === undefined || want.keys !== press.detail) {
      failures.push(`${fixture.name}: pressed ${press.detail} after ${segmentBefore(press.atMs)}, expected ${want?.keys ?? 'no key'}`);
      return;
    }
    const prompt = [...fixture.heard].reverse().find((h) => h.constant === `${want.menu}.prompt`);
    if (prompt !== undefined && press.atMs > prompt.endMs + MENU_GATHER_TIMEOUT_MS) {
      failures.push(`${fixture.name}: pressed ${press.detail} at ${press.atMs} ms after ${segmentBefore(press.atMs)}, after the menu stopped waiting`);
    }
  });
  for (const want of expected.slice(pressed.length)) failures.push(`${fixture.name}: never pressed ${want.keys} for ${want.menu}`);
  const greeting = fixture.heard.find((h) => h.constant === 'DEMO_AGENT_GREETING');
  const personAt = result.events.findIndex((e) => e.type === 'person_detected');
  const personMs = personAt === -1 ? null : (result.eventTimes[personAt] ?? null);
  if (personMs !== null && (greeting === undefined || personMs < greeting.atMs)) {
    failures.push(`${fixture.name}: labelled ${segmentBefore(personMs)} person before the agent greeting`);
  }
  if (greeting !== undefined && personMs === null) {
    const seg = result.commits.find((c) => c.fromMs <= greeting.atMs + 200 && c.toMs >= greeting.endMs);
    failures.push(`${fixture.name}: missed the person in ${seg === undefined ? 'no Segment' : `the Segment at ${seg.fromMs}–${seg.toMs} ms`}`);
  }
  return failures;
}
