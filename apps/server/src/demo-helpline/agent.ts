// The Simulated_Agent (call-engine Req 3.3, 3.5–3.9): "Morgan" on the refunds
// team of the fictional company. It answers each caller turn with at most two
// sentences from the Fast_Model, spoken as a clip in the Voice. It says it is
// a simulated agent of a fictional company if asked, asks for nothing secret,
// sells nothing, and ends the call with one goodbye line after 120 s, a
// goodbye from the caller, two empty turns in a row or six Gathers.
//
// What the caller says is kept in memory for the length of the call only.
import {
  DEMO_AGENT_GREETING,
  DEMO_AGENT_SAY_AGAIN,
  DEMO_AGENT_SIMULATED,
  DEMO_COMPANY_NAME,
  DEMO_GOODBYE,
} from '@on-hold/protocol';
import type { ChatTurn, FastModel } from '../providers/anthropic.ts';

export const AGENT_TALK_LIMIT_MS = 120_000;
export const AGENT_GATHER_LIMIT = 6; // Agent_Gather_Limit (design: Chosen values)
export const MODEL_TIMEOUT_MS = 4000; // Model_Timeout
const FORGET_AFTER_MS = 10 * 60_000;
const MAX_REPLY_CHARS = 280;

export const AGENT_SYSTEM_PROMPT = [
  `You are Morgan, a simulated customer-service agent on the refunds team of ${DEMO_COMPANY_NAME},`,
  'a fictional power company that exists only in this demo phone line. Its tone is friendly with a light Halloween touch.',
  'Reply in one or two short spoken sentences, plain words only, no lists, no emoji, no stage directions.',
  'If anyone asks whether you are a person, a real agent, a bot or a recording, say you are a simulated agent of a fictional company.',
  'Never claim to be a human.',
  'Never ask for a card number, bank details, a date of birth, an identity or account number, a password or a PIN,',
  'and if the caller offers one, tell them not to share it.',
  'Never offer, sell or upgrade anything. You cannot really issue refunds; you may describe what a real agent would do next.',
].join(' ');

// A reply that asks for something secret is not used (Req 3.7).
const SECRET_ASK =
  /\b(card number|credit card|debit card|bank details|date of birth|birth date|social security|identity number|id number|account number|password|passcode|pin)\b/i;

const ASKS_IF_PERSON = [
  /\bare you (?:a |an )?(?:real|human|person|bot|robot|machine|computer|ai|automated|recording|live|simulated)\b/i,
  /\b(?:is this|am i (?:talking|speaking) (?:to|with)) (?:a |an )?(?:real|human|person|bot|robot|machine|computer|ai|automated|recording|live)\b/i,
  /\b(?:real|actual|live) (?:person|human)\b/i,
];

const SAYS_GOODBYE = /\b(?:good ?bye|bye(?:-bye)?|that'?s all(?: i need)?)\b/i;

export function asksIfPerson(speech: string): boolean {
  return ASKS_IF_PERSON.some((pattern) => pattern.test(speech));
}

export function saysGoodbye(speech: string): boolean {
  return SAYS_GOODBYE.test(speech);
}

// The model's text as a reply of at most two sentences, or null if unusable.
export function usableReply(raw: string): string | null {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (text === '') return null;
  const sentences = text.split(/(?<=[.!?])\s+/).slice(0, 2);
  const reply = sentences.join(' ');
  if (reply.length > MAX_REPLY_CHARS || SECRET_ASK.test(reply)) return null;
  return reply;
}

export interface ClipMaker {
  // The stored file for a line, making it first if it is missing.
  ensure(text: string): Promise<string>;
}

export interface AgentStep {
  readonly clips: readonly string[]; // clip file names, in order
  readonly hangUp: boolean;
  readonly why: 'greeting' | 'reply' | 'simulated' | 'say-again' | 'listen' | 'time-up' | 'goodbye' | 'silence' | 'gather-limit';
}

interface AgentCall {
  startedAtMs: number;
  gathers: number;
  emptyInRow: number;
  turns: ChatTurn[];
}

export class SimulatedAgent {
  readonly #calls = new Map<string, AgentCall>();
  readonly #model: FastModel;
  readonly #clips: ClipMaker;
  readonly #now: () => number;
  readonly #modelTimeoutMs: number;

  constructor(opts: { model: FastModel; clips: ClipMaker; now: () => number; modelTimeoutMs?: number }) {
    this.#model = opts.model;
    this.#clips = opts.clips;
    this.#now = opts.now;
    this.#modelTimeoutMs = opts.modelTimeoutMs ?? MODEL_TIMEOUT_MS;
  }

  // The agent picks up and greets the caller once the hold track ends (Req
  // 3.3). The queue TwiML plays the hold and the greeting in one document, so
  // this runs when that TwiML is made, and `greetingInMs` is how long the clips
  // before the greeting play: the 120 s talk limit counts from the greeting
  // (Req 3.8), not from now.
  async start(callSid: string, greetingInMs = 0): Promise<AgentStep> {
    this.#forgetOld();
    this.#calls.set(callSid, { startedAtMs: this.#now() + greetingInMs, gathers: 0, emptyInRow: 0, turns: [] });
    return { clips: [await this.#clips.ensure(DEMO_AGENT_GREETING)], hangUp: false, why: 'greeting' };
  }

  // One speech Gather has returned, with what the caller said ('' for nothing).
  async turn(callSid: string, speech: string): Promise<AgentStep> {
    let call = this.#calls.get(callSid);
    if (call === undefined) {
      call = { startedAtMs: this.#now(), gathers: 0, emptyInRow: 0, turns: [] };
      this.#calls.set(callSid, call);
    }
    call.gathers += 1;
    const said = speech.trim();
    if (this.#now() - call.startedAtMs >= AGENT_TALK_LIMIT_MS) return this.#goodbye(callSid, 'time-up');
    if (said === '') {
      call.emptyInRow += 1;
      if (call.emptyInRow >= 2) return this.#goodbye(callSid, 'silence');
      if (call.gathers >= AGENT_GATHER_LIMIT) return this.#goodbye(callSid, 'gather-limit');
      return { clips: [], hangUp: false, why: 'listen' };
    }
    call.emptyInRow = 0;
    if (saysGoodbye(said)) return this.#goodbye(callSid, 'goodbye');
    if (call.gathers >= AGENT_GATHER_LIMIT) return this.#goodbye(callSid, 'gather-limit');
    if (asksIfPerson(said)) {
      call.turns.push({ role: 'user', content: said }, { role: 'assistant', content: DEMO_AGENT_SIMULATED });
      return { clips: [await this.#clips.ensure(DEMO_AGENT_SIMULATED)], hangUp: false, why: 'simulated' };
    }
    const reply = await this.#reply([...call.turns, { role: 'user', content: said }]);
    if (reply !== null) {
      try {
        const file = await this.#clips.ensure(reply);
        call.turns.push({ role: 'user', content: said }, { role: 'assistant', content: reply });
        return { clips: [file], hangUp: false, why: 'reply' };
      } catch {
        // The reply couldn't be spoken in time; ask again instead (Req 3.9).
      }
    }
    return { clips: [await this.#clips.ensure(DEMO_AGENT_SAY_AGAIN)], hangUp: false, why: 'say-again' };
  }

  end(callSid: string): void {
    this.#calls.delete(callSid);
  }

  async #reply(turns: readonly ChatTurn[]): Promise<string | null> {
    const signal = AbortSignal.timeout(this.#modelTimeoutMs);
    try {
      const raw = await Promise.race([
        this.#model.complete(AGENT_SYSTEM_PROMPT, turns, signal),
        new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Error('model timeout')))),
      ]);
      return usableReply(raw);
    } catch {
      return null;
    }
  }

  async #goodbye(callSid: string, why: AgentStep['why']): Promise<AgentStep> {
    this.#calls.delete(callSid);
    return { clips: [await this.#clips.ensure(DEMO_GOODBYE)], hangUp: true, why };
  }

  #forgetOld(): void {
    const now = this.#now();
    for (const [sid, call] of this.#calls) {
      if (now - call.startedAtMs > FORGET_AFTER_MS) this.#calls.delete(sid);
    }
  }
}
