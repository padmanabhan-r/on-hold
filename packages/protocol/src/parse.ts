// The Event_Parser (Req 1.4, 1.5). It checks `type` first, then each field in
// declaration order (callId, at, seq, then the type's own fields), then any
// extra keys, and reports the first fault found.
import { emptyTree, type Result } from '@on-hold/menu-map';
import { CALL_EVENT_TYPES, type CallEvent, type CallEventType } from './events.ts';

export type ParseReason = 'not_object' | 'unknown_type' | 'missing' | 'wrong_type' | 'not_allowed' | 'unknown_field';
export interface ParseError {
  readonly field: string; // '$' when the value as a whole is at fault
  readonly reason: ParseReason;
}

type FieldCheck = (value: unknown) => 'wrong_type' | 'not_allowed' | null;

function stringMatching(test: (value: string) => boolean): FieldCheck {
  return (value) => {
    if (typeof value !== 'string') return 'wrong_type';
    return test(value) ? null : 'not_allowed';
  };
}

function numberMatching(test: (value: number) => boolean): FieldCheck {
  return (value) => {
    if (typeof value !== 'number') return 'wrong_type';
    return test(value) ? null : 'not_allowed';
  };
}

const text = stringMatching((value) => value.trim() !== '');
const callId = stringMatching((value) => /^[a-z0-9-]{1,64}$/.test(value));
const keys = stringMatching((value) => /^[0-9*#]+$/.test(value));
// A Company_Id is valid exactly when menu-map can make an empty tree for it (Req 1.12 there).
const companyId = stringMatching((value) => emptyTree(value).ok);
const timeValue = numberMatching((value) => Number.isSafeInteger(value) && value >= 0);
const seq = timeValue;
const confidence = numberMatching((value) => value >= 0 && value <= 1); // NaN fails both
// A map step's name: one short line, 1 to 40 characters, no line breaks.
export const STEP_LABEL_MAX_CHARS = 40;
const stepLabel = stringMatching((value) => value.trim() !== '' && value.length <= STEP_LABEL_MAX_CHARS && !/[\r\n]/.test(value));
// A Join_Window length: whole seconds, 1 to 300.
const windowSeconds = numberMatching((value) => Number.isInteger(value) && value >= 1 && value <= 300);
function oneOf(allowed: readonly string[]): FieldCheck {
  return stringMatching((value) => allowed.includes(value));
}

type Fields = readonly (readonly [string, FieldCheck])[];

const META_FIELDS: Fields = [
  ['callId', callId],
  ['at', timeValue],
  ['seq', seq],
];

const BODY_FIELDS: Readonly<Record<CallEventType, Fields>> = {
  call_started: [
    ['companyId', companyId],
    ['goalLabel', text],
  ],
  menu_heard: [
    ['text', text],
    ['confidence', confidence],
  ],
  step_labelled: [
    ['text', text],
    ['label', stepLabel],
  ],
  key_pressed: [
    ['keys', keys],
    ['reason', text],
  ],
  speech_said: [['text', text]],
  transcript_line: [
    ['text', text],
    ['speaker', oneOf(['menu', 'assistant', 'agent'])],
  ],
  call_answered: [],
  on_hold: [],
  person_detected: [['confidence', confidence]],
  join_window_opened: [['seconds', windowSeconds]],
  user_joined: [],
  user_took_over: [],
  handed_back: [],
  call_ended: [['status', oneOf(['ended', 'missed', 'cut_off'])]],
  summary: [['text', text]],
};

function fail(field: string, reason: ParseReason): Result<CallEvent, ParseError> {
  return Object.freeze({ ok: false, error: Object.freeze({ field, reason }) });
}

function isEventType(value: string): value is CallEventType {
  return (CALL_EVENT_TYPES as readonly string[]).includes(value);
}

export function parseCallEvent(value: unknown): Result<CallEvent, ParseError> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail('$', 'not_object');
  const record = value as Readonly<Record<string, unknown>>;

  if (!Object.hasOwn(record, 'type')) return fail('type', 'missing');
  const type = record['type'];
  if (typeof type !== 'string') return fail('type', 'wrong_type');
  if (!isEventType(type)) return fail('type', 'unknown_type');

  const fields = [...META_FIELDS, ...BODY_FIELDS[type]];
  const copy: Record<string, unknown> = { type };
  for (const [name, check] of fields) {
    if (!Object.hasOwn(record, name)) return fail(name, 'missing');
    const reason = check(record[name]);
    if (reason !== null) return fail(name, reason);
    copy[name] = record[name];
  }
  for (const key of Object.keys(record)) {
    if (!Object.hasOwn(copy, key)) return fail(key, 'unknown_field');
  }
  // Every field was checked against its type's definition above.
  return Object.freeze({ ok: true, value: Object.freeze(copy) as unknown as CallEvent });
}
