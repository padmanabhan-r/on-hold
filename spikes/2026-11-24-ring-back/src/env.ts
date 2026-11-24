// THROWAWAY spike code. Reads the repository's .env and never prints a value from it.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const spikeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const repoRoot = path.resolve(spikeDir, '../..');
export const dataDir = path.join(spikeDir, 'data');
fs.mkdirSync(dataDir, { recursive: true });

process.loadEnvFile(path.join(repoRoot, '.env'));

function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env`);
  return value;
}

export const env = {
  accountSid: need('TWILIO_ACCOUNT_SID'),
  authToken: need('TWILIO_AUTH_TOKEN'),
  assistantNumber: need('ASSISTANT_PHONE_NUMBER'),
  menuNumber: need('DEMO_HELPLINE_PHONE_NUMBER'),
  userNumber: need('TEST_USER_PHONE_NUMBER'),
  elevenLabsKey: need('ELEVENLABS_API_KEY'),
};

if (!/^\+1\d{10}$/.test(env.assistantNumber)) throw new Error('ASSISTANT_PHONE_NUMBER must be a US number');
if (!/^\+1\d{10}$/.test(env.menuNumber)) throw new Error('DEMO_HELPLINE_PHONE_NUMBER must be a US number');
if (!/^\+\d{8,15}$/.test(env.userNumber)) throw new Error('TEST_USER_PHONE_NUMBER must be in E.164 form');
if (new Set([env.assistantNumber, env.menuNumber, env.userNumber]).size !== 3) throw new Error('the three numbers in .env must differ');

/** The only three numbers this spike may ever dial. */
export const ALLOWED_TO_DIAL = new Set([env.assistantNumber, env.menuNumber, env.userNumber]);

/** Masks anything shaped like a phone number or a Twilio SID, keeping at most the last two characters. */
export function redact(text: string): string {
  return text
    .replace(/\+?\d[\d ().-]{6,}\d/g, (m) => `…${m.replace(/\D/g, '').slice(-2)}`)
    .replace(/\b(AC|CA|SK|MZ|PN|AP)[0-9a-f]{32}\b/g, (m) => `${m.slice(0, 2)}…${m.slice(-2)}`);
}

export function log(...parts: unknown[]): void {
  const line = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  console.log(redact(line));
}
