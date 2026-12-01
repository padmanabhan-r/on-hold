// Regression, from the AWS server's first live call on 1 Dec 2026: the call
// was answered about 9 s in, but the page said "Dialling" until the first
// transcript line some 18 s later. The call answered Call_Event now moves the
// status on, in words that say what is happening.
import { emptyTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_GOAL_LABEL, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { createCallState, reduceCall, type CallState } from '../../src/calls/call-state.ts';
import { statusText } from '../../src/calls/status-text.ts';

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

function after(...bodies: CallEventBody[]): CallState {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) throw new Error('no tree');
  let state = createCallState({ callId: 'call-1', startTree: tree.value, now: T0 });
  bodies.forEach((body, seq) => {
    const event: CallEvent = { ...body, callId: 'call-1', at: T0 + seq * 9_000, seq };
    state = reduceCall(state, { kind: 'event', event });
  });
  return state;
}

const STARTED: CallEventBody = { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: DEMO_GOAL_LABEL };

describe('the status once the helpline answers', () => {
  it('leaves Dialling for a connected status that says the menu is being heard', () => {
    const state = after(STARTED, { type: 'call_answered' });
    expect(state.status).toBe('connected');
    expect(statusText(state.status)).toBe('Connected, listening to the menu');
  });

  it('then moves on to the menu as before', () => {
    expect(after(STARTED, { type: 'call_answered' }, { type: 'menu_heard', text: 'Press 2 for billing.', confidence: 0.9 }).status).toBe('in_menu');
  });

  it('never moves a call back to connected once it is further on', () => {
    expect(after(STARTED, { type: 'on_hold' }, { type: 'call_answered' }).status).toBe('on_hold');
  });
});
