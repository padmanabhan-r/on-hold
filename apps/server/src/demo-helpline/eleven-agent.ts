// Morgan as an ElevenLabs agent (owner, 1 Dec 2026: the person the caller
// joins should answer like a human, with natural turn-taking and
// interruptions, not a speech Gather and one clip per turn). After the hold,
// the demo helpline asks ElevenLabs to register the call and returns the TwiML
// it gives, which connects the helpline's leg to the agent over a WebSocket
// (<Connect><Stream>). If the agent can't be reached, the helpline falls back
// to its own Gather loop (agent.ts).
//
// The agent is made and kept up to date by scripts/setup-eleven-agent.ts from
// elevenAgentBody() below. The language model runs at ElevenLabs and is never
// a Claude model (Claude runs only on the owner's own Anthropic key); the
// prices are ElevenLabs' own calculator's, for this prompt.
// https://elevenlabs.io/docs/eleven-agents/phone-numbers/twilio-integration/register-call
// https://elevenlabs.io/docs/eleven-agents/api-reference/agents/create
import { DEMO_AGENT_GOODBYE, DEMO_AGENT_GREETING } from '@on-hold/protocol';
import { AGENT_SYSTEM_PROMPT, AGENT_TALK_LIMIT_MS } from './agent.ts';
import { DEFAULT_VOICE_IDS, VOICE_SETTINGS } from './voices.ts';

export const ELEVEN_AGENT_NAME = 'Cobweb Lane – Morgan';

// Made by scripts/setup-eleven-agent.ts on 1 Dec 2026; overridable in config
// (ELEVENLABS_DEMO_AGENT_ID, or "off" for the Gather loop).
export const DEFAULT_ELEVEN_AGENT_ID = 'agent_5901m8rh6psgfkhsyxk7gvzmewp8';

// Gemini 3.5 Flash-Lite: fast enough for live voice and about $0.0045 a
// minute for this prompt. Backups, if it is slow or down: also not Claude, and
// none that ElevenLabs lists as deprecated (gpt-4.1-nano was, 2 Dec 2026).
export const ELEVEN_AGENT_LLM = 'gemini-3.5-flash-lite';
export const ELEVEN_AGENT_BACKUP_LLMS: readonly string[] = ['gemini-3.1-flash-lite', 'gpt-5.4-nano'];
// Post-call analysis is not used, but it must not default to a Claude model either.
export const ELEVEN_AGENT_ANALYSIS_LLM = 'gemini-3.1-flash-lite';

export const REGISTER_CALL_URL = 'https://api.elevenlabs.io/v1/convai/twilio/register-call';
export const REGISTER_CALL_TIMEOUT_MS = 3000;

// Morgan's rules from agent.ts, plus what a live phone agent needs to know.
export function elevenAgentPrompt(): string {
  return [
    AGENT_SYSTEM_PROMPT,
    'Right after your greeting, an automated assistant will tell you it is calling for a customer who will join in a moment,',
    'and that the call may be transcribed. Answer it naturally, for example "Sure, no problem, I\'ll wait.",',
    'then wait quietly for the customer, who joins a moment later and tells you their issue.',
    'When the caller says goodbye or the issue is sorted, say a short friendly goodbye and end the call with the end_call tool.',
  ].join(' ');
}

export function elevenAgentBody() {
  const voice = VOICE_SETTINGS.agent;
  return {
    name: ELEVEN_AGENT_NAME,
    tags: ['on-hold', 'demo'],
    conversation_config: {
      asr: { user_input_audio_format: 'ulaw_8000' },
      turn: { turn_eagerness: 'patient', silence_end_call_timeout: 20 },
      tts: {
        voice_id: DEFAULT_VOICE_IDS.agent,
        model_id: 'eleven_v4_turbo',
        agent_output_audio_format: 'ulaw_8000',
        stability: voice.stability,
        similarity_boost: voice.similarity_boost,
      },
      conversation: { max_duration_seconds: AGENT_TALK_LIMIT_MS / 1000 },
      agent: {
        first_message: DEMO_AGENT_GREETING,
        language: 'en',
        max_conversation_duration_message: DEMO_AGENT_GOODBYE,
        prompt: {
          prompt: elevenAgentPrompt(),
          llm: ELEVEN_AGENT_LLM,
          temperature: 0.6,
          max_tokens: 150,
          backup_llm_config: { preference: 'override', order: [...ELEVEN_AGENT_BACKUP_LLMS] },
          built_in_tools: {
            end_call: {
              type: 'system',
              name: 'end_call',
              description: 'End the call after a short goodbye, when the caller says goodbye or the issue is sorted.',
              params: { system_tool_type: 'end_call' },
            },
          },
        },
      },
    },
    platform_settings: {
      analysis_llm: ELEVEN_AGENT_ANALYSIS_LLM,
      // Zero retention mode: no recording and no personal data kept. ElevenLabs
      // requires retention_days -1 with it (it then keeps nothing to retain).
      privacy: { record_voice: false, zero_retention_mode: true, retention_days: -1 },
    },
  };
}

export type ElevenAgentBody = ReturnType<typeof elevenAgentBody>;

// The TwiML that connects an answered call to the agent, or null if ElevenLabs
// gave an error, took too long or sent something that isn't TwiML.
export async function registerElevenCall(opts: {
  readonly apiKey: string;
  readonly agentId: string;
  readonly from: string;
  readonly to: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<string | null> {
  const doFetch = opts.fetch ?? fetch;
  try {
    const res = await doFetch(REGISTER_CALL_URL, {
      method: 'POST',
      headers: { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent_id: opts.agentId, from_number: opts.from, to_number: opts.to, direction: 'inbound' }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? REGISTER_CALL_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const twiml = (await res.text()).trim();
    return /<Response[\s>]/.test(twiml) && /<Connect[\s>]/.test(twiml) ? twiml : null;
  } catch {
    return null;
  }
}
