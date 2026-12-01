import type { CallPath } from '@on-hold/menu-map';
import { describe, expect, it } from 'vitest';
import { FIRST_RECORDING, toCallPath, type CallEvent, type CallEventBody } from '../src/index.ts';
import { play } from './support/play.ts';

// Stamps bodies in order: `at` from the pair, seq from the position.
function events(...items: readonly (readonly [number, CallEventBody])[]): CallEvent[] {
  return items.map(([at, body], seq) => ({ ...body, callId: 'c1', at, seq }) as CallEvent);
}

const STARTED: CallEventBody = { type: 'call_started', companyId: 'demo-helpline', goalLabel: 'refunds' };
const menu = (text: string): CallEventBody => ({ type: 'menu_heard', text, confidence: 0.9 });
const key = (keys: string): CallEventBody => ({ type: 'key_pressed', keys, reason: 'why' });

describe('toCallPath', () => {
  it('is null before a call started and a menu heard', () => {
    expect(toCallPath([])).toBeNull();
    expect(toCallPath(events([0, STARTED], [500, key('1')], [900, { type: 'on_hold' }]))).toBeNull();
    expect(toCallPath(events([0, menu('Press 1.')]))).toBeNull();
  });

  it('makes step 0 a Connect_Action at the call start', () => {
    expect(toCallPath(events([100, STARTED], [2000, menu('Press 1.')]))).toEqual({
      companyId: 'demo-helpline',
      steps: [
        {
          action: { kind: 'connect' },
          at: 100,
          heard: { kind: 'prompt', text: 'Press 1.', heardAt: 2000, confidence: 0.9, goalLabels: [] },
        },
      ],
    });
  });

  it('closes a step with the pending key, or a wait when none is pending', () => {
    const path = toCallPath(
      events([0, STARTED], [1000, menu('A')], [1500, key('2')], [3000, menu('B')], [6000, menu('C')]),
    );
    expect(path?.steps.map((step) => [step.action, step.at, step.heard.heardAt])).toEqual([
      [{ kind: 'connect' }, 0, 1000],
      [{ kind: 'key', keys: '2' }, 1500, 3000],
      [{ kind: 'wait' }, 6000, 6000],
    ]);
  });

  it('turns speech said into a Speech_Action', () => {
    const path = toCallPath(
      events([0, STARTED], [1000, menu('Say refund.')], [1500, { type: 'speech_said', text: 'refund' }], [3000, menu('B')]),
    );
    expect(path?.steps[1]?.action).toEqual({ kind: 'speech', phrase: 'refund' });
  });

  it('adds a queue outcome on hold, then replaces it with a person', () => {
    const base = events([0, STARTED], [1000, menu('A')], [1500, key('1')], [4000, { type: 'on_hold' }]);
    expect(toCallPath(base)?.steps.at(-1)).toEqual({
      action: { kind: 'key', keys: '1' },
      at: 1500,
      heard: { kind: 'outcome', outcome: 'queue', heardAt: 4000, confidence: 1, goalLabels: ['refunds'] },
    });
    const answered = toCallPath([...base, { type: 'person_detected', confidence: 0.8, callId: 'c1', at: 9000, seq: 4 }]);
    expect(answered?.steps).toHaveLength(2);
    expect(answered?.steps.at(-1)).toEqual({
      action: { kind: 'key', keys: '1' },
      at: 1500,
      heard: { kind: 'outcome', outcome: 'person', heardAt: 9000, confidence: 0.8, goalLabels: ['refunds'] },
    });
  });

  it('closes a step with a person when no hold came first', () => {
    const path = toCallPath(events([0, STARTED], [1000, menu('A')], [1500, key('0')], [3000, { type: 'person_detected', confidence: 0.7 }]));
    expect(path?.steps.at(-1)?.heard).toMatchObject({ kind: 'outcome', outcome: 'person', heardAt: 3000 });
  });

  it('adds nothing after the outcome except the person replacing the queue', () => {
    const path = toCallPath(
      events(
        [0, STARTED],
        [1000, menu('A')],
        [1500, key('1')],
        [4000, { type: 'person_detected', confidence: 0.9 }],
        [5000, menu('Late menu')],
        [6000, { type: 'on_hold' }],
        [7000, { type: 'person_detected', confidence: 0.5 }],
      ),
    );
    expect(path?.steps).toHaveLength(2);
    expect(path?.steps.at(-1)?.heard).toMatchObject({ outcome: 'person', heardAt: 4000, confidence: 0.9 });
  });

  it('stops where the user took over: their own keys and anything after a hand-back are never placed', () => {
    const path = toCallPath(
      events(
        [0, STARTED],
        [1000, menu('A')],
        [1500, key('2')],
        [3000, menu('B')],
        [4000, { type: 'user_took_over' }],
        [9000, { type: 'handed_back' }],
        [9000, { type: 'on_hold' }],
        [12000, menu('C')],
        [20000, { type: 'person_detected', confidence: 0.9 }],
      ),
    );
    expect(path?.steps.map((step) => [step.action, step.heard.kind])).toEqual([
      [{ kind: 'connect' }, 'prompt'],
      [{ kind: 'key', keys: '2' }, 'prompt'],
    ]);
  });

  it('gives the First_Recording a three-step path ending at a person', () => {
    const expected: CallPath = {
      companyId: 'demo-helpline',
      steps: [
        {
          action: { kind: 'connect' },
          at: 0,
          heard: { kind: 'prompt', text: expect.stringContaining('press 2') as string, heardAt: 2000, confidence: 0.94, goalLabels: [] },
        },
        {
          action: { kind: 'key', keys: '2' },
          at: 3500,
          heard: { kind: 'prompt', text: expect.stringContaining('For a refund, press 1') as string, heardAt: 6000, confidence: 0.91, goalLabels: [] },
        },
        {
          action: { kind: 'key', keys: '1' },
          at: 7500,
          heard: { kind: 'outcome', outcome: 'person', heardAt: 50000, confidence: 0.97, goalLabels: ['refunds'] },
        },
      ],
    };
    expect(toCallPath(play(FIRST_RECORDING, 'joined'))).toEqual(expected);
  });
});
