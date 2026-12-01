// HTTP routes of the demo helpline: the Twilio voice webhook for the
// Demo_Number, the menu, reason and agent Gather actions, and the clips. The caller
// (index.ts) has already checked the X-Twilio-Signature of every POST here.
import type { SimulatedAgent } from './agent.ts';
import { isMenuName } from './menus.ts';
import {
  agentFallbackTwiml,
  agentListenTwiml,
  answerTwiml,
  menuChoiceTwiml,
  playThenHangUp,
  reasonAnswerTwiml,
  reasonLeadsToQueue,
  type HelplineContext,
  type MenuChoice,
} from './twiml.ts';

export interface HelplineDeps {
  readonly ctx: HelplineContext;
  readonly agent: SimulatedAgent;
  // Milliseconds the noted line, the queue message and the hold track play
  // before the agent's greeting, from the stored clips' lengths (clips/manifest.json).
  readonly agentGreetingDelayMs: number;
  // Called for every answered call, with its SID and caller ID, so a run
  // call's inbound leg can be priced. Nothing else about the caller is kept.
  readonly onAnswer: (callSid: string, from: string) => void;
  // Registers the call with Morgan's ElevenLabs agent and gives the TwiML that
  // connects it, or null if the agent can't be reached (eleven-agent.ts).
  // Unset, the helpline runs its own Gather loop.
  readonly connectAgent?: ((from: string, to: string) => Promise<string | null>) | null;
}

export interface TwimlReply {
  readonly status: number;
  readonly body: string;
}

const twiml = (body: string): TwimlReply => ({ status: 200, body });

export async function helplineWebhook(
  deps: HelplineDeps,
  path: string,
  query: URLSearchParams,
  params: Readonly<Record<string, string>>,
): Promise<TwimlReply | null> {
  const callSid = params['CallSid'] ?? '';
  switch (path) {
    case '/demo/voice': {
      deps.onAnswer(callSid, params['From'] ?? '');
      return twiml(answerTwiml(deps.ctx));
    }
    case '/demo/menu': {
      const menu = query.get('menu') ?? '';
      const attempt = query.get('attempt') === '1' ? 1 : 0;
      const misses = Number(query.get('misses') ?? '0');
      if (!isMenuName(menu) || !Number.isInteger(misses) || misses < 0) return { status: 400, body: '' };
      const digits = /^[0-9*#]$/.test(params['Digits'] ?? '') ? (params['Digits'] ?? '') : '';
      const choice: MenuChoice = { menu, attempt, misses, digits };
      return twiml(menuChoiceTwiml(deps.ctx, choice));
    }
    case '/demo/reason': {
      const attempt = query.get('attempt') === '1' ? 1 : 0;
      const said = (params['SpeechResult'] ?? '').trim() !== '' || /^[0-9*#]+$/.test(params['Digits'] ?? '');
      const answer = { said, attempt } as const;
      // The queue TwiML ends with the agent's greeting, so the agent's call
      // starts here, its clock set to when the greeting will begin. With
      // nothing said the noted line is skipped and the greeting comes about
      // 1.5 s sooner, well inside the 120 s talk limit.
      if (reasonLeadsToQueue(answer) && deps.ctx.agentHandOff !== true) await deps.agent.start(callSid, deps.agentGreetingDelayMs);
      return twiml(reasonAnswerTwiml(deps.ctx, answer));
    }
    case '/demo/agent/connect': {
      // The hold is over: Morgan's ElevenLabs agent takes the call, or the
      // helpline's own loop does if the agent can't be reached.
      const connected = deps.connectAgent == null ? null : await deps.connectAgent(params['From'] ?? '', params['To'] ?? '');
      if (connected !== null) return twiml(connected);
      await deps.agent.start(callSid, 0);
      return twiml(agentFallbackTwiml(deps.ctx));
    }
    case '/demo/agent/turn': {
      const step = await deps.agent.turn(callSid, params['SpeechResult'] ?? '');
      return twiml(step.hangUp ? playThenHangUp(deps.ctx, step.clips) : agentListenTwiml(deps.ctx, step.clips));
    }
    default:
      return null;
  }
}
