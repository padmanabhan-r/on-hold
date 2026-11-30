// Starts the server: `pnpm --filter @on-hold/server start` (Node 24 runs the
// TypeScript directly). It refuses to start, naming the variable, when one is
// missing or malformed, and when a demo clip hasn't been generated yet.
import { SimulatedAgent } from './demo-helpline/agent.ts';
import {
  agentGreetingDelayMs,
  ClipStore,
  FIXED_CLIP_DIR,
  LIVE_CLIP_DIR,
  readManifest,
  TTS_MODEL_ID,
  TTS_OUTPUT_FORMAT,
} from './demo-helpline/clips.ts';
import { createApp } from './app.ts';
import { ConfigError, loadEnvFile, loadServerConfig, type ServerConfig } from './config.ts';
import { createLogger } from './log.ts';
import { anthropicFastModel } from './providers/anthropic.ts';
import { textToSpeech } from './providers/elevenlabs.ts';
import { isRunCall, recordInboundLeg } from './real-call-run/ledger.ts';

const LIVE_TTS_TIMEOUT_MS = 6000;

function start(): void {
  const log = createLogger();
  let config: ServerConfig;
  try {
    loadEnvFile();
    config = loadServerConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  const clips = new ClipStore({
    dirs: [LIVE_CLIP_DIR, FIXED_CLIP_DIR],
    voiceId: config.voiceId,
    maker: {
      // Only the agent's live replies are ever made here; every fixed line is stored.
      speak: async (text) =>
        (
          await textToSpeech({
            apiKey: config.elevenLabsApiKey,
            voiceId: config.voiceId,
            text,
            modelId: TTS_MODEL_ID,
            outputFormat: TTS_OUTPUT_FORMAT,
            signal: AbortSignal.timeout(LIVE_TTS_TIMEOUT_MS),
          })
        ).audio,
    },
  });
  const missing = clips.missingFixed();
  if (missing.length > 0) {
    console.error(
      `Refusing to start: no stored clip for ${missing.join(', ')} in this voice. ` +
        'Run `node apps/server/scripts/generate-clips.ts` first.',
    );
    process.exit(1);
  }

  // Read once here: after a new hold track, restart the server.
  const manifest = readManifest();
  const greetingDelayMs = manifest === null ? null : agentGreetingDelayMs(manifest);
  if (greetingDelayMs === null) {
    console.error(
      'Refusing to start: the clips manifest gives no length for the queue message or the hold track. ' +
        'Run `node apps/server/scripts/generate-clips.ts` first.',
    );
    process.exit(1);
  }

  const agent = new SimulatedAgent({ model: anthropicFastModel(config.anthropicApiKey), clips, now: Date.now });
  const server = createApp({
    authToken: config.twilioAuthToken,
    publicBaseUrl: config.publicBaseUrl,
    clips,
    agent,
    agentGreetingDelayMs: greetingDelayMs,
    log,
    now: Date.now,
    isRunCall: (sid) => isRunCall(sid),
    onAnswer: (callSid, from) => {
      log.info('demo helpline answered a call', { callSid });
      if (from === config.assistantNumber) recordInboundLeg({ sid: callSid, atMs: Date.now() });
    },
  });
  // Only on this machine; the tunnel brings Twilio's requests in.
  server.listen(config.port, '127.0.0.1', () => {
    log.info(`server listening on http://127.0.0.1:${config.port}, public at ${config.publicBaseUrl}`);
  });
  const stop = (): void => {
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start();
