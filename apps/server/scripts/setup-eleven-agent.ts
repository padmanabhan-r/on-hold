// Hand-run, never in CI: makes Morgan's ElevenLabs agent, or brings it up to
// date with elevenAgentBody() if one with the same name exists already.
//
//   node apps/server/scripts/setup-eleven-agent.ts
//
// Needs ELEVENLABS_API_KEY (from .env or the shell); never prints it. Calls
// only ElevenLabs. Prints the agent's ID, which the server uses unless
// ELEVENLABS_DEMO_AGENT_ID says otherwise.
// https://elevenlabs.io/docs/eleven-agents/api-reference/agents/create
// https://elevenlabs.io/docs/eleven-agents/api-reference/agents/update
import { ConfigError, loadClipConfig, loadEnvFile } from '../src/config.ts';
import { ELEVEN_AGENT_NAME, elevenAgentBody } from '../src/demo-helpline/eleven-agent.ts';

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
  const found = await call(key, 'GET', `${API}?search=${encodeURIComponent(ELEVEN_AGENT_NAME)}&page_size=10`);
  if (found.status !== 200) {
    console.error(`Could not list agents (HTTP ${found.status}).`);
    return 1;
  }
  const agents = (found.json['agents'] as { agent_id: string; name: string }[] | undefined) ?? [];
  const existing = agents.find((a) => a.name === ELEVEN_AGENT_NAME);
  const body = elevenAgentBody();
  const result = existing === undefined ? await call(key, 'POST', `${API}/create`, body) : await call(key, 'PATCH', `${API}/${existing.agent_id}`, body);
  if (result.status !== 200) {
    console.error(`ElevenLabs refused the agent (HTTP ${result.status}): ${JSON.stringify(result.json).slice(0, 800)}`);
    return 1;
  }
  const agentId = existing?.agent_id ?? String(result.json['agent_id'] ?? '');
  // Read it back, to show what ElevenLabs kept.
  const kept = await call(key, 'GET', `${API}/${agentId}`);
  const cc = kept.json['conversation_config'] as Record<string, Record<string, unknown>> | undefined;
  const ps = kept.json['platform_settings'] as Record<string, Record<string, unknown>> | undefined;
  const prompt = (cc?.['agent']?.['prompt'] ?? {}) as Record<string, unknown>;
  console.log(`${existing === undefined ? 'Made' : 'Updated'} "${ELEVEN_AGENT_NAME}": ${agentId}`);
  console.log(`  LLM ${String(prompt['llm'])}, backups ${JSON.stringify(prompt['backup_llm_config'])}`);
  console.log(`  voice ${String(cc?.['tts']?.['voice_id'])}, ${String(cc?.['tts']?.['model_id'])}, out ${String(cc?.['tts']?.['agent_output_audio_format'])}, in ${String(cc?.['asr']?.['user_input_audio_format'])}`);
  console.log(`  max ${String(cc?.['conversation']?.['max_duration_seconds'])} s; privacy ${JSON.stringify(ps?.['privacy'])}`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : `setup-eleven-agent failed: ${String(error)}`);
  process.exitCode = 1;
}
