// Config (call-engine Req 4.2, 4.3): the only module in the server that reads
// environment variables. Each entry point loads the repository's `.env` (if
// there is one) and then asks for exactly the variables it needs. A missing or
// malformed variable stops it with the variable's name, never its value.
import { existsSync, readFileSync } from 'node:fs';
import { parseCompanyList, type CompanyEntry } from './calls/company-list.ts';
import { checkDialNumber } from './calls/dial-rules.ts';
import { DEFAULT_ELEVEN_AGENT_ID } from './demo-helpline/eleven-agent.ts';
import { DEFAULT_VOICE_AGENT_ID } from './calls/voice-agent.ts';
import { voiceSet, type VoiceSet } from './demo-helpline/voices.ts';
import { DAILY_TWILIO_LIMIT_USD, SERVICE_MINUTES_PER_DAY } from './limits/caps.ts';
import { fileURLToPath } from 'node:url';

export const SERVER_ROOT = fileURLToPath(new URL('../', import.meta.url));
export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export type Env = Readonly<Record<string, string | undefined>>;

// A North American number in E.164 form. On Hold calls only +1 numbers.
const NANP = /^\+1[2-9]\d{2}[2-9]\d{6}$/;

const rules = {
  TWILIO_ACCOUNT_SID: (v: string) => /^AC[0-9a-f]{32}$/.test(v),
  TWILIO_AUTH_TOKEN: (v: string) => /^[0-9A-Za-z]{32}$/.test(v),
  // The API key that signs the browser's Access_Token (call-engine Req 8.6).
  TWILIO_API_KEY_SID: (v: string) => /^SK[0-9a-f]{32}$/.test(v),
  TWILIO_API_KEY_SECRET: (v: string) => /^[0-9A-Za-z]{32}$/.test(v),
  ASSISTANT_PHONE_NUMBER: (v: string) => NANP.test(v),
  // The demo helpline is dialled like any company, so it must pass the dial rules too.
  DEMO_HELPLINE_PHONE_NUMBER: (v: string) => NANP.test(v) && checkDialNumber(v).ok,
  ELEVENLABS_API_KEY: (v: string) => /^\S{20,}$/.test(v),
  // The three voices (demo-helpline/voices.ts): each optional, the chosen voice when unset.
  ELEVENLABS_MENU_VOICE_ID: (v: string) => /^[A-Za-z0-9]{20}$/.test(v),
  ELEVENLABS_ASSISTANT_VOICE_ID: (v: string) => /^[A-Za-z0-9]{20}$/.test(v),
  ELEVENLABS_AGENT_VOICE_ID: (v: string) => /^[A-Za-z0-9]{20}$/.test(v),
  // Morgan's ElevenLabs agent (demo-helpline/eleven-agent.ts): its ID, or "off"
  // for the helpline's own Gather loop. Unset uses the agent made for this app.
  ELEVENLABS_DEMO_AGENT_ID: (v: string) => /^(agent_[A-Za-z0-9]{10,64}|off)$/.test(v),
  // The voice-assistant agent for real companies' talking voice assistants,
  // or "off" for the engine's own spoken answers. Unset uses the agent made for this app.
  ELEVENLABS_ASSISTANT_AGENT_ID: (v: string) => /^(agent_[A-Za-z0-9]{10,64}|off)$/.test(v),
  ANTHROPIC_API_KEY: (v: string) => /^sk-ant-\S{20,}$/.test(v),
  PUBLIC_BASE_URL: isHttpsOrigin,
  PORT: (v: string) => /^\d{2,5}$/.test(v) && Number(v) >= 1024 && Number(v) <= 65535,
  // Where the server listens: this machine only (behind a tunnel, the default), or every address in its container behind the proxy.
  LISTEN_HOST: (v: string) => v === '127.0.0.1' || v === '0.0.0.0',
  // The Off_Switch (call-engine Req 10.4): on refuses every new call.
  ON_HOLD_OFF: (v: string) => /^(on|off|true|false|1|0)$/i.test(v),
  // The Real_Call_Run (call-engine Req 12.6 to 12.10): 1 or true sends every
  // call through the run's spend gate and writes its Call_Events to the
  // git-ignored run folder. Off unless set, and never set on the deployed server.
  REAL_CALL_RUN: (v: string) => /^(true|false|1|0)$/i.test(v),
  // The real companies on the Allow_List (task 12): a JSON list in the
  // variable itself (the deployed server, from Parameter Store), or a path to
  // a JSON file. Checked by company-list.ts; never logged.
  COMPANY_LIST: (v: string) => v.trim().startsWith('['),
  COMPANY_LIST_FILE: (v: string) => /^[^\0]{1,500}\.json$/.test(v),
  // The daily dollar limit (task 13): no new call once the day's Twilio cost reaches it.
  DAILY_TWILIO_LIMIT_USD: (v: string) => /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) > 0,
  // The whole service's call minutes a day (task 13).
  SERVICE_MINUTES_PER_DAY: (v: string) => /^\d{1,4}$/.test(v) && Number(v) >= 4,
  // The one proxy whose client-address header is trusted (limits/client-ip.ts).
  TRUSTED_PROXY: (v: string) => v === 'cloudflare' || v === 'proxy',
  // The deployed task's DynamoDB table for the Cap counters, and its region.
  COUNTERS_TABLE: (v: string) => /^[A-Za-z0-9_.-]{3,255}$/.test(v),
  // Sign-in (task 15). SESSION_SECRET turns it on and signs the session cookie.
  SESSION_SECRET: (v: string) => /^\S{32,}$/.test(v),
  TWILIO_VERIFY_SERVICE_SID: (v: string) => /^VA[0-9a-f]{32}$/.test(v),
  // The Google Play reviewer's sign-in: a test number and a fixed code that skip Twilio Verify; demo calls only.
  REVIEWER_PHONE_NUMBER: (v: string) => /^\+[1-9]\d{7,14}$/.test(v),
  REVIEWER_CODE: (v: string) => /^\d{6,10}$/.test(v),
  // The owner's account, exempt from the free-call cap for testing.
  OWNER_PHONE_NUMBER: (v: string) => /^\+[1-9]\d{7,14}$/.test(v),
  // The deployed task's DynamoDB table for accounts; unset keeps them in memory.
  ACCOUNTS_TABLE: (v: string) => /^[A-Za-z0-9_.-]{3,255}$/.test(v),
  // The deployed task's DynamoDB tables for the menu trees and the Call_Records;
  // unset keeps the trees in files under apps/server/data/ and the records in memory.
  MENUS_TABLE: (v: string) => /^[A-Za-z0-9_.-]{3,255}$/.test(v),
  CALLS_TABLE: (v: string) => /^[A-Za-z0-9_.-]{3,255}$/.test(v),
  AWS_REGION: (v: string) => /^[a-z]{2}(-[a-z]+)+-\d$/.test(v),
} as const;

export type VarName = keyof typeof rules;

// An https origin with no path, query or trailing slash, e.g. a tunnel address.
function isHttpsOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && value === url.origin;
  } catch {
    return false;
  }
}

export interface ConfigProblem {
  readonly name: string;
  readonly problem: 'missing' | 'malformed';
}

export class ConfigError extends Error {
  readonly problems: readonly ConfigProblem[];
  constructor(problems: readonly ConfigProblem[]) {
    const text = problems.map((p) => `${p.name} is ${p.problem}`).join('; ');
    super(`Refusing to start: ${text}. See .env.example.`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

// Reads and checks the named variables. Optional ones may be absent but not malformed.
function read<R extends VarName, O extends VarName = never>(
  env: Env,
  required: readonly R[],
  optional: readonly O[] = [],
): Record<R, string> & Partial<Record<O, string>> {
  const problems: ConfigProblem[] = [];
  const out: Record<string, string> = {};
  for (const name of [...required, ...optional]) {
    const value = env[name];
    if (value === undefined || value === '') {
      if ((required as readonly string[]).includes(name)) problems.push({ name, problem: 'missing' });
      continue;
    }
    if (!rules[name](value)) problems.push({ name, problem: 'malformed' });
    else out[name] = value;
  }
  if (problems.length > 0) throw new ConfigError(problems);
  return out as Record<R, string> & Partial<Record<O, string>>;
}

function checkTwoNumbersDiffer(assistant: string, demo: string): void {
  if (assistant === demo) {
    throw new ConfigError([{ name: 'DEMO_HELPLINE_PHONE_NUMBER', problem: 'malformed' }]);
  }
}

// Loads `<repo>/.env` into the process environment, if it exists. Variables
// already set in the environment win. Never prints anything from the file.
export function loadEnvFile(path = `${REPO_ROOT}.env`): void {
  if (existsSync(path)) process.loadEnvFile(path);
}

export function processEnv(): Env {
  return process.env;
}

export const DEFAULT_PORT = 8787;
// The company list when neither variable is set: git-ignored, so its
// numbers never reach the repository (structure.md).
export const DEFAULT_COMPANY_LIST_FILE = `${SERVER_ROOT}companies.json`;

// The real companies on the Allow_List: COMPANY_LIST, else the file at
// COMPANY_LIST_FILE, else apps/server/companies.json if it exists, else none.
// Throws CompanyListError (naming an entry's id, never its number) on a bad list.
export function loadCompanyList(env: Env = processEnv()): readonly CompanyEntry[] {
  const v = read(env, [], ['COMPANY_LIST', 'COMPANY_LIST_FILE']);
  if (v.COMPANY_LIST !== undefined) return parseCompanyList(v.COMPANY_LIST);
  const path = v.COMPANY_LIST_FILE ?? DEFAULT_COMPANY_LIST_FILE;
  if (!existsSync(path)) {
    if (v.COMPANY_LIST_FILE !== undefined) throw new ConfigError([{ name: 'COMPANY_LIST_FILE', problem: 'malformed' }]);
    return [];
  }
  return parseCompanyList(readFileSync(path, 'utf8'));
}

export interface ServerConfig {
  readonly twilioAccountSid: string;
  readonly twilioAuthToken: string;
  readonly twilioApiKeySid: string;
  readonly twilioApiKeySecret: string;
  readonly assistantNumber: string;
  readonly demoNumber: string;
  readonly elevenLabsApiKey: string;
  readonly voices: VoiceSet;
  readonly demoAgentId: string | null; // null: the helpline's own Gather loop
  readonly voiceAgentId: string | null; // null: the engine answers voice assistants itself
  readonly anthropicApiKey: string;
  readonly publicBaseUrl: string;
  readonly port: number;
  readonly host: '127.0.0.1' | '0.0.0.0';
  readonly offSwitch: boolean;
  // Every call through the Real_Call_Run's spend gate (a laptop run only).
  readonly realCallRun: boolean;
  readonly dailyTwilioLimitUsd: number;
  readonly serviceMinutesPerDay: number;
  readonly trustedProxy: 'cloudflare' | 'proxy';
  // DynamoDB for the Cap counters, or null to keep them in memory (until deploy).
  readonly counters: { readonly table: string; readonly region: string } | null;
  // DynamoDB for the menu trees, or null to keep them in files under apps/server/data/.
  readonly menus: { readonly table: string; readonly region: string } | null;
  // DynamoDB for the Call_Records, or null to keep them in memory.
  readonly calls: { readonly table: string; readonly region: string } | null;
  // Sign-in, or null when SESSION_SECRET is not set (then only the demo can be called).
  readonly accounts: {
    readonly secret: string;
    readonly verifyServiceSid: string | null;
    readonly reviewer: { readonly phone: string; readonly code: string } | null;
    readonly ownerPhone: string | null;
    readonly table: { readonly name: string; readonly region: string } | null;
  } | null;
}

// The server: the Call_Engine, the demo helpline, its clips, the simulated
// agent and the recording route the hand-run call script streams to.
export function loadServerConfig(env: Env = processEnv()): ServerConfig {
  const v = read(
    env,
    [
      'TWILIO_ACCOUNT_SID',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_API_KEY_SID',
      'TWILIO_API_KEY_SECRET',
      'ASSISTANT_PHONE_NUMBER',
      'DEMO_HELPLINE_PHONE_NUMBER',
      'ELEVENLABS_API_KEY',
      'ANTHROPIC_API_KEY',
      'PUBLIC_BASE_URL',
    ],
    [
      'ELEVENLABS_MENU_VOICE_ID',
      'ELEVENLABS_ASSISTANT_VOICE_ID',
      'ELEVENLABS_AGENT_VOICE_ID',
      'ELEVENLABS_DEMO_AGENT_ID',
      'ELEVENLABS_ASSISTANT_AGENT_ID',
      'PORT',
      'LISTEN_HOST',
      'ON_HOLD_OFF',
      'REAL_CALL_RUN',
      'DAILY_TWILIO_LIMIT_USD',
      'SERVICE_MINUTES_PER_DAY',
      'TRUSTED_PROXY',
      'COUNTERS_TABLE',
      'SESSION_SECRET',
      'TWILIO_VERIFY_SERVICE_SID',
      'REVIEWER_PHONE_NUMBER',
      'REVIEWER_CODE',
      'OWNER_PHONE_NUMBER',
      'ACCOUNTS_TABLE',
      'MENUS_TABLE',
      'CALLS_TABLE',
    ],
  );
  // AWS_REGION is read only for DynamoDB, so a laptop's unused value never stops the server.
  const anyTable = [v.COUNTERS_TABLE, v.ACCOUNTS_TABLE, v.MENUS_TABLE, v.CALLS_TABLE].some((t) => t !== undefined);
  const aws = anyTable ? read(env, ['AWS_REGION']) : null;
  if ((v.REVIEWER_PHONE_NUMBER === undefined) !== (v.REVIEWER_CODE === undefined)) {
    throw new ConfigError([{ name: v.REVIEWER_CODE === undefined ? 'REVIEWER_CODE' : 'REVIEWER_PHONE_NUMBER', problem: 'missing' }]);
  }
  checkTwoNumbersDiffer(v.ASSISTANT_PHONE_NUMBER, v.DEMO_HELPLINE_PHONE_NUMBER);
  return {
    twilioAccountSid: v.TWILIO_ACCOUNT_SID,
    twilioAuthToken: v.TWILIO_AUTH_TOKEN,
    twilioApiKeySid: v.TWILIO_API_KEY_SID,
    twilioApiKeySecret: v.TWILIO_API_KEY_SECRET,
    assistantNumber: v.ASSISTANT_PHONE_NUMBER,
    demoNumber: v.DEMO_HELPLINE_PHONE_NUMBER,
    elevenLabsApiKey: v.ELEVENLABS_API_KEY,
    voices: voicesFrom(v),
    demoAgentId: v.ELEVENLABS_DEMO_AGENT_ID === 'off' ? null : (v.ELEVENLABS_DEMO_AGENT_ID ?? DEFAULT_ELEVEN_AGENT_ID),
    voiceAgentId: v.ELEVENLABS_ASSISTANT_AGENT_ID === 'off' ? null : (v.ELEVENLABS_ASSISTANT_AGENT_ID ?? DEFAULT_VOICE_AGENT_ID),
    anthropicApiKey: v.ANTHROPIC_API_KEY,
    publicBaseUrl: v.PUBLIC_BASE_URL,
    port: v.PORT === undefined ? DEFAULT_PORT : Number(v.PORT),
    host: v.LISTEN_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1',
    offSwitch: /^(on|true|1)$/i.test(v.ON_HOLD_OFF ?? 'off'),
    realCallRun: /^(true|1)$/i.test(v.REAL_CALL_RUN ?? 'false'),
    dailyTwilioLimitUsd: v.DAILY_TWILIO_LIMIT_USD === undefined ? DAILY_TWILIO_LIMIT_USD : Number(v.DAILY_TWILIO_LIMIT_USD),
    serviceMinutesPerDay: v.SERVICE_MINUTES_PER_DAY === undefined ? SERVICE_MINUTES_PER_DAY : Number(v.SERVICE_MINUTES_PER_DAY),
    trustedProxy: v.TRUSTED_PROXY === 'proxy' ? 'proxy' : 'cloudflare',
    counters: v.COUNTERS_TABLE === undefined || aws === null ? null : { table: v.COUNTERS_TABLE, region: aws.AWS_REGION },
    menus: v.MENUS_TABLE === undefined || aws === null ? null : { table: v.MENUS_TABLE, region: aws.AWS_REGION },
    calls: v.CALLS_TABLE === undefined || aws === null ? null : { table: v.CALLS_TABLE, region: aws.AWS_REGION },
    accounts:
      v.SESSION_SECRET === undefined
        ? null
        : {
            secret: v.SESSION_SECRET,
            verifyServiceSid: v.TWILIO_VERIFY_SERVICE_SID ?? null,
            reviewer: v.REVIEWER_PHONE_NUMBER === undefined || v.REVIEWER_CODE === undefined ? null : { phone: v.REVIEWER_PHONE_NUMBER, code: v.REVIEWER_CODE },
            ownerPhone: v.OWNER_PHONE_NUMBER ?? null,
            table: v.ACCOUNTS_TABLE === undefined || aws === null ? null : { name: v.ACCOUNTS_TABLE, region: aws.AWS_REGION },
          },
  };
}

export interface ClipConfig {
  readonly elevenLabsApiKey: string;
  readonly voices: VoiceSet;
}

// The three voices, each from config when set, else the chosen one.
function voicesFrom(v: Partial<Record<VarName, string | undefined>>): VoiceSet {
  return voiceSet({
    ...(v.ELEVENLABS_MENU_VOICE_ID === undefined ? {} : { menu: v.ELEVENLABS_MENU_VOICE_ID }),
    ...(v.ELEVENLABS_ASSISTANT_VOICE_ID === undefined ? {} : { assistant: v.ELEVENLABS_ASSISTANT_VOICE_ID }),
    ...(v.ELEVENLABS_AGENT_VOICE_ID === undefined ? {} : { agent: v.ELEVENLABS_AGENT_VOICE_ID }),
  });
}

// The hand-run clip generator: ElevenLabs only.
export function loadClipConfig(env: Env = processEnv()): ClipConfig {
  const v = read(env, ['ELEVENLABS_API_KEY'], ['ELEVENLABS_MENU_VOICE_ID', 'ELEVENLABS_ASSISTANT_VOICE_ID', 'ELEVENLABS_AGENT_VOICE_ID']);
  return { elevenLabsApiKey: v.ELEVENLABS_API_KEY, voices: voicesFrom(v) };
}

export interface CallScriptConfig {
  readonly twilioAccountSid: string;
  readonly twilioAuthToken: string;
  readonly assistantNumber: string;
  readonly demoNumber: string;
  readonly elevenLabsApiKey: string;
  readonly publicBaseUrl: string;
}

// The hand-run demo call: Twilio to place it, ElevenLabs batch STT for the transcript.
export function loadCallScriptConfig(env: Env = processEnv()): CallScriptConfig {
  const v = read(env, [
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
    'ASSISTANT_PHONE_NUMBER',
    'DEMO_HELPLINE_PHONE_NUMBER',
    'ELEVENLABS_API_KEY',
    'PUBLIC_BASE_URL',
  ]);
  checkTwoNumbersDiffer(v.ASSISTANT_PHONE_NUMBER, v.DEMO_HELPLINE_PHONE_NUMBER);
  return {
    twilioAccountSid: v.TWILIO_ACCOUNT_SID,
    twilioAuthToken: v.TWILIO_AUTH_TOKEN,
    assistantNumber: v.ASSISTANT_PHONE_NUMBER,
    demoNumber: v.DEMO_HELPLINE_PHONE_NUMBER,
    elevenLabsApiKey: v.ELEVENLABS_API_KEY,
    publicBaseUrl: v.PUBLIC_BASE_URL,
  };
}

export interface TwilioReadConfig {
  readonly twilioAccountSid: string;
  readonly twilioAuthToken: string;
}

// The hand-run price read: Twilio only, reading the run's calls by SID.
export function loadTwilioReadConfig(env: Env = processEnv()): TwilioReadConfig {
  const v = read(env, ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN']);
  return { twilioAccountSid: v.TWILIO_ACCOUNT_SID, twilioAuthToken: v.TWILIO_AUTH_TOKEN };
}

export interface VoiceUrlConfig {
  readonly twilioAccountSid: string;
  readonly twilioAuthToken: string;
  readonly demoNumber: string;
  readonly publicBaseUrl: string;
}

// The hand-run voice-URL script: only the demo number, found by exact match.
export function loadVoiceUrlConfig(env: Env = processEnv()): VoiceUrlConfig {
  const v = read(env, ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'DEMO_HELPLINE_PHONE_NUMBER', 'PUBLIC_BASE_URL']);
  return {
    twilioAccountSid: v.TWILIO_ACCOUNT_SID,
    twilioAuthToken: v.TWILIO_AUTH_TOKEN,
    demoNumber: v.DEMO_HELPLINE_PHONE_NUMBER,
    publicBaseUrl: v.PUBLIC_BASE_URL,
  };
}
