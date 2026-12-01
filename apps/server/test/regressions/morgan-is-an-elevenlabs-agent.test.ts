// The owner's ask on 1 Dec 2026: the person the caller joins should answer like
// a human, with natural turn-taking, not a speech Gather and a clip per turn.
// After the hold, the helpline hands the call to an ElevenLabs agent (register
// call), and falls back to the old Gather loop if the agent can't be reached.
import { DEMO_AGENT_GREETING } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { AGENT_SYSTEM_PROMPT } from '../../src/demo-helpline/agent.ts';
import {
  ELEVEN_AGENT_BACKUP_LLMS,
  ELEVEN_AGENT_LLM,
  ELEVEN_AGENT_NAME,
  elevenAgentBody,
  registerElevenCall,
} from '../../src/demo-helpline/eleven-agent.ts';
import { SimulatedAgent } from '../../src/demo-helpline/agent.ts';
import { helplineWebhook } from '../../src/demo-helpline/routes.ts';
import { reasonAnswerTwiml } from '../../src/demo-helpline/twiml.ts';
import { DEFAULT_VOICE_IDS, VOICE_SETTINGS } from '../../src/demo-helpline/voices.ts';
import { clipStore, clipUrlFor, gatherAttributes, playedUrls, storedClipDir, TEST_BASE_URL, testContext } from '../support/helpline.ts';

describe("Morgan's ElevenLabs agent", () => {
  const body = elevenAgentBody();
  const agent = body.conversation_config.agent;

  it("speaks as Morgan, in Morgan's own voice, on the phone line's audio", () => {
    expect(body.name).toBe(ELEVEN_AGENT_NAME);
    expect(agent.first_message).toBe(DEMO_AGENT_GREETING);
    expect(body.conversation_config.tts).toMatchObject({ voice_id: DEFAULT_VOICE_IDS.agent, agent_output_audio_format: 'ulaw_8000', stability: VOICE_SETTINGS.agent.stability });
    expect(body.conversation_config.asr.user_input_audio_format).toBe('ulaw_8000');
  });

  it('keeps the in-character rules, answers the notice, and stays within 120 s with an end-call tool', () => {
    expect(agent.prompt.prompt).toContain(AGENT_SYSTEM_PROMPT);
    expect(agent.prompt.prompt).toMatch(/automated assistant/i);
    expect(body.conversation_config.conversation.max_duration_seconds).toBe(120);
    expect(agent.max_conversation_duration_message).not.toBe('');
    expect(agent.prompt.built_in_tools.end_call.params.system_tool_type).toBe('end_call');
  });

  it('never runs a Claude model through ElevenLabs, not even as a backup or for analysis', () => {
    const models = [ELEVEN_AGENT_LLM, ...ELEVEN_AGENT_BACKUP_LLMS, agent.prompt.llm, ...agent.prompt.backup_llm_config.order, body.platform_settings.analysis_llm];
    for (const model of models) expect(model).not.toMatch(/claude/i);
    expect(agent.prompt.backup_llm_config.preference).toBe('override');
  });

  it('keeps no recording and no personal data (zero retention mode)', () => {
    expect(body.platform_settings.privacy).toMatchObject({ record_voice: false, zero_retention_mode: true });
  });
});

describe('handing the call to the agent', () => {
  it('ends the hold with a redirect to the hand-off route instead of a Gather', () => {
    const ctx = { ...testContext(clipStore([storedClipDir()])), agentHandOff: true };
    const twiml = reasonAnswerTwiml(ctx, { said: true, attempt: 0 });
    expect(twiml).toContain(`<Redirect method="POST">${TEST_BASE_URL}/demo/agent/connect</Redirect>`);
    expect(gatherAttributes(twiml)).toBeNull();
    expect(playedUrls(twiml).some((url) => url.includes('hold.mp3'))).toBe(true);
  });

  it("asks ElevenLabs to register the call and returns its TwiML, and gives null when it can't", async () => {
    const seen: { url: string; body: unknown }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)) });
      return new Response('<?xml version="1.0"?><Response><Connect><Stream url="wss://example.test/agent"/></Connect></Response>', { status: 200 });
    }) as typeof fetch;
    const twiml = await registerElevenCall({ apiKey: 'k', agentId: 'agent_x', from: '+1XXXXXXXXX0', to: '+1XXXXXXXXX1', fetch: ok, timeoutMs: 1000 });
    expect(twiml).toContain('<Connect>');
    expect(seen[0]?.url).toBe('https://api.elevenlabs.io/v1/convai/twilio/register-call');
    expect(seen[0]?.body).toMatchObject({ agent_id: 'agent_x', from_number: '+1XXXXXXXXX0', to_number: '+1XXXXXXXXX1', direction: 'inbound' });
    const failing = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    expect(await registerElevenCall({ apiKey: 'k', agentId: 'agent_x', from: '+1', to: '+1', fetch: failing, timeoutMs: 1000 })).toBeNull();
    const notTwiml = (async () => new Response('{"ok":true}', { status: 200 })) as unknown as typeof fetch;
    expect(await registerElevenCall({ apiKey: 'k', agentId: 'agent_x', from: '+1', to: '+1', fetch: notTwiml, timeoutMs: 1000 })).toBeNull();
  });

  describe('the connect route', () => {
    const CONNECT = '<?xml version="1.0"?><Response><Connect><Stream url="wss://example.test/agent"/></Connect></Response>';
    function deps(connect: ((from: string, to: string) => Promise<string | null>) | null) {
      const store = clipStore([storedClipDir()]);
      const started: string[] = [];
      const agent = new SimulatedAgent({ model: { complete: async () => 'Sure.' }, clips: store, now: () => 0 });
      const start = agent.start.bind(agent);
      agent.start = async (sid: string, inMs?: number) => (started.push(sid), start(sid, inMs));
      return { started, deps: { ctx: { ...testContext(store), agentHandOff: true }, agent, agentGreetingDelayMs: 0, onAnswer: () => {}, connectAgent: connect } };
    }

    it('returns the agent TwiML, with the call From and To passed on', async () => {
      const seen: string[][] = [];
      const { deps: d, started } = deps(async (from, to) => (seen.push([from, to]), CONNECT));
      const reply = await helplineWebhook(d, '/demo/agent/connect', new URLSearchParams(), { CallSid: 'CA1', From: '+1XXXXXXXXX0', To: '+1XXXXXXXXX1' });
      expect(reply?.body).toBe(CONNECT);
      expect(seen).toEqual([['+1XXXXXXXXX0', '+1XXXXXXXXX1']]);
      expect(started).toEqual([]);
    });

    it("falls back to Morgan's stored greeting and the Gather loop when the agent can't be reached", async () => {
      const { deps: d, started } = deps(async () => null);
      const reply = await helplineWebhook(d, '/demo/agent/connect', new URLSearchParams(), { CallSid: 'CA2', From: '+1', To: '+1' });
      expect(playedUrls(reply?.body ?? '')).toEqual([clipUrlFor(DEMO_AGENT_GREETING, 'agent')]);
      expect(gatherAttributes(reply?.body ?? '')?.['action']).toBe(`${TEST_BASE_URL}/demo/agent/turn`);
      expect(started).toEqual(['CA2']);
    });

    it('does not start the stored-clip agent when the reason leads to the hand-off', async () => {
      const { deps: d, started } = deps(async () => CONNECT);
      await helplineWebhook(d, '/demo/reason', new URLSearchParams({ attempt: '0' }), { CallSid: 'CA3', SpeechResult: 'A double charge' });
      expect(started).toEqual([]);
    });
  });
});
