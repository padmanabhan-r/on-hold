// TwiML for the demo helpline (call-engine Req 2.1–2.6, 3.1, 3.3, 3.5, 3.8).
// Pure: each function takes the request's facts and returns a TwiML string.
//
// Menu choices come only from <Gather input="dtmf"> (Req 2.3). The prompts
// are nested in the Gather, so a key pressed while a prompt plays is taken at
// once. https://www.twilio.com/docs/voice/twiml/gather
import twilio from 'twilio';
import { FIXED_CLIPS, HOLD_FILE } from './clips.ts';
import type { ClipVoice } from './voices.ts';
import { DEMO_MENUS, type MenuName } from './menus.ts';

const { VoiceResponse } = twilio.twiml;

// Seconds a menu waits for a key after its prompt ends.
export const MENU_GATHER_TIMEOUT_S = 6;
// Wrong or absent keys in a row before the helpline says goodbye, so a line
// left open never loops on the menu for ever.
export const MENU_MISS_LIMIT = 4;
// Seconds the agent waits for the caller to start speaking.
export const AGENT_GATHER_TIMEOUT_S = 5;

export interface HelplineContext {
  // The public URL of a stored clip, from its file name.
  readonly clipUrl: (file: string) => string;
  // The stored file name for a line of text, in the voice of whoever says it.
  readonly clipFile: (text: string, voice: ClipVoice) => string;
  // The absolute URL of a helpline route, with its query.
  readonly routeUrl: (path: string, query?: Readonly<Record<string, string | number>>) => string;
  // After the hold, hand the call to Morgan's ElevenLabs agent (eleven-agent.ts)
  // through /demo/agent/connect, instead of the helpline's own Gather loop.
  readonly agentHandOff?: boolean;
}

function fixed(name: string): string {
  const text = FIXED_CLIPS[name];
  if (text === undefined) throw new Error(`unknown clip ${name}`);
  return text;
}

function menuGather(
  ctx: HelplineContext,
  response: InstanceType<typeof VoiceResponse>,
  menu: MenuName,
  attempt: 0 | 1,
  misses: number,
  preface: readonly string[],
): void {
  const gather = response.gather({
    input: ['dtmf'],
    numDigits: 1,
    timeout: MENU_GATHER_TIMEOUT_S,
    actionOnEmptyResult: true,
    method: 'POST',
    action: ctx.routeUrl('/demo/menu', { menu, attempt, misses }),
  });
  for (const text of [...preface, DEMO_MENUS[menu].menu.prompt]) gather.play(ctx.clipUrl(ctx.clipFile(text, 'menu')));
}

// The call is answered: the fictional-company line, the greeting, then the
// main menu (Req 2.1).
export function answerTwiml(ctx: HelplineContext): string {
  const response = new VoiceResponse();
  menuGather(ctx, response, 'main', 0, 0, [fixed('fictional'), fixed('greeting')]);
  return response.toString();
}

export function menuTwiml(ctx: HelplineContext, menu: MenuName, attempt: 0 | 1, misses: number): string {
  const response = new VoiceResponse();
  menuGather(ctx, response, menu, attempt, misses, []);
  return response.toString();
}

export interface MenuChoice {
  readonly menu: MenuName;
  readonly attempt: 0 | 1;
  readonly misses: number;
  readonly digits: string; // '' when the Gather timed out
}

export type MenuOutcome =
  | { readonly kind: 'menu'; readonly menu: MenuName; readonly attempt: 0 | 1; readonly misses: number }
  | { readonly kind: 'closed'; readonly key: string; readonly from: MenuName }
  | { readonly kind: 'reason'; readonly attempt: 0 | 1 }
  | { readonly kind: 'goodbye' };

// Where a key (or no key) leads (Req 2.4–2.6, 3.1).
export function menuOutcome(choice: MenuChoice): MenuOutcome {
  const { menu: shape, next } = DEMO_MENUS[choice.menu];
  const offered = shape.options.some((o) => o.key === choice.digits);
  if (offered) {
    const target = next[choice.digits];
    if (target === 'reason') return { kind: 'reason', attempt: 0 };
    if (target !== undefined) return { kind: 'menu', menu: target, attempt: 0, misses: 0 };
    return { kind: 'closed', key: choice.digits, from: choice.menu };
  }
  const misses = choice.misses + 1;
  if (misses >= MENU_MISS_LIMIT) return { kind: 'goodbye' };
  // A wrong or absent key repeats the current menu once, then the main menu.
  if (choice.attempt === 0) return { kind: 'menu', menu: choice.menu, attempt: 1, misses };
  return { kind: 'menu', menu: 'main', attempt: 0, misses };
}

export function menuChoiceTwiml(ctx: HelplineContext, choice: MenuChoice): string {
  const outcome = menuOutcome(choice);
  switch (outcome.kind) {
    case 'menu':
      return menuTwiml(ctx, outcome.menu, outcome.attempt, outcome.misses);
    case 'closed': {
      // The dead end's line, then the main menu (Req 2.6).
      const response = new VoiceResponse();
      menuGather(ctx, response, 'main', 0, 0, [fixed(`closed-${outcome.from}-${outcome.key}`)]);
      return response.toString();
    }
    case 'reason':
      return reasonTwiml(ctx, outcome.attempt);
    case 'goodbye':
      return playThenHangUp(ctx, [ctx.clipFile(fixed('goodbye'), 'menu')]);
  }
}

// Seconds the reason step waits for the caller to start speaking: the
// assistant hears the prompt, chooses its words and has them spoken, which
// took about 3 to 4 s in the engine's timings.
export const REASON_GATHER_TIMEOUT_S = 8;

// Keys 2 then 1: the helpline asks what the refund is for and listens for
// speech (or a key), as a real phone system can.
export function reasonTwiml(ctx: HelplineContext, attempt: 0 | 1): string {
  const response = new VoiceResponse();
  const gather = response.gather({
    input: ['speech', 'dtmf'],
    timeout: REASON_GATHER_TIMEOUT_S,
    speechTimeout: 'auto',
    language: 'en-US',
    actionOnEmptyResult: true,
    method: 'POST',
    action: ctx.routeUrl('/demo/reason', { attempt }),
  });
  gather.play(ctx.clipUrl(ctx.clipFile(fixed('reason-prompt'), 'menu')));
  return response.toString();
}

// The caller's answer: a spoken (or keyed) answer is noted, then the queue.
// Nothing said asks once more, then puts the caller through anyway, so a
// caller who can't answer still reaches the team.
export function reasonAnswerTwiml(ctx: HelplineContext, answer: { readonly said: boolean; readonly attempt: 0 | 1 }): string {
  if (!answer.said && answer.attempt === 0) return reasonTwiml(ctx, 1);
  return queueTwiml(ctx, answer.said ? [ctx.clipFile(fixed('reason-noted'), 'menu')] : []);
}

// Whether a reason answer leads to the queue (and so the agent's greeting).
export function reasonLeadsToQueue(answer: { readonly said: boolean; readonly attempt: 0 | 1 }): boolean {
  return answer.said || answer.attempt === 1;
}

// After the reason: the queue message and the hold track, then the agent picks up
// with its greeting and listens for the caller's first turn (Req 3.1, 3.3,
// 3.5). All in one document, so no webhook round trip sits between the end of
// the hold and the greeting. The route starts the agent's clock (agent.ts).
export function queueTwiml(ctx: HelplineContext, before: readonly string[] = []): string {
  const response = new VoiceResponse();
  for (const file of before) response.play(ctx.clipUrl(file));
  response.play(ctx.clipUrl(ctx.clipFile(fixed('queue-intro'), 'menu')));
  response.play(ctx.clipUrl(HOLD_FILE));
  if (ctx.agentHandOff === true) response.redirect({ method: 'POST' }, ctx.routeUrl('/demo/agent/connect'));
  else addAgentListen(ctx, response, [ctx.clipFile(fixed('agent-greeting'), 'agent')]);
  return response.toString();
}

// The agent can't be reached: Morgan picks up with the stored greeting and the
// helpline's own Gather loop instead (agent.ts).
export function agentFallbackTwiml(ctx: HelplineContext): string {
  const response = new VoiceResponse();
  addAgentListen(ctx, response, [ctx.clipFile(fixed('agent-greeting'), 'agent')]);
  return response.toString();
}

// The agent says its clips, then listens for the caller's next turn (Req 3.5).
export function agentListenTwiml(ctx: HelplineContext, clipFiles: readonly string[]): string {
  const response = new VoiceResponse();
  addAgentListen(ctx, response, clipFiles);
  return response.toString();
}

function addAgentListen(ctx: HelplineContext, response: InstanceType<typeof VoiceResponse>, clipFiles: readonly string[]): void {
  for (const file of clipFiles) response.play(ctx.clipUrl(file));
  response.gather({
    input: ['speech'],
    timeout: AGENT_GATHER_TIMEOUT_S,
    speechTimeout: 'auto',
    language: 'en-US',
    actionOnEmptyResult: true,
    method: 'POST',
    action: ctx.routeUrl('/demo/agent/turn'),
  });
}

export function playThenHangUp(ctx: HelplineContext, clipFiles: readonly string[]): string {
  const response = new VoiceResponse();
  for (const file of clipFiles) response.play(ctx.clipUrl(file));
  response.hangup();
  return response.toString();
}
