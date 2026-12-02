// The call runner: the thin loop around the pure reducer. It stamps each
// input with the clock, runs reduce, and carries out the Effects through the
// providers/ ports, feeding what comes back in as new inputs. Inputs that
// arrive while one is being handled wait their turn, so the reducer sees one
// input at a time in arrival order. The same runner serves live calls and
// the replays, which give it fakes that play a fixture back.
import { Buffer } from 'node:buffer';
import { spokenAccountNumber, type AccountNumberKind, type DialRule } from '@on-hold/protocol';
import { FrameSplitter } from '../audio/frames.ts';
import { TrackMixer } from '../audio/mix.ts';
import { isSilentFrame } from '../audio/silence-gate.ts';
import type { Logger } from '../log.ts';
import type { CallControl, CallRecords, Clock, EventSink, MenuStore, Models, SpeechToText, SttSession, VoiceAgentLine } from '../providers/ports.ts';
import { reduce } from './reduce.ts';
import {
  INITIAL_STATE,
  storeKeyFor,
  type CallLegStatus,
  type Effect,
  type EngineContext,
  type EngineInput,
  type EngineState,
  type JoinBy,
  type StartRefusalReason,
} from './state.ts';

export interface RunnerDeps {
  readonly ctx: EngineContext;
  readonly control: CallControl;
  readonly stt: SpeechToText;
  readonly models: Models;
  readonly store: MenuStore;
  readonly records: CallRecords;
  readonly events: EventSink;
  readonly logger: Logger;
  readonly clock: Clock;
  // The voice-assistant agent; unset, the engine answers voice assistants itself.
  readonly voiceAgent?: VoiceAgentLine;
}

export interface StartRequestFor {
  readonly callId: string;
  readonly anonId: string;
  readonly companyId: string;
  readonly reason: string;
  readonly accountId?: string | null;
  readonly joinBy?: JoinBy;
  // The caller's Account_Number for this call only (safety.md): held here, in
  // memory, never passed to the engine, a model, a log, a record or an event,
  // and dropped when the call ends.
  readonly accountNumber?: { readonly value: string; readonly kind: AccountNumberKind } | null;
}

export type StartOutcome =
  | { readonly ok: true; readonly callId: string }
  | { readonly ok: false; readonly reason: StartRefusalReason; readonly rule: DialRule | null };

type InputWithoutTime = EngineInput extends infer I ? (I extends EngineInput ? Omit<I, 'nowMs'> : never) : never;

export class CallRunner {
  private state: EngineState = INITIAL_STATE;
  private readonly queue: EngineInput[] = [];
  private busy = false;
  private readonly sessions = new Map<string, SttSession>();
  private readonly splitters = new Map<string, FrameSplitter>();
  private readonly mixers = new Map<string, TrackMixer>(); // the outbound track, for Listen in
  private readonly sids = new Map<string, string>(); // callId → Twilio Call SID
  private readonly accounts = new Map<string, string>(); // callId → Account_Number, for the call's life only
  private lastStart: StartOutcome | null = null;

  private readonly deps: RunnerDeps;

  constructor(deps: RunnerDeps) {
    this.deps = deps;
  }

  get engineState(): EngineState {
    return this.state;
  }

  sidOf(callId: string): string | undefined {
    return this.sids.get(callId);
  }

  callIdOfSid(sid: string): string | undefined {
    for (const [callId, s] of this.sids) if (s === sid) return callId;
    return undefined;
  }

  start(req: StartRequestFor): StartOutcome {
    const { accountNumber, ...rest } = req;
    const tree = this.deps.store.get(storeKeyFor(rest.companyId, rest.anonId));
    this.lastStart = null;
    if (accountNumber !== undefined && accountNumber !== null && !this.accounts.has(rest.callId)) this.accounts.set(rest.callId, accountNumber.value);
    this.dispatch({ kind: 'start', ...rest, tree, accountKind: accountNumber?.kind ?? 'none' });
    const outcome: StartOutcome = this.lastStart ?? { ok: false, reason: 'duplicate_call_id', rule: null };
    if (!outcome.ok && outcome.reason !== 'duplicate_call_id') this.accounts.delete(rest.callId);
    return outcome;
  }

  // Whether the runner still holds an Account_Number for the call (for tests).
  holdsAccountNumber(callId: string): boolean {
    return this.accounts.has(callId);
  }

  // Text from the call with the caller's Account_Number replaced, however it
  // is spaced or dashed: a menu that reads it back, or an error that echoes it.
  private maskAccount(callId: string, text: string): string {
    const value = this.accounts.get(callId);
    if (value === undefined) return text;
    const pattern = new RegExp([...value].map((ch) => ch.replace(/[^A-Za-z0-9]/g, '')).join('[\\s,.-]*'), 'gi');
    return text.replace(pattern, '[account number]');
  }

  callStatus(callId: string, status: CallLegStatus): void {
    this.dispatch({ kind: 'callStatus', callId, status });
  }

  streamStarted(callId: string): void {
    this.splitters.set(callId, new FrameSplitter());
    this.mixers.set(callId, new TrackMixer());
    this.dispatch({ kind: 'streamStart', callId });
  }

  streamStopped(callId: string): void {
    this.splitters.delete(callId);
    this.mixers.delete(callId);
    this.dispatch({ kind: 'streamStop', callId });
  }

  // One Media Stream `media` message: base64 μ-law, cut into Frames and gated.
  media(callId: string, payloadBase64: string): void {
    const splitter = this.splitters.get(callId);
    if (splitter === undefined) return;
    const mixer = this.mixers.get(callId);
    for (const frame of splitter.push(Buffer.from(payloadBase64, 'base64'))) {
      const silent = isSilentFrame(frame);
      const ulaw = Buffer.from(frame).toString('base64');
      const mixed = mixer?.mix(frame, silent);
      const listenUlaw = mixed === undefined || mixed.ulaw === frame ? undefined : Buffer.from(mixed.ulaw).toString('base64');
      this.dispatch({ kind: 'frame', callId, ulaw, silent, ...(listenUlaw === undefined ? {} : { listenUlaw }), ...(mixed === undefined ? {} : { speakers: mixed.speakers }) });
    }
  }

  // One outbound `media` message: what the call plays to the company. Kept
  // only to be mixed into Listen in; it never reaches STT.
  outboundMedia(callId: string, payloadBase64: string): void {
    this.mixers.get(callId)?.pushOutbound(Buffer.from(payloadBase64, 'base64'));
  }

  // The voice-assistant agent's audio, relayed by the agent bridge: Listen in
  // hears it as On Hold speaking, and the who's-talking light follows it.
  agentAudio(callId: string, payloadBase64: string): void {
    this.mixers.get(callId)?.pushAgent(Buffer.from(payloadBase64, 'base64'));
  }

  // The company spoke over the agent: what was queued for Listen in is dropped too.
  agentInterrupted(callId: string): void {
    this.mixers.get(callId)?.clearAgent();
  }

  // What the agent said: On Hold's line on the page and in the summary. The
  // Account_Number never reaches the agent, but its words are masked anyway.
  agentSaid(callId: string, text: string): void {
    this.dispatch({ kind: 'agentSaid', callId, text: this.maskAccount(callId, text) });
  }

  // ElevenLabs couldn't start the agent's conversation: the engine says the reply itself.
  agentBridgeFailed(callId: string, phrase: string): void {
    this.dispatch({ kind: 'agentBridgeFailed', callId, phrase: this.maskAccount(callId, phrase) });
  }

  // The voice-assistant agent's stream ended and the call came back (agent-done webhook).
  agentEnded(callId: string): void {
    this.dispatch({ kind: 'agentEnded', callId });
  }

  clipFinished(callId: string, clipId: number): void {
    this.dispatch({ kind: 'clipFinished', callId, clipId });
  }

  // `via`: 'action' for the Dial's end (its action URL), else the leg's own callbacks.
  browserLeg(callId: string, dialId: number, status: CallLegStatus, via: 'status' | 'action' = 'status'): void {
    this.dispatch({ kind: 'browserLeg', callId, dialId, status, via });
  }

  endByUser(callId: string, anonId: string): void {
    this.dispatch({ kind: 'appMessage', callId, anonId, message: 'end' });
  }

  // Listen in on or off, for a call this Anonymous_Id started (task 16).
  listenByUser(callId: string, anonId: string, on: boolean): void {
    this.dispatch({ kind: 'appMessage', callId, anonId, message: on ? 'listen' : 'unlisten' });
  }

  // Take over and hand back (1 Dec 2026), for a call this Anonymous_Id started.
  takeOverByUser(callId: string, anonId: string): void {
    this.dispatch({ kind: 'appMessage', callId, anonId, message: 'take_over' });
  }

  handBackByUser(callId: string, anonId: string): void {
    this.dispatch({ kind: 'appMessage', callId, anonId, message: 'hand_back' });
  }

  tick(): void {
    this.dispatch({ kind: 'tick' });
  }

  private dispatch(input: InputWithoutTime): void {
    this.queue.push({ ...input, nowMs: this.deps.clock.now() } as EngineInput);
    if (this.busy) return;
    this.busy = true;
    try {
      for (let next = this.queue.shift(); next !== undefined; next = this.queue.shift()) {
        const step = reduce(this.deps.ctx, this.state, next);
        this.state = step.state;
        for (const effect of step.effects) this.run(effect);
      }
    } finally {
      this.busy = false;
    }
  }

  private warn(message: string, error: unknown, callId: string): void {
    this.deps.logger.warn(message, { callId, error: this.maskAccount(callId, error instanceof Error ? error.message : String(error)) });
  }

  private run(e: Effect): void {
    const { control, logger } = this.deps;
    switch (e.kind) {
      case 'startAccepted':
        this.lastStart = { ok: true, callId: e.callId };
        return;
      case 'startRefused':
        this.lastStart = { ok: false, reason: e.reason, rule: e.rule };
        return;
      case 'createCall':
        control
          .createCall({ callId: e.callId, to: e.to, from: e.from, timeLimit: e.timeLimit, sendDigits: e.sendDigits })
          .then((result) => {
            if (result.ok) {
              this.sids.set(e.callId, result.sid);
              this.dispatch({ kind: 'created', callId: e.callId });
            } else this.dispatch({ kind: 'createFailed', callId: e.callId, code: result.code });
          })
          .catch((error: unknown) => {
            this.warn('create-call failed', error, e.callId);
            this.dispatch({ kind: 'createFailed', callId: e.callId, code: null });
          });
        return;
      case 'keyUpdate':
        control.pressKeys(e.callId, e.keys).catch((error: unknown) => this.warn('key press failed', error, e.callId));
        return;
      case 'accountKeys': {
        const value = this.accounts.get(e.callId);
        if (value === undefined || !/^\d+$/.test(value)) {
          logger.warn('no account number to key', { callId: e.callId });
          return;
        }
        control.pressKeys(e.callId, `${value}${e.suffix}`).catch((error: unknown) => this.warn('account key press failed', error, e.callId));
        return;
      }
      case 'clipUpdate': {
        let clip = e.clip;
        if (clip.name === 'account') {
          const value = this.accounts.get(e.callId);
          if (value === undefined) {
            logger.warn('no account number to say', { callId: e.callId });
            return;
          }
          clip = { name: 'account', text: spokenAccountNumber(value) };
        }
        control.playClip(e.callId, e.clipId, clip, e.then).catch((error: unknown) => this.warn('clip update failed', error, e.callId));
        return;
      }
      case 'connectAgent': {
        // What only the runner holds goes in here: the numbers, and whether an
        // Account_Number exists (never the number). The reason is masked too.
        const agent = this.deps.voiceAgent;
        const to = this.deps.ctx.allowList(e.companyId);
        const failed = () => this.dispatch({ kind: 'agentFailed', callId: e.callId, connectId: e.connectId });
        if (agent === undefined || control.connectAgent === undefined || to === null) return failed();
        agent
          .connect({
            callId: e.callId,
            from: this.deps.ctx.assistantNumber,
            to,
            companyId: e.companyId,
            reason: this.maskAccount(e.callId, e.reason),
            botSaid: this.maskAccount(e.callId, e.botSaid),
            firstReply: this.maskAccount(e.callId, e.firstReply),
            hasAccountNumber: this.accounts.has(e.callId),
          })
          .then((twiml) => (twiml === null ? failed() : this.dispatch({ kind: 'agentReady', callId: e.callId, connectId: e.connectId, twiml })))
          .catch((error: unknown) => {
            this.warn('voice agent hand-off failed', error, e.callId);
            failed();
          });
        return;
      }
      case 'agentTwiml':
        (control.connectAgent?.(e.callId, e.twiml) ?? Promise.reject(new Error('no voice agent control'))).catch((error: unknown) => {
          // The call kept its wait: the engine takes the line back.
          this.warn('handing the line to the voice agent failed', error, e.callId);
          this.dispatch({ kind: 'agentEnded', callId: e.callId });
        });
        return;
      case 'stopStream':
        control.stopStream(e.callId).catch((error: unknown) => this.warn('stream stop failed', error, e.callId));
        return;
      case 'hangUp':
        control.hangUp(e.callId).catch((error: unknown) => this.warn('hang-up failed', error, e.callId));
        return;
      case 'dialBrowser':
        control.dialBrowser(e.callId, e.identity, e.dialId).catch((error: unknown) => this.warn('browser dial failed', error, e.callId));
        return;
      case 'dialPhone':
        control.dialPhone(e.callId, e.to, e.dialId).catch((error: unknown) => this.warn('phone dial failed', error, e.callId));
        return;
      case 'dropUserLeg':
        control
          .dropUserLeg(e.callId, e.dialId)
          .then((dropped) => {
            // The user's leg wasn't known yet: end the Dial here, and the call listens again by an update.
            if (!dropped) this.dispatch({ kind: 'browserLeg', callId: e.callId, dialId: e.dialId, status: 'canceled', via: 'action' });
          })
          .catch((error: unknown) => {
            this.warn('dropping the user leg failed', error, e.callId);
            this.dispatch({ kind: 'browserLeg', callId: e.callId, dialId: e.dialId, status: 'canceled', via: 'action' });
          });
        return;
      case 'listenAgain':
        control.listenAgain(e.callId).catch((error: unknown) => this.warn('listening again failed', error, e.callId));
        return;
      case 'waitAgain':
        control.waitAgain(e.callId).catch((error: unknown) => this.warn('wait failed', error, e.callId));
        return;
      case 'sttSend':
        this.session(e.callId).send(e.ulaw);
        return;
      case 'sttCommit':
        this.sessions.get(e.callId)?.commit();
        return;
      case 'sttClose':
        this.sessions.get(e.callId)?.close();
        this.sessions.delete(e.callId);
        return;
      case 'askModel':
        this.deps.models
          .ask(e.model, e.ask)
          .then((reply) => {
            if (reply.answer === null && reply.problem !== undefined) {
              logger.warn('model gave no usable answer', { callId: e.callId, purpose: e.ask.purpose, problem: reply.problem });
            }
            this.dispatch({ kind: 'modelAnswer', callId: e.callId, askId: e.askId, answer: reply.answer, usage: reply.usage });
          })
          .catch((error: unknown) => {
            this.warn('model ask failed', error, e.callId);
            this.dispatch({ kind: 'modelAnswer', callId: e.callId, askId: e.askId, answer: null, usage: null });
          });
        return;
      case 'labelStep':
        // A map step's name, off the critical path: never waited on, and a
        // failure leaves the map's own name in place.
        this.deps.models
          .ask('planning', { purpose: 'label', text: e.text, via: e.via })
          .then((reply) => {
            if (reply.answer?.purpose !== 'label') return;
            this.dispatch({ kind: 'stepLabelled', callId: e.callId, text: e.text, label: reply.answer.label, usage: reply.usage });
          })
          .catch((error: unknown) => this.warn('step label failed', error, e.callId));
        return;
      case 'emit':
        this.deps.events.deliver(e.anonId, e.event);
        return;
      case 'listenAudio':
        this.deps.events.audio?.(e.anonId, e.callId, e.ulaw, e.speakers);
        return;
      case 'merge': {
        const merged = this.deps.store.merge(e.storeKey, e.path);
        // A Path_Error is logged with its step index, and the call goes on (Req 6.11).
        if (!merged.ok) logger.warn('merge refused the path', { callId: e.callId, code: merged.error.code, stepIndex: merged.error.stepIndex });
        return;
      }
      case 'writeRecord':
        this.deps.records.write(e.record);
        this.sids.delete(e.record.callId);
        this.accounts.delete(e.record.callId); // the call is over: the number goes with it
        return;
      case 'log':
        if (e.level === 'warn') logger.warn(e.message, e.fields);
        else logger.info(e.message, e.fields);
        return;
    }
  }

  private session(callId: string): SttSession {
    const open = this.sessions.get(callId);
    if (open !== undefined) return open;
    const session = this.deps.stt.open(callId, (text, confidence) =>
      this.dispatch({ kind: 'sttCommitted', callId, text: this.maskAccount(callId, text), confidence }),
    );
    this.sessions.set(callId, session);
    return session;
  }
}
