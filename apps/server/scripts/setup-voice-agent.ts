// Hand-run, never in CI: makes the voice-assistant agent (calls/voice-agent.ts)
// on ElevenLabs, or brings it up to date if one with the same name exists.
//
//   node apps/server/scripts/setup-voice-agent.ts
//
// Needs ELEVENLABS_API_KEY (from .env or the shell); never prints it. Calls
// only ElevenLabs. Prints the agent's ID, which the server uses unless
// ELEVENLABS_ASSISTANT_AGENT_ID says otherwise.
// https://elevenlabs.io/docs/eleven-agents/api-reference/agents/create
// https://elevenlabs.io/docs/eleven-agents/api-reference/agents/update
import { ConfigError, loadClipConfig, loadEnvFile } from '../src/config.ts';
import { VOICE_AGENT_NAME, voiceAgentBody } from '../src/calls/voice-agent.ts';

const API = 'https://api.elevenlabs.io/v1/convai/agents';

async function call(apiKey: string, method: string, url: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(url, {
    method,
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { text: text.slice(0, 300) };
  }
  return { status: res.status, json };
}

async function main(): Promise<number> {
  loadEnvFile();
  const { elevenLabsApiKey: key } = loadClipConfig();
  const found = await call(key, 'GET', `${API}?search=${encodeURIComponent(VOICE_AGENT_NAME)}&page_size=10`);
  if (found.status !== 200) {
    console.error(`Could not list agents (HTTP ${found.status}).`);
    return 1;
  }
  const agents = (found.json['agents'] as { agent_id: string; name: string }[] | undefined) ?? [];
  const existing = agents.find((a) => a.name === VOICE_AGENT_NAME);
  const body = voiceAgentBody();
  const result = existing === undefined ? await call(key, 'POST', `${API}/create`, body) : await call(key, 'PATCH', `${API}/${existing.agent_id}`, body);
  if (result.status !== 200) {
    console.error(`ElevenLabs refused the agent (HTTP ${result.status}): ${JSON.stringify(result.json).slice(0, 1200)}`);
    return 1;
  }
  const agentId = existing?.agent_id ?? String(result.json['agent_id'] ?? '');
  // ElevenLabs drops the system tools when they come in the same request as a
  // client tool (seen 1 Dec 2026: skip_turn was lost), so set them on their own.
  const prompt0 = (body as { conversation_config: { agent: { prompt: { built_in_tools: unknown } } } }).conversation_config.agent.prompt;
  const systemTools = await call(key, 'PATCH', `${API}/${agentId}`, { conversation_config: { agent: { prompt: { built_in_tools: prompt0.built_in_tools } } } });
  if (systemTools.status !== 200) {
    console.error(`ElevenLabs refused the agent's system tools (HTTP ${systemTools.status}).`);
    return 1;
  }
  // Read it back, to show what ElevenLabs kept.
  const kept = await call(key, 'GET', `${API}/${agentId}`);
  const cc = kept.json['conversation_config'] as Record<string, Record<string, unknown>> | undefined;
  const ps = kept.json['platform_settings'] as Record<string, Record<string, unknown>> | undefined;
  const prompt = (cc?.['agent']?.['prompt'] ?? {}) as Record<string, unknown>;
  const tools = Object.keys((prompt['built_in_tools'] ?? {}) as Record<string, unknown>).filter((k) => ((prompt['built_in_tools'] as Record<string, unknown>)[k] ?? null) !== null);
  console.log(`${existing === undefined ? 'Made' : 'Updated'} "${VOICE_AGENT_NAME}": ${agentId}`);
  console.log(`  LLM ${String(prompt['llm'])}, backups ${JSON.stringify(prompt['backup_llm_config'])}`);
  console.log(`  tools ${[...tools, ...((prompt['tools'] as { name?: string }[] | undefined) ?? []).map((t) => String(t.name))].join(', ')}; first message ${JSON.stringify(cc?.['agent']?.['first_message'])}`);
  console.log(`  voice ${String(cc?.['tts']?.['voice_id'])}, ${String(cc?.['tts']?.['model_id'])}, out ${String(cc?.['tts']?.['agent_output_audio_format'])}, in ${String(cc?.['asr']?.['user_input_audio_format'])}`);
  console.log(`  turn ${JSON.stringify(cc?.['turn'])}; max ${String(cc?.['conversation']?.['max_duration_seconds'])} s; privacy ${JSON.stringify(ps?.['privacy'])}`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : `setup-voice-agent failed: ${String(error)}`);
  process.exitCode = 1;
}
