// Points the Demo_Number's voice URL at the demo helpline, and puts it back
// (call-engine Req 2.10–2.12). The number is found by exact match on
// DEMO_HELPLINE_PHONE_NUMBER and re-read just before every write; only its
// voice URL changes. The value that was there before the first write is kept
// in the git-ignored `.run/voice-url.json` and restored at the end. No match
// writes nothing and stops with an error that names the variable, not its
// value. The account's numbers are never listed (safety.md).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NumberApi, NumberRecord } from '../providers/twilio.ts';
import { RUN_DIR } from './ledger.ts';

export const VOICE_URL_STATE_FILE = join(RUN_DIR, 'voice-url.json');
export const DEMO_VOICE_PATH = '/demo/voice';

export interface VoiceUrlState {
  readonly sid: string;
  readonly previousVoiceUrl: string;
  readonly previousVoiceMethod: string;
  readonly pointedAt: string;
}

export class VoiceUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceUrlError';
  }
}

const NO_MATCH = 'No number on the Twilio account exactly matches DEMO_HELPLINE_PHONE_NUMBER; nothing was changed.';

function readState(file: string): VoiceUrlState | null {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as VoiceUrlState) : null;
}

function writeState(file: string, state: VoiceUrlState): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(`${file}.part`, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(`${file}.part`, file);
}

async function exactDemoNumber(api: NumberApi, demoNumber: string): Promise<NumberRecord> {
  const matches = (await api.findByExactNumber(demoNumber)).filter((n) => n.phoneNumber === demoNumber);
  const only = matches[0];
  if (matches.length !== 1 || only === undefined) throw new VoiceUrlError(NO_MATCH);
  return only;
}

// Re-reads the number by SID just before a write and checks it is still the demo number.
async function recheck(api: NumberApi, sid: string, demoNumber: string): Promise<NumberRecord> {
  const current = await api.fetchBySid(sid);
  if (current.sid !== sid || current.phoneNumber !== demoNumber) {
    throw new VoiceUrlError('The number re-read before the write is not DEMO_HELPLINE_PHONE_NUMBER; nothing was changed.');
  }
  return current;
}

export async function pointVoiceUrl(
  api: NumberApi,
  opts: { demoNumber: string; publicBaseUrl: string; stateFile?: string; now?: () => Date },
): Promise<{ voiceUrl: string; keptPrevious: boolean }> {
  const file = opts.stateFile ?? VOICE_URL_STATE_FILE;
  const found = await exactDemoNumber(api, opts.demoNumber);
  const saved = readState(file);
  if (saved !== null && saved.sid !== found.sid) {
    throw new VoiceUrlError('The saved voice-URL state is for another number; restore or remove it first. Nothing was changed.');
  }
  const current = await recheck(api, found.sid, opts.demoNumber);
  // Keep the value from before the first write only; a second `point` keeps it.
  if (saved === null) {
    writeState(file, {
      sid: current.sid,
      previousVoiceUrl: current.voiceUrl,
      previousVoiceMethod: current.voiceMethod,
      pointedAt: (opts.now ?? (() => new Date()))().toISOString(),
    });
  }
  const voiceUrl = `${opts.publicBaseUrl}${DEMO_VOICE_PATH}`;
  await api.updateVoiceUrl(current.sid, voiceUrl, 'POST');
  return { voiceUrl, keptPrevious: saved === null };
}

export async function restoreVoiceUrl(
  api: NumberApi,
  opts: { demoNumber: string; stateFile?: string },
): Promise<{ restoredVoiceUrl: string }> {
  const file = opts.stateFile ?? VOICE_URL_STATE_FILE;
  const saved = readState(file);
  if (saved === null) throw new VoiceUrlError('There is no saved voice URL to restore; nothing was changed.');
  const found = await exactDemoNumber(api, opts.demoNumber);
  if (found.sid !== saved.sid) {
    throw new VoiceUrlError('DEMO_HELPLINE_PHONE_NUMBER is not the number the saved state is for; nothing was changed.');
  }
  await recheck(api, saved.sid, opts.demoNumber);
  await api.updateVoiceUrl(saved.sid, saved.previousVoiceUrl, saved.previousVoiceMethod);
  rmSync(file);
  return { restoredVoiceUrl: saved.previousVoiceUrl };
}
