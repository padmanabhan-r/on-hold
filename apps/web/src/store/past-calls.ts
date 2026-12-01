// A Past_Call: what Past calls lists for one ended call (Req 8.2), and what
// its details page shows. It holds no transcript line and no phone number.
// `path` is the menu path the call took, when it heard a menu at all; calls
// saved before it was kept have none.
import type { Action, CallPath, HeardItem, PathStep, TimeValue } from '@on-hold/menu-map';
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
  readonly path?: CallPath | null;
  readonly answered?: boolean; // a person picked up
  readonly joined?: boolean; // and you joined them
  readonly lengthSeconds?: number; // from the call starting to it ending
  readonly endedByYou?: boolean; // you tapped End call
  readonly companyName?: string; // the name as the app showed it, for a company off this build's list
  readonly sample?: boolean; // the recorded sample: no line was opened
}

export const MAX_PAST_CALLS = 50;

const FINAL_STATUSES: readonly string[] = ['ended', 'missed', 'cut_off'];
const FIELDS = ['id', 'date', 'companyId', 'reason', 'goalLabel', 'status', 'holdSeconds', 'summary'] as const;
const OPTIONAL_FIELDS: readonly string[] = ['path', 'answered', 'joined', 'lengthSeconds', 'endedByYou', 'companyName', 'sample'];
const OUTCOMES: readonly string[] = ['queue', 'person', 'message', 'cut_off', 'unknown'];

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseAction(value: unknown): Action | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case 'connect':
    case 'wait':
      return { kind: value.kind };
    case 'key':
      return isText(value.keys) ? { kind: 'key', keys: value.keys } : null;
    case 'speech':
      return isText(value.phrase) ? { kind: 'speech', phrase: value.phrase } : null;
    default:
      return null;
  }
}

function parseHeard(value: unknown): HeardItem | null {
  if (!isRecord(value)) return null;
  const { heardAt, confidence, goalLabels } = value;
  if (!isWholeNumber(heardAt) || typeof confidence !== 'number' || !Array.isArray(goalLabels)) return null;
  if (!goalLabels.every((label) => typeof label === 'string')) return null;
  const base = { heardAt, confidence, goalLabels: goalLabels as string[] };
  if (value.kind === 'prompt') return isText(value.text) ? { ...base, kind: 'prompt', text: value.text } : null;
  if (value.kind !== 'outcome' || typeof value.outcome !== 'string' || !OUTCOMES.includes(value.outcome)) return null;
  if (value.outcome === 'message') return isText(value.text) ? { ...base, kind: 'outcome', outcome: 'message', text: value.text } : null;
  return { ...base, kind: 'outcome', outcome: value.outcome as Exclude<HeardItem & { kind: 'outcome' }, { outcome: 'message' }>['outcome'] };
}

// A stored Call_Path's shape. buildMapView checks it against the tree before
// drawing it; this only makes sure the words can be shown.
export function parseCallPath(value: unknown, companyId: string): CallPath | null {
  if (!isRecord(value) || value.companyId !== companyId || !Array.isArray(value.steps)) return null;
  const steps: PathStep[] = [];
  for (const raw of value.steps) {
    if (!isRecord(raw) || !isWholeNumber(raw.at)) return null;
    const action = parseAction(raw.action);
    const heard = parseHeard(raw.heard);
    if (action === null || heard === null) return null;
    steps.push({ action, at: raw.at, heard });
  }
  return { companyId, steps };
}

// A stored Past_Call, or null when a field is missing, extra or of the wrong
// type (Req 8.4).
export function parsePastCall(value: unknown): PastCall | null {
  if (!isRecord(value)) return null;
  const record = value;
  const keys = Object.keys(record);
  const known = keys.filter((key) => (FIELDS as readonly string[]).includes(key));
  if (known.length !== FIELDS.length || keys.some((key) => !known.includes(key) && !OPTIONAL_FIELDS.includes(key))) return null;
  const { id, date, companyId, reason, goalLabel, status, holdSeconds, summary } = record;
  if (!isText(id) || !isWholeNumber(date) || !isText(companyId) || !isText(reason) || !isText(goalLabel)) return null;
  if (typeof status !== 'string' || !FINAL_STATUSES.includes(status)) return null;
  if (!isWholeNumber(holdSeconds) || (summary !== null && typeof summary !== 'string')) return null;
  const { answered, joined, lengthSeconds, endedByYou, companyName, sample } = record;
  if ((answered !== undefined && typeof answered !== 'boolean') || (joined !== undefined && typeof joined !== 'boolean')) return null;
  if (lengthSeconds !== undefined && !isWholeNumber(lengthSeconds)) return null;
  if (endedByYou !== undefined && typeof endedByYou !== 'boolean') return null;
  if (sample !== undefined && typeof sample !== 'boolean') return null;
  if (companyName !== undefined && (!isText(companyName) || companyName.length > 80)) return null;
  let path: CallPath | null = null;
  if ('path' in record && record.path !== null) {
    path = parseCallPath(record.path, companyId);
    if (path === null) return null;
  }
  return Object.freeze({
    id,
    date,
    companyId,
    reason,
    goalLabel,
    status: status as FinalCallStatus,
    holdSeconds,
    summary,
    ...(path === null ? {} : { path }),
    ...(answered === undefined ? {} : { answered }),
    ...(joined === undefined ? {} : { joined }),
    ...(lengthSeconds === undefined ? {} : { lengthSeconds }),
    ...(endedByYou === undefined ? {} : { endedByYou }),
    ...(companyName === undefined ? {} : { companyName }),
    ...(sample === undefined ? {} : { sample }),
  });
}

// Adds a Past_Call, or replaces the one with the same id in place, and keeps
// only the newest MAX_PAST_CALLS. The list runs oldest first.
export function withPastCall(calls: readonly PastCall[], call: PastCall): PastCall[] {
  const index = calls.findIndex((existing) => existing.id === call.id);
  const next = index === -1 ? [...calls, call] : calls.map((existing, i) => (i === index ? call : existing));
  return next.slice(Math.max(0, next.length - MAX_PAST_CALLS));
}
