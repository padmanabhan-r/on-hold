// Config refuses to start without its variables and names them, never their
// values (call-engine Req 4.2, 4.3). Values are built here at run time.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigError, loadCallScriptConfig, loadClipConfig, loadCompanyList, loadServerConfig, type Env } from '../src/config.ts';
import { DEFAULT_ELEVEN_AGENT_ID } from '../src/demo-helpline/eleven-agent.ts';
import { DEFAULT_VOICE_IDS } from '../src/demo-helpline/voices.ts';

const number = (lastDigit: string): string => `+1${'2'}${'0'.repeat(2)}${'5'}${'5'.repeat(5)}${lastDigit}`;

function validEnv(): Record<string, string> {
  return {
    TWILIO_ACCOUNT_SID: `AC${'0'.repeat(32)}`,
    TWILIO_AUTH_TOKEN: 'f'.repeat(32),
    TWILIO_API_KEY_SID: `SK${'0'.repeat(32)}`,
    TWILIO_API_KEY_SECRET: 's'.repeat(32),
    ASSISTANT_PHONE_NUMBER: number('1'),
    DEMO_HELPLINE_PHONE_NUMBER: number('2'),
    ELEVENLABS_API_KEY: 'k'.repeat(40),
    ANTHROPIC_API_KEY: `sk-ant-${'x'.repeat(30)}`,
    PUBLIC_BASE_URL: 'https://demo.example.test',
  };
}

function problemsOf(load: (env: Env) => unknown, env: Env): string[] {
  try {
    load(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems.map((p) => `${p.name} ${p.problem}`);
    throw error;
  }
  return [];
}

describe('config', () => {
  it('loads a complete environment', () => {
    const config = loadServerConfig(validEnv());
    expect(config.publicBaseUrl).toBe('https://demo.example.test');
    expect(config.port).toBe(8787);
    expect(config.offSwitch).toBe(false);
  });

  it('speaks in the three chosen voices unless config names another', () => {
    const voices = loadServerConfig(validEnv()).voices;
    expect([voices.menu.id, voices.assistant.id, voices.agent.id]).toEqual([DEFAULT_VOICE_IDS.menu, DEFAULT_VOICE_IDS.assistant, DEFAULT_VOICE_IDS.agent]);
    expect(loadServerConfig({ ...validEnv(), ELEVENLABS_MENU_VOICE_ID: 'M'.repeat(20) }).voices.menu.id).toBe('M'.repeat(20));
    expect(loadClipConfig({ ELEVENLABS_API_KEY: 'k'.repeat(40), ELEVENLABS_AGENT_VOICE_ID: 'A'.repeat(20) }).voices.agent.id).toBe('A'.repeat(20));
  });

  it("hands demo calls to Morgan's ElevenLabs agent unless config names another or turns it off", () => {
    expect(loadServerConfig(validEnv()).demoAgentId).toBe(DEFAULT_ELEVEN_AGENT_ID);
    expect(loadServerConfig({ ...validEnv(), ELEVENLABS_DEMO_AGENT_ID: 'agent_0123456789abcdef' }).demoAgentId).toBe('agent_0123456789abcdef');
    expect(loadServerConfig({ ...validEnv(), ELEVENLABS_DEMO_AGENT_ID: 'off' }).demoAgentId).toBeNull();
    expect(problemsOf(loadServerConfig, { ...validEnv(), ELEVENLABS_DEMO_AGENT_ID: 'not an agent' })).toEqual(['ELEVENLABS_DEMO_AGENT_ID malformed']);
  });

  it('reads the Off_Switch and refuses a value it does not know', () => {
    expect(loadServerConfig({ ...validEnv(), ON_HOLD_OFF: 'on' }).offSwitch).toBe(true);
    expect(loadServerConfig({ ...validEnv(), ON_HOLD_OFF: '0' }).offSwitch).toBe(false);
    expect(problemsOf(loadServerConfig, { ...validEnv(), ON_HOLD_OFF: 'maybe' })).toEqual(['ON_HOLD_OFF malformed']);
  });

  it('refuses to start with nothing set, naming every variable it needs', () => {
    expect(problemsOf(loadServerConfig, {})).toEqual([
      'TWILIO_ACCOUNT_SID missing',
      'TWILIO_AUTH_TOKEN missing',
      'TWILIO_API_KEY_SID missing',
      'TWILIO_API_KEY_SECRET missing',
      'ASSISTANT_PHONE_NUMBER missing',
      'DEMO_HELPLINE_PHONE_NUMBER missing',
      'ELEVENLABS_API_KEY missing',
      'ANTHROPIC_API_KEY missing',
      'PUBLIC_BASE_URL missing',
    ]);
    expect(problemsOf(loadClipConfig, {})).toEqual(['ELEVENLABS_API_KEY missing']);
  });

  it('names a malformed variable and never prints its value', () => {
    const env = { ...validEnv(), PUBLIC_BASE_URL: 'http://plain-http.example.test/path', ELEVENLABS_AGENT_VOICE_ID: 'short-voice-value' };
    let message = '';
    try {
      loadServerConfig(env);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('ELEVENLABS_AGENT_VOICE_ID is malformed');
    expect(message).toContain('PUBLIC_BASE_URL is malformed');
    expect(message).not.toContain('plain-http');
    expect(message).not.toContain('short-voice-value');
  });

  it('refuses a number outside +1 and the same number for both lines', () => {
    expect(problemsOf(loadCallScriptConfig, { ...validEnv(), ASSISTANT_PHONE_NUMBER: `+44${'7'.repeat(10)}` })).toEqual([
      'ASSISTANT_PHONE_NUMBER malformed',
    ]);
    const same = { ...validEnv(), DEMO_HELPLINE_PHONE_NUMBER: number('1') };
    expect(problemsOf(loadServerConfig, same)).toEqual(['DEMO_HELPLINE_PHONE_NUMBER malformed']);
  });

  it('is the only server module that reads process.env', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = new URL('../', import.meta.url).pathname;
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith('.ts')) files.push(path);
      }
    };
    walk(join(root, 'src'));
    walk(join(root, 'scripts'));
    const readers = files.filter((f) => /process\.env\b/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(root.length));
    expect(readers).toEqual(['src/config.ts']);
  });
});

describe('the deployed container (task 17)', () => {
  it('listens on this machine only unless told to listen on every address', () => {
    expect(loadServerConfig(validEnv()).host).toBe('127.0.0.1');
    expect(loadServerConfig({ ...validEnv(), LISTEN_HOST: '0.0.0.0' }).host).toBe('0.0.0.0');
    expect(problemsOf(loadServerConfig, { ...validEnv(), LISTEN_HOST: 'example.test' })).toEqual(['LISTEN_HOST malformed']);
  });

  it("keeps the Real_Call_Run's spend gate off unless REAL_CALL_RUN is 1 or true", () => {
    expect(loadServerConfig(validEnv()).realCallRun).toBe(false);
    expect(loadServerConfig({ ...validEnv(), REAL_CALL_RUN: '1' }).realCallRun).toBe(true);
    expect(loadServerConfig({ ...validEnv(), REAL_CALL_RUN: 'TRUE' }).realCallRun).toBe(true);
    expect(loadServerConfig({ ...validEnv(), REAL_CALL_RUN: 'false' }).realCallRun).toBe(false);
    expect(loadServerConfig({ ...validEnv(), REAL_CALL_RUN: '0' }).realCallRun).toBe(false);
    expect(problemsOf(loadServerConfig, { ...validEnv(), REAL_CALL_RUN: 'yes' })).toEqual(['REAL_CALL_RUN malformed']);
  });

  it('reads AWS_REGION only when a DynamoDB table is set', () => {
    expect(loadServerConfig({ ...validEnv(), AWS_REGION: 'nowhere' }).counters).toBeNull();
    expect(problemsOf(loadServerConfig, { ...validEnv(), COUNTERS_TABLE: 'on-hold-counters' })).toEqual(['AWS_REGION missing']);
    expect(loadServerConfig({ ...validEnv(), COUNTERS_TABLE: 'on-hold-counters', AWS_REGION: 'us-east-1' }).counters).toEqual({ table: 'on-hold-counters', region: 'us-east-1' });
  });

  it('keeps records in memory unless their DynamoDB table is set', () => {
    const local = loadServerConfig(validEnv());
    expect(local.calls).toBeNull();
    expect(problemsOf(loadServerConfig, { ...validEnv(), CALLS_TABLE: 'on-hold-calls' })).toEqual(['AWS_REGION missing']);
    expect(problemsOf(loadServerConfig, { ...validEnv(), CALLS_TABLE: 'bad table!', AWS_REGION: 'us-east-1' })).toEqual(['CALLS_TABLE malformed']);
    const deployed = loadServerConfig({ ...validEnv(), CALLS_TABLE: 'on-hold-calls', AWS_REGION: 'us-east-1' });
    expect(deployed.calls).toEqual({ table: 'on-hold-calls', region: 'us-east-1' });
  });

  it('reads no menu table: each call keeps only its own map', () => {
    const deployed = loadServerConfig({ ...validEnv(), MENUS_TABLE: 'on-hold-menus', AWS_REGION: 'us-east-1' });
    expect('menus' in deployed).toBe(false);
  });
});

describe('the company list (task 12)', () => {
  const tollFree = `+1${'8'.repeat(3)}${'5'.repeat(3)}${'0'.repeat(4)}`;
  const list = JSON.stringify([{ id: 'example-airline', name: 'Example Airline', number: tollFree }]);

  it('reads the list from COMPANY_LIST, or from the file COMPANY_LIST_FILE names', () => {
    expect(loadCompanyList({ COMPANY_LIST: list })).toEqual([{ id: 'example-airline', name: 'Example Airline', number: tollFree, category: null }]);
    const file = join(mkdtempSync(join(tmpdir(), 'on-hold-list-')), 'companies.json');
    writeFileSync(file, list);
    expect(loadCompanyList({ COMPANY_LIST_FILE: file })).toHaveLength(1);
    expect(problemsOf(loadCompanyList, { COMPANY_LIST_FILE: `${file}.missing.json` })).toEqual(['COMPANY_LIST_FILE malformed']);
  });

  it('stops on a listed number the dial rules refuse, naming the entry and not the number', () => {
    const premium = JSON.stringify([{ id: 'example-line', name: 'Example Line', number: `+1900${'5'.repeat(3)}${'0'.repeat(4)}` }]);
    expect(() => loadCompanyList({ COMPANY_LIST: premium })).toThrow(/entry "example-line" has a number the dial rules refuse \(premium\)/);
  });

  it('refuses a demo helpline number the dial rules refuse', () => {
    const caribbean = `+1876${'5'.repeat(3)}${'0'.repeat(4)}`;
    expect(problemsOf(loadServerConfig, { ...validEnv(), DEMO_HELPLINE_PHONE_NUMBER: caribbean })).toEqual(['DEMO_HELPLINE_PHONE_NUMBER malformed']);
  });
});
