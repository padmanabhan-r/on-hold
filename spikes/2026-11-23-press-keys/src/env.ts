// THROWAWAY spike code. Reads the repository's .env and never prints a value from it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const spikeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const repoRoot = path.resolve(spikeDir, '../..');
export const dataDir = path.join(spikeDir, 'data');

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
  elevenLabsKey: process.env.ELEVENLABS_API_KEY ?? '',
  realIvrNumber: process.env.REAL_IVR_NUMBER ?? '',
};

for (const [name, value] of [
  ['ASSISTANT_PHONE_NUMBER', env.assistantNumber],
  ['DEMO_HELPLINE_PHONE_NUMBER', env.menuNumber],
]) {
  if (!/^\+1\d{10}$/.test(value)) throw new Error(`${name} must be a US number in E.164 form`);
}
if (env.assistantNumber === env.menuNumber) throw new Error('the two numbers in .env must differ');

/** Masks anything shaped like a phone number, keeping at most the last two digits. */
export function redact(text: string): string {
  return text.replace(/\+?\d[\d ().-]{8,}\d/g, (m) => `…${m.replace(/\D/g, '').slice(-2)}`);
}

export function log(...parts: unknown[]): void {
  const line = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  console.log(redact(line));
}
