// What the map's lines carry at each moment of the call.
import type { CallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { currentFor, pendingKey, ringFor, signalFor } from '../src/map/signal.ts';

const at = (body: Record<string, unknown>, seq: number) => ({ ...body, callId: 'c', seq, at: seq }) as unknown as CallEvent;

describe('signal', () => {
  it('names the signal for each status', () => {
    expect([null, 'dialling', 'in_menu', 'on_hold', 'person_answered', 'joined', 'ended', 'missed', 'cut_off'].map((status) => signalFor(status as never))).toEqual([
      'dialling',
      'dialling',
      'menu',
      'hold',
      'answered',
      'joined',
      'still',
      'still',
      'still',
    ]);
    expect(ringFor('on_hold')).toBe('chase');
    expect(ringFor('person_answered')).toBe('lit');
    expect(ringFor('ended')).toBe('off');
  });

  it('streams arrows on the whole path on hold, green and faster when a person answers, and nothing once the call ends', () => {
    expect(currentFor('menu', true, false)).toBeNull();
    expect(currentFor('menu', true, true)?.tone).toBe('amber');
    expect(currentFor('hold', true, false)?.tone).toBe('amber');
    const hold = currentFor('hold', true, false)?.speed ?? 0;
    const answered = currentFor('answered', true, false);
    expect(answered?.tone).toBe('green');
    expect(answered?.speed ?? 0).toBeGreaterThan(hold);
    expect(currentFor('hold', false, false)).toBeNull();
    expect(currentFor('still', true, true)).toBeNull();
    expect(currentFor('dialling', true, true)).toBeNull();
  });

  it('holds the keys pressed until the next thing is heard', () => {
    const menu = at({ type: 'menu_heard', text: 'Press 2', confidence: 1 }, 0);
    const key = at({ type: 'key_pressed', keys: '2', reason: 'x' }, 1);
    const line = at({ type: 'transcript_line', speaker: 'menu', text: 'x' }, 2);
    expect(pendingKey([menu])).toBeNull();
    expect(pendingKey([menu, key])).toBe('2');
    expect(pendingKey([menu, key, line])).toBe('2');
    expect(pendingKey([menu, key, line, at({ type: 'menu_heard', text: 'y', confidence: 1 }, 3)])).toBeNull();
    expect(pendingKey([menu, key, at({ type: 'on_hold' }, 3)])).toBeNull();
  });
});
