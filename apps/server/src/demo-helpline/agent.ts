// The Simulated_Agent (call-engine Req 3.3, 3.5–3.9): "Morgan" on the refunds
// team of the fictional company. It answers each caller turn with at most two
// sentences from the Fast_Model, spoken as a clip in Morgan's voice, and stays
// in character: it handles the caller's issue inside the story and never says
// what a real agent would do. It says it is a simulated agent of a fictional
// company if sincerely asked, asks for nothing secret,
// sells nothing, and ends the call with one goodbye line after 120 s, a
// goodbye from the caller, two empty turns in a row or six Gathers.
//
// What the caller says is kept in memory for the length of the call only.
import {
  DEMO_AGENT_GOODBYE,
  DEMO_AGENT_GREETING,
  DEMO_AGENT_SAY_AGAIN,
  DEMO_AGENT_SIMULATED,
  DEMO_COMPANY_NAME,
} from '@on-hold/protocol';
import type { ChatTurn, FastModel } from '../providers/anthropic.ts';
import type { ClipVoice } from './voices.ts';

export const AGENT_TALK_LIMIT_MS = 120_000;
export const AGENT_GATHER_LIMIT = 6; // Agent_Gather_Limit (design: Chosen values)
export const MODEL_TIMEOUT_MS = 4000; // Model_Timeout
const FORGET_AFTER_MS = 10 * 60_000;
const MAX_REPLY_CHARS = 280;

export const AGENT_SYSTEM_PROMPT = [
  `You are Morgan, on the refunds team of ${DEMO_COMPANY_NAME}, a fictional power company in this demo phone line.`,
  'The caller has just been put through to you, and you are the person they wanted to reach. Stay in character as Morgan the whole call.',
  'Talk like a relaxed, friendly person on the phone: short, casual spoken sentences, small natural touches',
  '("Sure, let me pull that up.", "Okay, I can see it here."), plain words only, no lists, no emoji, no stage directions.',
  'Their account is already open in front of you, so never ask them for anything to find it.',
  'Handle their issue yourself inside the story: find the problem on their bill, sort it out (for a double charge, put the extra',
  'one through as a refund and say it takes about five working days), and ask one sensible follow-up if you need to.',
  'Never say what a real agent, a real person or a real company would do, and never mention being a demo, a simulation or a script,',
  'unless the caller sincerely asks whether you are a person, a real agent, a bot or a recording: then say honestly that you are',
  'a simulated agent of a fictional company, and that you are happy to keep helping. Never claim to be a human.',
  'Never ask for a card number, bank details, a date of birth, an identity or account number, a password or a PIN;',
  "and do not bring them up yourself. If the caller offers one or asks if you need it, say no, you don't need it.",
  'Never offer, sell or upgrade anything. Reply in one or two short sentences.',
].join(' ');

// A reply that steps out of character, saying what a real agent or person
// would do, is not used: Morgan asks again instead (owner, 1 Dec 2026).
export const OUT_OF_CHARACTER = /\b(?:a |the )?real (?:person|agent|human|representative)\b|\bwould (?:normally|usually) (?:do|handle)\b|\bin a real call\b/i;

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

// True when a sentence names something secret without saying it isn't needed:
// "What's your card number?" is an ask; "No, you don't need your card number" is not.
const NOT_NEEDED = /\b(?:don'?t|do not|doesn'?t|won'?t|never|no need to|not) (?:need|have to|share|give|read|say|send|ask)\b|\bwithout (?:it|them|that|those|your)\b/i;
export function asksForSecret(reply: string): boolean {
  return reply.split(/(?<=[.!?])\s+/).some((sentence) => SECRET_ASK.test(sentence) && !NOT_NEEDED.test(sentence));
}

// The model's text as a reply of at most two sentences, or null if unusable.
export function usableReply(raw: string): string | null {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (text === '') return null;
  const sentences = text.split(/(?<=[.!?])\s+/).slice(0, 2);
  const reply = sentences.join(' ');
  if (reply.length > MAX_REPLY_CHARS || asksForSecret(reply) || OUT_OF_CHARACTER.test(reply)) return null;
  return reply;
}

export interface ClipMaker {
  // The stored file for a line in a voice, making it first if it is missing.
  ensure(text: string, voice: ClipVoice): Promise<string>;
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
    return { clips: [await this.#clips.ensure(DEMO_AGENT_GREETING, 'agent')], hangUp: false, why: 'greeting' };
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
      return { clips: [await this.#clips.ensure(DEMO_AGENT_SIMULATED, 'agent')], hangUp: false, why: 'simulated' };
    }
    const reply = await this.#reply([...call.turns, { role: 'user', content: said }]);
    if (reply !== null) {
      try {
        const file = await this.#clips.ensure(reply, 'agent');
        call.turns.push({ role: 'user', content: said }, { role: 'assistant', content: reply });
        return { clips: [file], hangUp: false, why: 'reply' };
      } catch {
        // The reply couldn't be spoken in time; ask again instead (Req 3.9).
      }
    }
    return { clips: [await this.#clips.ensure(DEMO_AGENT_SAY_AGAIN, 'agent')], hangUp: false, why: 'say-again' };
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
    return { clips: [await this.#clips.ensure(DEMO_AGENT_GOODBYE, 'agent')], hangUp: true, why };
  }

  #forgetOld(): void {
    const now = this.#now();
    for (const [sid, call] of this.#calls) {
      if (now - call.startedAtMs > FORGET_AFTER_MS) this.#calls.delete(sid);
    }
  }
}
