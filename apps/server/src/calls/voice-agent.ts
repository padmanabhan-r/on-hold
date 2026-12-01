// The voice-assistant agent (owner, 1 Dec 2026: "instead of a TTS ... another
// ElevenLabs agent that is actually talking to the bot ... so that it sounds
// like a human"). When the line turns out to be a talking voice assistant
// (Apple's, Marriott's), the engine hands the conversation to this
// ElevenLabs agent, in the assistant's voice, whose one goal is to reach a
// person for the caller's reason. The engine stays in charge throughout: it
// keeps listening on the Listen_Stream, presses keypad menus itself, keys the
// Account_Number itself, and the moment its own recording-or-person check
// hears a person, or the line goes on hold, it replaces the call's TwiML,
// which ends the agent's <Connect><Stream>.
//
// What the agent is told for one call (ElevenLabs dynamic variables, never
// logged): the company's name, the caller's reason, whether an
// Account_Number exists (never the number itself, safety.md), the bot's last
// words and the reply the engine chose for them, which the agent opens with.
//
// The agent's language model runs at ElevenLabs and is never a Claude model
// (Claude runs only on the owner's own Anthropic key). The agent keeps no
// recording and no transcript (zero retention mode).
// https://elevenlabs.io/docs/eleven-agents/phone-numbers/twilio-integration/register-call
// https://elevenlabs.io/docs/eleven-agents/customization/tools/system-tools/play-keypad-touch-tone
// https://elevenlabs.io/docs/eleven-agents/customization/tools/system-tools/skip-turn
import { DEFAULT_VOICE_IDS, VOICE_SETTINGS } from '../demo-helpline/voices.ts';
import { ELEVEN_AGENT_ANALYSIS_LLM, ELEVEN_AGENT_BACKUP_LLMS, ELEVEN_AGENT_LLM, REGISTER_CALL_URL } from '../demo-helpline/eleven-agent.ts';

export const VOICE_AGENT_NAME = 'On Hold – voice assistant line';

// Made by scripts/setup-voice-agent.ts on 1 Dec 2026; overridable in config
// (ELEVENLABS_ASSISTANT_AGENT_ID, or "off" for the engine's own spoken answers).
export const DEFAULT_VOICE_AGENT_ID = 'agent_4901m8rs2hmcerxrdhhgc8bmacsc';

// The agent hands the call back on its own after this long; the engine also
// cuts it off at the queue, a person, a keypad menu it presses or the end.
export const VOICE_AGENT_MAX_SECONDS = 300;
export const VOICE_AGENT_CONNECT_TIMEOUT_MS = 3000;
// How many times one call may hand the line to the agent before the engine
// answers on its own for the rest of the call.
export const MAX_AGENT_CONNECTS = 3;

export function voiceAgentPrompt(): string {
  return [
    "You are On Hold's automated assistant. You are on a phone call to {{company}}, calling for a customer.",
    "The customer's reason for calling: {{reason}}",
    "You are talking with {{company}}'s automated voice assistant, a phone bot. It last said: {{bot_said}}",
    'Your one goal is to get the call through to a human agent who can help with the reason. You are not the customer.',
    'When you join, the bot may still be talking: never speak while it is talking, and never start your first reply',
    'until its turn has ended. Your first reply, when your turn comes (the bot has finished, or the line has gone quiet',
    'after its question): if this is not empty, say exactly this: "{{first_reply}}"; if it is empty, explain the reason in',
    'one natural sentence. If the bot has said nothing new since your last reply, call skip_turn and stay silent.',
    'How to talk:',
    'Before every reply, decide one thing: did the bot just finish asking you a question, or asking you to say, choose or',
    'press something? If not, call the skip_turn tool and say nothing at all. Statements, announcements, adverts, privacy',
    'notices, information ("Currently, text messaging is only available on US numbers"), advice ("Just so you know, the',
    'best way is online"), offers made without a question ("I can send you a text message"), "Okay.", "One moment.",',
    'thank-yous and hold music all get skip_turn and silence. Staying silent then matters more than answering.',
    'One exception: if the bot says it did not understand you ("I am not sure I understand. You can say things like..."),',
    'it is your turn: say the problem again in different, simpler words (for example "A new room booking in Chicago.").',
    '- Explain the problem first. Your first reply explains the reason clearly, in a natural sentence, for example',
    '  "I have a question about AppleCare+ coverage for my iPhone." Never open by asking for an agent.',
    '- Answer each question briefly (under 15 words), politely and truthfully, saying only what the reason states in so',
    '  many words. Never infer or invent: "my iPhone" does not say whether it is new or one already owned, when it was',
    '  bought, its model or its condition. Anything the reason does not state (membership, new or existing, dates, device',
    '  details) gets "I\'m not sure." A question offering a choice the reason does not settle ("a new iPhone or one you',
    '  already own?") gets "I\'m not sure.", never one of the options. Decline offers such as texts, links or call-backs:',
    '  "No, thank you."',
    '- You may ask to speak with an agent once in the whole call, at the right time only: when the bot offers a transfer',
    '  or an agent, says it cannot help, or offers self-service the caller does not need (a text, a link, the app) after',
    '  you have explained the problem, or after about two exchanges that got nowhere. Ask politely, in context, for',
    '  example "No, thank you. Could I speak with someone about this, please?" Before each reply, check your earlier',
    '  replies: once you have asked, do not mention an agent, a person or someone again; answer only what is asked.',
    '  Only if the bot later says it did not understand you, or asks again what you need, may you ask once more, in',
    '  different words. Never ask in two replies in a row, and never say the same sentence twice.',
    '- Count before you ask: if any reply of yours so far mentioned an agent, a person, a representative or someone, you',
    '  have asked already, so do not mention one again. When the bot itself is already routing you to an agent ("What',
    '  would you like to speak to our agents about?"), just explain the problem: do not ask for an agent there.',
    '  Example: Bot "What would you like to speak to our agents about?" You "I have a question about booking a room in',
    '  Chicago next month." Bot "Would you like me to send you a text?" You "No, thank you. Could I speak with someone',
    '  about this, please?" (only if you have not asked yet; otherwise just "No, thank you.").',
    '- Never give personal details: no names, phone numbers, email or postal addresses, card, bank or account numbers,',
    '  PINs, passwords, dates of birth or ID numbers.',
    '- If asked for an account, reference, customer or membership number: if {{has_account_number}} is yes, say only',
    '  "One moment, please." and then stay silent, because it will be entered for you. Otherwise say "I don\'t have that',
    '  to hand.", adding a request for an agent only if you have not asked for one yet.',
    '- If asked whether you are a person, a robot or a bot, say "I\'m an automated assistant calling for a customer."',
    '- If the bot asks you to press a key to reach the right team or a person, use play_keypad_touch_tone with that one',
    '  key. Never key anything else: no numbers, no codes. Decline surveys by pressing nothing and staying on the line.',
    '- If a real person comes on the line (they give their name, ask how they can help, or ask for your name), say only',
    '  "One moment, please." and then stay completely silent: the customer is being connected.',
    '- When the call is put on hold or music plays, stay silent.',
  ].join('\n');
}

export function voiceAgentBody() {
  const voice = VOICE_SETTINGS.assistant;
  return {
    name: VOICE_AGENT_NAME,
    tags: ['on-hold', 'voice-assistant'],
    conversation_config: {
      asr: { user_input_audio_format: 'ulaw_8000' },
      // Patient: a phone bot pauses mid-sentence; the agent waits for the end of
      // its turn, with no speculative reply started before the bot has finished
      // (Costco call 4f9931c). It joins silent, so when the bot has already
      // asked and is waiting, a short silence (turn_timeout, 2 s) is its turn to
      // give the first reply; after that, silence gets skip_turn (Apple call
      // eee1b729, where a fixed engine wait handed over as the bot re-prompted).
      turn: { turn_eagerness: 'patient', speculative_turn: false, turn_timeout: 2, silence_end_call_timeout: -1 },
      tts: {
        voice_id: DEFAULT_VOICE_IDS.assistant,
        model_id: 'eleven_v4_turbo',
        agent_output_audio_format: 'ulaw_8000',
        stability: voice.stability,
        similarity_boost: voice.similarity_boost,
      },
      conversation: { max_duration_seconds: VOICE_AGENT_MAX_SECONDS },
      agent: {
        // It joins silent and listens; its first reply comes on its own turn
        // detection, never over the bot (the prompt carries {{first_reply}}).
        first_message: '',
        // If the bot speaks over the agent, the agent stops and listens.
        disable_first_message_interruptions: false,
        language: 'en',
        dynamic_variables: {
          dynamic_variable_placeholders: { company: 'the company', reason: 'a customer-service question', bot_said: '', has_account_number: 'no', first_reply: '' },
        },
        prompt: {
          prompt: voiceAgentPrompt(),
          llm: ELEVEN_AGENT_LLM,
          temperature: 0.3,
          max_tokens: 80,
          backup_llm_config: { preference: 'override', order: [...ELEVEN_AGENT_BACKUP_LLMS] },
          built_in_tools: {
            play_keypad_touch_tone: {
              type: 'system',
              name: 'play_keypad_touch_tone',
              description: 'Press one keypad key when the bot asks you to press a key to reach the right team or a person.',
              params: { system_tool_type: 'play_keypad_touch_tone' },
            },
            skip_turn: {
              type: 'system',
              name: 'skip_turn',
              description: 'Say nothing this turn: the bot is still talking, or it made a statement rather than asking you something.',
              params: { system_tool_type: 'skip_turn' },
            },
          },
        },
      },
    },
    platform_settings: {
      analysis_llm: ELEVEN_AGENT_ANALYSIS_LLM,
      // No recording and nothing kept (zero retention mode needs retention_days -1).
      privacy: { record_voice: false, zero_retention_mode: true, retention_days: -1 },
    },
  };
}

export type VoiceAgentBody = ReturnType<typeof voiceAgentBody>;

// What one hand-off tells the agent. No Account_Number, no phone number of
// the caller's, nothing else about them: only what they typed for this call.
export interface VoiceAgentCall {
  readonly company: string;
  readonly reason: string;
  readonly botSaid: string;
  readonly firstReply: string;
  readonly hasAccountNumber: boolean;
}

export function voiceAgentVariables(call: VoiceAgentCall): Readonly<Record<string, string>> {
  const clip = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);
  return {
    company: clip(call.company, 80),
    reason: clip(call.reason, 300),
    bot_said: clip(call.botSaid, 600),
    first_reply: clip(call.firstReply, 200),
    has_account_number: call.hasAccountNumber ? 'yes' : 'no',
  };
}

// The register-call TwiML that connects the Live_Call's own leg to the agent,
// or null if ElevenLabs gave an error, took too long or sent something that
// isn't TwiML with a <Connect>.
export async function registerVoiceAgentCall(opts: {
  readonly apiKey: string;
  readonly agentId: string;
  readonly from: string; // the Assistant_Line
  readonly to: string; // the company's number on the Allow_List
  readonly call: VoiceAgentCall;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<string | null> {
  const doFetch = opts.fetch ?? fetch;
  try {
    const res = await doFetch(REGISTER_CALL_URL, {
      method: 'POST',
      headers: { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent_id: opts.agentId,
        from_number: opts.from,
        to_number: opts.to,
        direction: 'outbound',
        conversation_initiation_client_data: { dynamic_variables: voiceAgentVariables(opts.call) },
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? VOICE_AGENT_CONNECT_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const twiml = (await res.text()).trim();
    return /<Response[\s>]/.test(twiml) && /<Connect[\s>]/.test(twiml) && /<\/Response>\s*$/.test(twiml) ? twiml : null;
  } catch {
    return null;
  }
}
