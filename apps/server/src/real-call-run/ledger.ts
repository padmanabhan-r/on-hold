// The Real_Call_Run's ledger (call-engine Req 12.6–12.8): every call the
// hand-run scripts place, by Twilio call SID, and the demo helpline's inbound
// leg of each. It lives in the git-ignored `apps/server/.run/` folder and is
// the only way the spend gate finds the run's calls: Twilio is asked for each
// SID in it, never for a list of numbers or calls.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_ROOT } from '../config.ts';

export const RUN_DIR = join(SERVER_ROOT, '.run');
export const LEDGER_FILE = join(RUN_DIR, 'ledger.json');
export const INBOUND_LEGS_FILE = join(RUN_DIR, 'inbound-legs.jsonl');

export const CALL_SID = /^CA[0-9a-f]{32}$/;

export interface LedgerCall {
  readonly id: string; // local id, written before the call is placed
  readonly script: string; // which script placed it, e.g. 'call-demo'
  readonly placedAtMs: number;
  // Twilio's SID once the create-call request returned; null while placing,
  // or for good if Twilio refused the request.
  sid: string | null;
  refused: boolean;
  // False for a call to a real company's line: it has no inbound leg on our
  // own numbers, so its cost is the outbound leg and the stream. Unset on calls
  // recorded before 2 Dec 2026, which were all to the demo helpline.
  toDemo?: boolean;
  // Set by hand, only with the owner's yes for that one call: what it is
  // counted at when Twilio will never price it (a call that never connected).
  settled?: { readonly usd: number; readonly reason: string };
}

export interface Ledger {
  calls: LedgerCall[];
}

export interface InboundLeg {
  readonly sid: string;
  readonly atMs: number;
}

export function readLedger(file = LEDGER_FILE): Ledger {
  if (!existsSync(file)) return { calls: [] };
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<Ledger>;
  return { calls: Array.isArray(parsed.calls) ? parsed.calls : [] };
}

export function writeLedger(ledger: Ledger, file = LEDGER_FILE): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(`${file}.part`, `${JSON.stringify(ledger, null, 2)}\n`);
  renameSync(`${file}.part`, file);
}

export function isRunCall(sid: string, file = LEDGER_FILE): boolean {
  return CALL_SID.test(sid) && readLedger(file).calls.some((c) => c.sid === sid);
}

// The demo helpline notes the inbound leg of a call from the Assistant_Line,
// so the gate can price both legs of a run call.
export function recordInboundLeg(leg: InboundLeg, file = INBOUND_LEGS_FILE): void {
  if (!CALL_SID.test(leg.sid)) return;
  mkdirSync(join(file, '..'), { recursive: true });
  appendFileSync(file, `${JSON.stringify(leg)}\n`);
}

export function readInboundLegs(file = INBOUND_LEGS_FILE): InboundLeg[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as InboundLeg)
    .filter((leg) => CALL_SID.test(leg.sid));
}

// Each inbound leg belongs to the latest run call placed before it (the run
// places one call at a time), if that call was placed at most 5 minutes earlier.
export function pairInboundLegs(calls: readonly LedgerCall[], legs: readonly InboundLeg[]): Map<string, string[]> {
  const byCall = new Map<string, string[]>();
  const sorted = [...calls].sort((a, b) => a.placedAtMs - b.placedAtMs);
  for (const leg of legs) {
    let owner: LedgerCall | undefined;
    for (const call of sorted) if (call.placedAtMs <= leg.atMs) owner = call;
    if (owner === undefined || leg.atMs - owner.placedAtMs > 5 * 60_000) continue;
    byCall.set(owner.id, [...(byCall.get(owner.id) ?? []), leg.sid]);
  }
  return byCall;
}
