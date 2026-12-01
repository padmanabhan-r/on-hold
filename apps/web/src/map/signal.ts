// What the map's lines carry at each moment of the call: the signal on the
// wire. Drawing only; the Call_Status stays the source of truth.
import type { CallEvent } from '@on-hold/protocol';
import type { CallStatus } from '../calls/call-state.ts';
import type { RingMode } from './to-flow.ts';

export type Signal = 'dialling' | 'menu' | 'hold' | 'answered' | 'joined' | 'still';

export function signalFor(status: CallStatus | null): Signal {
  switch (status) {
    case null:
    case 'dialling':
      return 'dialling';
    case 'connected':
    case 'in_menu':
      return 'menu';
    case 'on_hold':
      return 'hold';
    case 'person_answered':
      return 'answered';
    case 'joined':
    case 'taken_over':
      return 'joined';
    case 'missed':
    case 'ended':
    case 'cut_off':
      return 'still';
  }
}

// The keys pressed since the last thing heard: the map shows them on the
// option being taken before the next menu arrives.
export function pendingKey(events: readonly CallEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (event === undefined) continue;
    if (event.type === 'key_pressed') return event.keys;
    if (event.type === 'menu_heard' || event.type === 'on_hold' || event.type === 'person_detected') return null;
    if (event.type === 'call_ended') return null;
  }
  return null;
}

// How a line carries the signal: arrows streaming at a speed in px a second,
// in the tone of the moment, or nothing.
export interface Current {
  readonly tone: 'amber' | 'green';
  readonly speed: number;
}

export function currentFor(signal: Signal, active: boolean, latest: boolean): Current | null {
  if (!active) return null;
  switch (signal) {
    case 'menu':
      return latest ? { tone: 'amber', speed: 64 } : null;
    case 'hold':
      return { tone: 'amber', speed: 34 };
    case 'answered':
      return { tone: 'green', speed: 120 };
    case 'joined':
      return { tone: 'green', speed: 40 };
    case 'dialling':
    case 'still':
      return null;
  }
}

// How the pager ring on the current node shows the call (design.md, "Map").
export function ringFor(status: CallStatus | null): RingMode {
  switch (status) {
    case null:
    case 'dialling':
    case 'connected':
    case 'in_menu':
      return 'steady';
    case 'on_hold':
      return 'chase';
    case 'person_answered':
    case 'joined':
    case 'taken_over':
      return 'lit';
    case 'missed':
    case 'ended':
    case 'cut_off':
      return 'off';
  }
}
