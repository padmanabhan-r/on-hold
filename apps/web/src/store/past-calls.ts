// A Past_Call: what the Saved screen lists for one ended call (Req 8.2). It
// holds no transcript line and no phone number.
import type { TimeValue } from '@on-hold/menu-map';
import type { FinalCallStatus } from '@on-hold/protocol';

export interface PastCall {
  readonly id: string; // the call identifier
  readonly date: TimeValue; // when the call started
  readonly companyId: string;
  readonly reason: string;
  readonly goalLabel: string;
  readonly status: FinalCallStatus;
  readonly holdSeconds: number;
  readonly summary: string | null;
}

export const MAX_PAST_CALLS = 50;

const FINAL_STATUSES: readonly string[] = ['ended', 'missed', 'cut_off'];
const FIELDS = ['id', 'date', 'companyId', 'reason', 'goalLabel', 'status', 'holdSeconds', 'summary'] as const;

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

// A stored Past_Call, or null when a field is missing, extra or of the wrong
// type (Req 8.4).
export function parsePastCall(value: unknown): PastCall | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== FIELDS.length || !FIELDS.every((field) => keys.includes(field))) return null;
  const { id, date, companyId, reason, goalLabel, status, holdSeconds, summary } = record;
  if (!isText(id) || !isWholeNumber(date) || !isText(companyId) || !isText(reason) || !isText(goalLabel)) return null;
  if (typeof status !== 'string' || !FINAL_STATUSES.includes(status)) return null;
  if (!isWholeNumber(holdSeconds) || (summary !== null && typeof summary !== 'string')) return null;
  return Object.freeze({
    id,
    date,
    companyId,
    reason,
    goalLabel,
    status: status as FinalCallStatus,
    holdSeconds,
    summary,
  });
}

// Adds a Past_Call, or replaces the one with the same id in place, and keeps
// only the newest MAX_PAST_CALLS. The list runs oldest first.
export function withPastCall(calls: readonly PastCall[], call: PastCall): PastCall[] {
  const index = calls.findIndex((existing) => existing.id === call.id);
  const next = index === -1 ? [...calls, call] : calls.map((existing, i) => (i === index ? call : existing));
  return next.slice(Math.max(0, next.length - MAX_PAST_CALLS));
}
