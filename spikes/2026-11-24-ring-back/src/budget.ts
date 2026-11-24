// THROWAWAY spike code. The session's spend gate and call ledger (data/session.json, git-ignored).
//
// Before every call: spent = max(usage-record total now - total at session start, sum of the
// worst-case cost of every call already placed). The call is placed only if spent + the next
// call's worst case stays within the cap. Usage records can lag, which is why the ledger is kept.
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './env.ts';
import { todayTotalPrice, dailyTotalPrice } from './twilio.ts';

export const CAP_USD = 0.5;

// Prices from https://www.twilio.com/en-us/voice/pricing/us and .../pricing/in (read 24 Nov 2026).
export const PRICE = { usOut: 0.014, usIn: 0.0085, stream: 0.0044, indiaMobile: 0.0496, client: 0.004 };

export type Mode = 'dry-a' | 'dry-b' | 'a' | 'b';

/**
 * Worst case plus 10%. With a 60 s TimeLimit every leg and stream is at most one started minute.
 * With 90 s (part A only, approved by the user) the assistant leg, the test menu leg and the echo
 * stream can reach two minutes; the listen stream stops at the hand-over, and the joining leg is
 * capped by <Dial timeLimit="55">, so both stay at one.
 */
export function worstCase(mode: Mode, limitS: 60 | 90 = 60): number {
  const m = limitS === 90 ? 2 : 1;
  const base = m * (PRICE.usOut + PRICE.usIn) + (1 + m) * PRICE.stream; // assistant -> test menu, listen + echo streams
  const extra = { 'dry-a': PRICE.usOut + PRICE.usIn, 'dry-b': PRICE.client, a: PRICE.indiaMobile, b: PRICE.client }[mode];
  return Math.round((base + extra) * 1.1 * 10000) / 10000;
}

interface Session {
  startedAt: string;
  baselineDate: string;
  baselinePrice: number;
  calls: { id: string; mode: Mode; expect: 'join' | 'decline'; worstCase: number; ok: boolean | null; userConnected?: boolean }[];
}

const file = path.join(dataDir, 'session.json');

export async function loadSession(): Promise<Session> {
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const t = await todayTotalPrice();
  const s: Session = { startedAt: new Date().toISOString(), baselineDate: t.date, baselinePrice: t.price, calls: [] };
  fs.writeFileSync(file, JSON.stringify(s, null, 2));
  return s;
}

export function saveSession(s: Session): void {
  fs.writeFileSync(file, JSON.stringify(s, null, 2));
}

export async function spentSoFar(s: Session): Promise<{ records: number; ledger: number; spent: number }> {
  const t = await todayTotalPrice();
  let records = t.price - s.baselinePrice;
  if (t.date !== s.baselineDate) records = (await dailyTotalPrice(s.baselineDate)) - s.baselinePrice + t.price;
  records = Math.max(0, Math.round(records * 10000) / 10000);
  const ledger = Math.round(s.calls.reduce((sum, c) => sum + c.worstCase, 0) * 10000) / 10000;
  // Usage records can lag, so a call placed in the last 10 minutes is also counted at its worst
  // case on top of the records (it may be counted twice; that only makes the gate stricter).
  const placedAt = (id: string) => Date.UTC(+id.slice(0, 4), +id.slice(4, 6) - 1, +id.slice(6, 8), +id.slice(8, 10), +id.slice(10, 12), +id.slice(12, 14));
  const recent = s.calls.filter((c) => Date.now() - placedAt(c.id) < 10 * 60_000).reduce((sum, c) => sum + c.worstCase, 0);
  // Both figures are upper bounds on what the session has spent, so the smaller one is too.
  const spent = Math.round(Math.min(ledger, records + recent) * 10000) / 10000;
  return { records, ledger, recent: Math.round(recent * 10000) / 10000, spent };
}

/** Throws (and so places no call) if any session rule would be broken by the next call. */
export async function gate(s: Session, mode: Mode, limitS: 60 | 90 = 60): Promise<string> {
  if (s.calls.some((c) => c.ok === null)) throw new Error('STOP: a previous call has no recorded outcome; check it before placing another');
  const { records, ledger, recent, spent } = await spentSoFar(s);
  const next = worstCase(mode, limitS);
  const summary = `spent so far: records $${records.toFixed(4)} + last 10 min at worst case $${recent.toFixed(4)} = $${spent.toFixed(4)} (all-worst-case ledger $${ledger.toFixed(4)}); next call worst case $${next.toFixed(4)}; cap $${CAP_USD.toFixed(2)}`;
  if (spent + next > CAP_USD) throw new Error(`STOP: the next call could take the session past the cap (${summary})`);
  const last2 = s.calls.slice(-2);
  if (last2.length === 2 && last2.every((c) => c.ok === false)) throw new Error('STOP: the last two calls failed');
  if (mode === 'a') {
    const userCalls = s.calls.filter((c) => c.mode === 'a');
    // A declined call is the plan, not a failure; only a "join" call that never connected frees a third call.
    const failedToConnect = userCalls.filter((c) => c.expect === 'join' && c.userConnected === false).length;
    if (userCalls.length >= 3 || userCalls.length >= 2 + Math.min(1, failedToConnect)) throw new Error('STOP: no more calls to the test user\'s phone are allowed this session');
  }
  return summary;
}
