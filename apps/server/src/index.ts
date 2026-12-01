// Starts the server: `pnpm --filter @on-hold/server start` (Node 24 runs the
// TypeScript directly). It refuses to start, naming the variable, when one is
// missing or malformed, and when a demo clip hasn't been generated yet.
import { SimulatedAgent } from './demo-helpline/agent.ts';
import { registerElevenCall } from './demo-helpline/eleven-agent.ts';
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
import { ConfigError, loadCompanyList, loadEnvFile, loadServerConfig, REPO_ROOT, type ServerConfig } from './config.ts';
import { CompanyListError, type CompanyEntry } from './calls/company-list.ts';
import { createLogger } from './log.ts';
import { anthropicFastModel } from './providers/anthropic.ts';
import { textToSpeech } from './providers/elevenlabs.ts';
import { ONCE_CLIP_PATH, OnceClips } from './calls/once-clips.ts';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Caps, DEFAULT_CAPS } from './limits/caps.ts';
import { clientIpFor } from './limits/client-ip.ts';
import { MemoryCounterStore, type CounterStore } from './limits/counters.ts';
import {
  API_PER_MINUTE_PER_IP,
  CODES_PER_MINUTE_PER_NUMBER,
  RateLimiter,
  REQUESTS_PER_MINUTE_PER_IP,
  START_PER_MINUTE_PER_IP,
  TOKEN_PER_MINUTE_PER_IP,
  WEBHOOKS_PER_MINUTE,
} from './limits/rate-limit.ts';
import { twilioUsd } from './calls/cost.ts';
import { Accounts } from './accounts/accounts.ts';
import { MemoryAccountStore, type AccountStore } from './accounts/store.ts';
import { twilioVerify } from './providers/twilio-verify.ts';
import { JOIN_PROMPT_TEXT } from './demo-helpline/clips.ts';
import { ACCESS_TOKEN_TTL_S, voiceAccessToken } from './calls/access-token.ts';
import { allowList, companyByNumber, listedCompanies } from './calls/allow-list.ts';
import { EventLog } from './calls/event-log.ts';
import { engineUrls } from './calls/http.ts';
import { anonymousId } from './calls/identity.ts';
import { CallRunner } from './calls/runner.ts';
import { voiceAgentVariables } from './calls/voice-agent.ts';
import { AgentBridges, bridgeTwiml, voiceAgentSignedUrl, type BridgeSocket } from './calls/agent-bridge.ts';
import { WebSocket } from 'ws';
import { InboundLegs, watchPrice } from './calls/pricing.ts';
import { DEMO_COMPANY } from './calls/state.ts';
import { MemoryCallRecords, type StoredCallRecords } from './calls/records.ts';
import { ENGINE_CLIP_TEXT } from './demo-helpline/clips.ts';
import { anthropicModels } from './providers/anthropic.ts';
import { elevenLabsStt } from './providers/elevenlabs-stt.ts';
import type { MenuStore } from './providers/ports.ts';
import { FileMenuStore } from './providers/store.ts';
import { TwilioCallControl, twilioApis } from './providers/twilio.ts';
import { gatedCallControl } from './real-call-run/gated-control.ts';
import { isRunCall, recordInboundLeg, RUN_DIR } from './real-call-run/ledger.ts';

const LIVE_TTS_TIMEOUT_MS = 6000;
const WEB_LIVE_DIR = join(REPO_ROOT, 'apps/web/dist-live');
const TICK_MS = 200;
// The Cap counters: DynamoDB once deployed (COUNTERS_TABLE), else in memory.
// The AWS SDK is loaded only when it is used.
async function counterStore(counters: ServerConfig['counters']): Promise<CounterStore> {
  if (counters === null) return new MemoryCounterStore(Date.now);
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoCounterStore } = await import('./providers/dynamo-counters.ts');
  return new DynamoCounterStore(new DynamoDBClient({ region: counters.region }), counters.table, Date.now);
}

// Accounts: DynamoDB once deployed (ACCOUNTS_TABLE), else in memory.
async function accountStore(table: { readonly name: string; readonly region: string } | null): Promise<AccountStore> {
  if (table === null) return new MemoryAccountStore();
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoAccountStore } = await import('./providers/dynamo-accounts.ts');
  return new DynamoAccountStore(new DynamoDBClient({ region: table.region }), table.name);
}

// The menu trees: DynamoDB once deployed (MENUS_TABLE), read in full at
// start-up; else one file per tree under apps/server/data/.
type LoadedMenuStore = MenuStore & { readonly unreadable: readonly string[]; flush?: () => Promise<void> };
async function menuStore(table: ServerConfig['menus'], onWriteError: (error: unknown) => void): Promise<LoadedMenuStore> {
  if (table === null) return new FileMenuStore();
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoMenuStore } = await import('./providers/dynamo-menus.ts');
  return DynamoMenuStore.load(new DynamoDBClient({ region: table.region }), table.table, onWriteError);
}

// The Call_Records: DynamoDB once deployed (CALLS_TABLE), with TTL on the
// transcripts; else in memory, with an hourly sweep.
async function callRecords(table: ServerConfig['calls'], onWriteError: (error: unknown) => void): Promise<StoredCallRecords> {
  if (table === null) return new MemoryCallRecords();
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoCallRecords } = await import('./providers/dynamo-records.ts');
  return new DynamoCallRecords(new DynamoDBClient({ region: table.region }), table.table, onWriteError);
}

async function start(): Promise<void> {
  const log = createLogger();
  let config: ServerConfig;
  let companies: readonly CompanyEntry[];
  try {
    loadEnvFile();
    config = loadServerConfig();
    companies = loadCompanyList();
  } catch (error) {
    if (error instanceof ConfigError || error instanceof CompanyListError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  const clips = new ClipStore({
    dirs: [LIVE_CLIP_DIR, FIXED_CLIP_DIR],
    voices: config.voices,
    maker: {
      // Only the agent's live replies and the assistant's spoken menu answers
      // are ever made here; every fixed line is stored.
      speak: async (text, voice) =>
        (
          await textToSpeech({
            apiKey: config.elevenLabsApiKey,
            voiceId: voice.id,
            voiceSettings: { ...voice.settings },
            text,
            modelId: TTS_MODEL_ID,
            outputFormat: TTS_OUTPUT_FORMAT,
            signal: AbortSignal.timeout(LIVE_TTS_TIMEOUT_MS),
          })
        ).audio,
    },
  });
  // The caller's Account_Number said to a menu: made for that call in the
  // assistant's voice and kept in memory only, never stored (safety.md).
  const onceClips = new OnceClips(async (text) => {
    const voice = config.voices.assistant;
    return (
      await textToSpeech({
        apiKey: config.elevenLabsApiKey,
        voiceId: voice.id,
        voiceSettings: { ...voice.settings },
        text,
        modelId: TTS_MODEL_ID,
        outputFormat: TTS_OUTPUT_FORMAT,
        signal: AbortSignal.timeout(LIVE_TTS_TIMEOUT_MS),
      })
    ).audio;
  });
  const missing = clips.missingFixed();
  if (missing.length > 0) {
    console.error(
      `Refusing to start: no stored clip for ${missing.join(', ')} in its voice. ` +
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

  // Sign-in and the phone ring (task 15), when SESSION_SECRET is set. The
  // phone ring says its "press 1" in the Voice, so that clip must be stored.
  if (config.accounts !== null && !clips.has(JOIN_PROMPT_TEXT, 'assistant')) {
    console.error('Refusing to start: sign-in is set up but the phone ring\'s clip is not stored. Run `node apps/server/scripts/generate-clips.ts --phone-join` first.');
    process.exit(1);
  }
  const accounts =
    config.accounts === null
      ? null
      : new Accounts(
          await accountStore(config.accounts.table),
          {
            secret: config.accounts.secret,
            verify: config.accounts.verifyServiceSid === null ? null : twilioVerify(config.twilioAccountSid, config.twilioAuthToken, config.accounts.verifyServiceSid),
            reviewer: config.accounts.reviewer,
            ownerPhone: config.accounts.ownerPhone,
          },
          Date.now,
          log,
        );

  const agent = new SimulatedAgent({ model: anthropicFastModel(config.anthropicApiKey), clips, now: Date.now });
  // The Call_Engine.
  const urls = engineUrls(config.publicBaseUrl);
  const control = new TwilioCallControl({
    accountSid: config.twilioAccountSid,
    authToken: config.twilioAuthToken,
    urls,
    statusCallback: urls.status,
    callerId: config.assistantNumber,
    clipUrl: (clip) =>
      clip.name === 'account'
        ? onceClips.make(clip.text ?? '').then((file) => `${config.publicBaseUrl}${ONCE_CLIP_PATH}${file}`)
        : clip.name === 'phrase'
          ? clips.ensure(clip.text, 'assistant').then((file) => `${config.publicBaseUrl}/clips/${file}`)
          : `${config.publicBaseUrl}/clips/${clips.fileName(ENGINE_CLIP_TEXT[clip.name], 'assistant')}`,
  });
  // The Allow_List: the demo helpline and the company list (task 12).
  const listSource = { demoNumber: config.demoNumber, companies };
  if (companies.length > 0) log.info('company list loaded', { companies: companies.length });
  const store = await menuStore(config.menus, (error) => log.warn('a menu tree could not be saved', { error: String(error) }));
  for (const name of store.unreadable) log.warn('a stored menu tree could not be read and is left out', { file: name });
  // With REAL_CALL_RUN set (a laptop run, never the deployed server), every
  // Live_Call is part of the Real_Call_Run: it goes through the run's spend
  // gate, and its Call_Events are written to the git-ignored run folder.
  const realCallRun = config.realCallRun;
  if (realCallRun) log.info('real call run: every call goes through the spend gate');
  const events = new EventLog({ log, now: Date.now, runDir: realCallRun ? RUN_DIR : null });
  const records = await callRecords(config.calls, (error) => log.warn('a call record could not be saved', { error: String(error) }));
  const caps = new Caps(await counterStore(config.counters), Date.now, {
    ...DEFAULT_CAPS,
    dailyTwilioLimitUsd: config.dailyTwilioLimitUsd,
    serviceMinutesPerDay: config.serviceMinutesPerDay,
  });
  const clientIp = clientIpFor(config.trustedProxy);
  const capFailed = (error: unknown): void => log.warn('a cap counter could not be updated', { error: String(error) });
  const callApi = twilioApis(config.twilioAccountSid, config.twilioAuthToken);
  const inboundLegs = new InboundLegs();
  // Transcript lines go when their Retention_Period ends (Req 10.10, safety.md).
  const sweep = (): void => {
    const swept = records.sweep(Date.now());
    const removed = events.sweepRunFiles();
    if (swept + removed > 0) log.info('retention sweep', { records: swept, runFiles: removed });
  };
  sweep();
  setInterval(sweep, 60 * 60 * 1000).unref();
  // The voice-assistant agent (calls/voice-agent.ts): a talking voice
  // assistant on a real company's line is handed to it. Not on the laptop's
  // Real_Call_Run, whose spend gate wraps every call update.
  const voiceAgentId = realCallRun ? null : config.voiceAgentId;
  const agentBridges = new AgentBridges();
  const companyName = (companyId: string): string => listedCompanies(listSource).find((c) => c.id === companyId)?.name ?? 'the company';
  const runner = new CallRunner({
    ctx: {
      assistantNumber: config.assistantNumber,
      allowList: allowList(listSource),
      verifiedNumber: (accountId) => accounts?.verifiedNumber(accountId) ?? null,
      voiceAgent: voiceAgentId !== null,
    },
    ...(voiceAgentId === null
      ? {}
      : {
          voiceAgent: {
            // The call's own leg is bridged through this server (agent-bridge.ts), so
            // Listen in, the who's-talking light and the transcript carry the agent.
            connect: async (r) => {
              const signedUrl = await voiceAgentSignedUrl({ apiKey: config.elevenLabsApiKey, agentId: voiceAgentId });
              if (signedUrl === null) return null;
              const call = { company: companyName(r.companyId), reason: r.reason, botSaid: r.botSaid, firstReply: r.firstReply, hasAccountNumber: r.hasAccountNumber };
              agentBridges.prepare(r.callId, { signedUrl, variables: voiceAgentVariables(call), phrase: r.firstReply });
              return bridgeTwiml(config.publicBaseUrl, r.callId);
            },
          },
        }),
    control: realCallRun
      ? gatedCallControl(control, { api: callApi, log, now: Date.now })
      : control,
    stt: elevenLabsStt({ apiKey: config.elevenLabsApiKey, log }),
    models: anthropicModels(config.anthropicApiKey),
    store,
    records: {
      write: (record) => {
        records.write(record);
        // The call's minutes count toward the day's Service_Minutes_Cap.
        caps.ended(record.callId, record.endedAtMs - record.createdAtMs).catch(capFailed);
        // The daily dollar limit counts the estimate now and Twilio's price once it comes (task 13).
        const estimateUsd = twilioUsd(record.costLines);
        caps.addTwilioCost(record.createdAtMs, estimateUsd, record.callId).catch(capFailed);
        // Twilio prices the legs later; the record's estimates are replaced then (Req 10.9).
        const legs = {
          outbound: control.sidOf(record.callId),
          inbound: record.companyId === DEMO_COMPANY ? inboundLegs.claim(record.createdAtMs) : [],
          browser: control.browserLegsOf(record.callId),
        };
        watchPrice(record, legs, {
          fetchLeg: (sid) => callApi.fetchCall(sid).catch(() => null),
          update: (callId, costLines) => records.updateCostLines(callId, costLines),
          onPriced: (callId, totalUsd) => {
            log.info('call record priced by Twilio', { callId, twilioUsd: totalUsd });
            caps.addTwilioCost(record.createdAtMs, totalUsd - estimateUsd, record.callId).catch(capFailed);
          },
        });
        // Twilio's last callbacks (stream-stopped, completed) come just after the record.
        setTimeout(() => control.forget(record.callId), 60_000).unref();
        log.info('call record', { callId: record.callId, status: record.status, holdSeconds: record.holdSeconds });
      },
    },
    events,
    logger: log,
    clock: { now: Date.now },
  });
  const ticker = setInterval(() => runner.tick(), TICK_MS);
  ticker.unref();
  const server = createApp({
    engine: {
      runner,
      control,
      ...(voiceAgentId === null
        ? {}
        : { agentBridge: { bridges: agentBridges, openAgent: (signedUrl: string) => new WebSocket(signedUrl) as unknown as BridgeSocket } }),
      authToken: config.twilioAuthToken,
      publicBaseUrl: config.publicBaseUrl,
      log,
      newCallId: () => randomUUID(),
      anonymousId,
      accessToken: (identity) => ({
        token: voiceAccessToken({
          accountSid: config.twilioAccountSid,
          apiKeySid: config.twilioApiKeySid,
          apiKeySecret: config.twilioApiKeySecret,
          identity,
          nowS: Date.now() / 1000,
        }),
        expiresInSeconds: ACCESS_TOKEN_TTL_S,
      }),
      limits: {
        offSwitch: () => config.offSwitch,
        caps,
        startRate: new RateLimiter(START_PER_MINUTE_PER_IP, Date.now),
        tokenRate: new RateLimiter(TOKEN_PER_MINUTE_PER_IP, Date.now),
        webhookRate: new RateLimiter(WEBHOOKS_PER_MINUTE, Date.now),
        apiRate: new RateLimiter(API_PER_MINUTE_PER_IP, Date.now),
        clientIp,
      },
      events,
      allowedOrigins: [config.publicBaseUrl],
      companies: { byNumber: companyByNumber(listSource), listed: () => listedCompanies(listSource) },
      phoneJoin: accounts === null ? null : { callerId: config.assistantNumber, promptUrl: `${config.publicBaseUrl}/clips/${clips.fileName(JOIN_PROMPT_TEXT, 'assistant')}` },
      accounts:
        accounts === null
          ? null
          : {
              accounts,
              rate: new RateLimiter(API_PER_MINUTE_PER_IP, Date.now),
              codeRate: new RateLimiter(CODES_PER_MINUTE_PER_NUMBER, Date.now),
              clientIp,
              allowedOrigins: [config.publicBaseUrl],
            },
    },
    authToken: config.twilioAuthToken,
    publicBaseUrl: config.publicBaseUrl,
    clips,
    onceClips,
    agent,
    agentGreetingDelayMs: greetingDelayMs,
    log,
    now: Date.now,
    // The web app's live build (`pnpm --filter @on-hold/web build:live`), when there is one.
    webDir: existsSync(WEB_LIVE_DIR) ? WEB_LIVE_DIR : null,
    requestRate: { limiter: new RateLimiter(REQUESTS_PER_MINUTE_PER_IP, Date.now), clientIp },
    isRunCall: (sid) => realCallRun && isRunCall(sid),
    // Morgan's ElevenLabs agent takes the demo call after the hold; if it
    // can't be reached, the helpline's own Gather loop answers instead.
    connectAgent:
      config.demoAgentId === null
        ? null
        : async (from, to) => {
            const twiml = await registerElevenCall({ apiKey: config.elevenLabsApiKey, agentId: config.demoAgentId ?? '', from, to });
            if (twiml === null) log.warn('the ElevenLabs agent could not be reached; Morgan answers from the stored clips');
            return twiml;
          },
    onAnswer: (callSid, from) => {
      log.info('demo helpline answered a call', { callSid });
      if (from === config.assistantNumber) {
        if (realCallRun) recordInboundLeg({ sid: callSid, atMs: Date.now() });
        inboundLegs.note(callSid, Date.now());
      }
    },
  });
  // On this machine only, where a tunnel brings Twilio's requests in; or, in
  // the deployed container, on every address of its private network, where only the proxy can reach it.
  server.listen(config.port, config.host, () => {
    log.info(`server listening on http://${config.host}:${config.port}, public at ${config.publicBaseUrl}`);
  });
  // Let the last saved menus and records land before the process ends (at most 10 s).
  const stop = (): void => {
    server.close();
    const flushed = Promise.all([store.flush?.(), records.flush()]);
    const limit = new Promise((resolve) => setTimeout(resolve, 10_000).unref());
    void Promise.race([flushed, limit]).finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start().catch((error: unknown) => {
  console.error('the server failed to start', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
