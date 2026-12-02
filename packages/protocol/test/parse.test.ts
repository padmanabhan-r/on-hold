import { describe, expect, it } from 'vitest';
import { CALL_EVENT_TYPES, parseCallEvent, type CallEvent, type ParseError } from '../src/index.ts';

const META = { callId: 'demo-call-1', at: 1000, seq: 3 };

// One valid example of each Call_Event type (Req 1.1, 1.2).
const VALID: readonly CallEvent[] = [
  { ...META, type: 'call_started', companyId: 'demo-helpline', goalLabel: 'refunds' },
  { ...META, type: 'call_answered' },
  { ...META, type: 'menu_heard', text: 'For billing, press 2.', confidence: 0.9 },
  { ...META, type: 'step_labelled', text: 'For billing, press 2.', label: 'Main menu' },
  { ...META, type: 'key_pressed', keys: '2#', reason: 'Billing handles refunds.' },
  { ...META, type: 'speech_said', text: 'refund' },
  { ...META, type: 'transcript_line', text: 'Please hold.', speaker: 'menu' },
  { ...META, type: 'on_hold' },
  { ...META, type: 'person_detected', confidence: 1 },
  { ...META, type: 'join_window_opened', seconds: 30 },
  { ...META, type: 'user_joined' },
  { ...META, type: 'user_took_over' },
  { ...META, type: 'handed_back' },
  { ...META, type: 'call_ended', status: 'cut_off' },
  { ...META, type: 'summary', text: 'Reached refunds.' },
];

function errorOf(value: unknown): ParseError {
  const result = parseCallEvent(value);
  if (result.ok) throw new Error('expected a parse error');
  return result.error;
}

describe('a step name', () => {
  it('is one short line', () => {
    expect(parseCallEvent({ ...META, type: 'step_labelled', text: 'Menu', label: 'x'.repeat(41) })).toMatchObject({ ok: false, error: { field: 'label', reason: 'not_allowed' } });
    expect(parseCallEvent({ ...META, type: 'step_labelled', text: 'Menu', label: 'Main\nmenu' })).toMatchObject({ ok: false, error: { field: 'label', reason: 'not_allowed' } });
  });
});

describe('parseCallEvent accepts each Call_Event type', () => {
  it('has one example for every type', () => {
    expect(VALID.map((event) => event.type)).toEqual([...CALL_EVENT_TYPES]);
  });

  it.each(VALID.map((event) => [event.type, event] as const))('returns an equal, frozen %s', (_type, event) => {
    const result = parseCallEvent(event);
    expect(result).toEqual({ ok: true, value: event });
    if (!result.ok) return;
    expect(result.value).not.toBe(event);
    expect(Object.isFrozen(result.value)).toBe(true);
  });

  it('accepts seq 0 and the edges of the allowed ranges', () => {
    for (const value of [
      { ...META, seq: 0, at: 0, type: 'menu_heard', text: 'x', confidence: 0 },
      { ...META, at: Number.MAX_SAFE_INTEGER, type: 'person_detected', confidence: 1 },
      { ...META, callId: 'a'.repeat(64), type: 'on_hold' },
    ]) {
      expect(parseCallEvent(value).ok).toBe(true);
    }
  });
});

describe('parseCallEvent rejects with a reason and a field (Req 1.5)', () => {
  it('not_object', () => {
    for (const value of [null, undefined, 'on_hold', 3, ['on_hold']]) {
      expect(errorOf(value)).toEqual({ field: '$', reason: 'not_object' });
    }
  });

  it('missing, wrong_type and unknown_type for type, checked first', () => {
    expect(errorOf({})).toEqual({ field: 'type', reason: 'missing' });
    expect(errorOf({ type: 7 })).toEqual({ field: 'type', reason: 'wrong_type' });
    expect(errorOf({ type: 'hung_up', extra: 1 })).toEqual({ field: 'type', reason: 'unknown_type' });
  });

  it('missing, for a shared field and for a type field, in declaration order', () => {
    expect(errorOf({ type: 'on_hold', at: 1, seq: 0 })).toEqual({ field: 'callId', reason: 'missing' });
    expect(errorOf({ ...META, type: 'menu_heard', confidence: 0.5 })).toEqual({ field: 'text', reason: 'missing' });
    expect(errorOf({ ...META, type: 'menu_heard' })).toEqual({ field: 'text', reason: 'missing' });
  });

  it('wrong_type', () => {
    expect(errorOf({ ...META, at: '1000', type: 'on_hold' })).toEqual({ field: 'at', reason: 'wrong_type' });
    expect(errorOf({ ...META, type: 'key_pressed', keys: 2, reason: 'r' })).toEqual({
      field: 'keys',
      reason: 'wrong_type',
    });
    expect(errorOf({ ...META, type: 'person_detected', confidence: '0.9' })).toEqual({
      field: 'confidence',
      reason: 'wrong_type',
    });
  });

  it('not_allowed', () => {
    const cases: readonly [unknown, ParseError][] = [
      [{ ...META, callId: 'Call_1', type: 'on_hold' }, { field: 'callId', reason: 'not_allowed' }],
      [{ ...META, callId: 'a'.repeat(65), type: 'on_hold' }, { field: 'callId', reason: 'not_allowed' }],
      [{ ...META, at: -1, type: 'on_hold' }, { field: 'at', reason: 'not_allowed' }],
      [{ ...META, at: 1.5, type: 'on_hold' }, { field: 'at', reason: 'not_allowed' }],
      [{ ...META, seq: -1, type: 'on_hold' }, { field: 'seq', reason: 'not_allowed' }],
      [{ ...META, type: 'call_started', companyId: 'Demo', goalLabel: 'r' }, { field: 'companyId', reason: 'not_allowed' }],
      [{ ...META, type: 'call_started', companyId: 'demo', goalLabel: ' ' }, { field: 'goalLabel', reason: 'not_allowed' }],
      [{ ...META, type: 'menu_heard', text: 'x', confidence: 1.1 }, { field: 'confidence', reason: 'not_allowed' }],
      [{ ...META, type: 'menu_heard', text: 'x', confidence: Number.NaN }, { field: 'confidence', reason: 'not_allowed' }],
      [{ ...META, type: 'key_pressed', keys: '2a', reason: 'r' }, { field: 'keys', reason: 'not_allowed' }],
      [{ ...META, type: 'key_pressed', keys: '', reason: 'r' }, { field: 'keys', reason: 'not_allowed' }],
      [{ ...META, type: 'transcript_line', text: 'x', speaker: 'caller' }, { field: 'speaker', reason: 'not_allowed' }],
      [{ ...META, type: 'call_ended', status: 'joined' }, { field: 'status', reason: 'not_allowed' }],
      [{ ...META, type: 'summary', text: '' }, { field: 'text', reason: 'not_allowed' }],
    ];
    for (const [value, error] of cases) expect(errorOf(value)).toEqual(error);
  });

  it('unknown_field, after every defined field is checked', () => {
    expect(errorOf({ ...META, type: 'on_hold', phone: 'x' })).toEqual({ field: 'phone', reason: 'unknown_field' });
    expect(errorOf({ ...META, type: 'user_joined', confidence: 1 })).toEqual({
      field: 'confidence',
      reason: 'unknown_field',
    });
    expect(errorOf({ ...META, type: 'summary', text: '', extra: 1 })).toEqual({ field: 'text', reason: 'not_allowed' });
  });

  it('returns no Call_Event with an error', () => {
    expect(parseCallEvent({ ...META, type: 'on_hold', extra: 1 })).not.toHaveProperty('value');
  });
});
