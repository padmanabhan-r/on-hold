// The demo now asks what the refund is for, and the assistant answers out loud
// in its own voice (owner, 1 Dec 2026). The page shows that answer as the
// assistant's line while the menu is being worked, as it does the notice.
import { emptyTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_GOAL_LABEL, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { createCallState, reduceCall, type CallState } from '../../src/calls/call-state.ts';

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

function after(...bodies: CallEventBody[]): CallState {
  const tree = emptyTree(DEMO_COMPANY_ID);
  if (!tree.ok) throw new Error('no tree');
  let state = createCallState({ callId: 'call-1', startTree: tree.value, now: T0 });
  bodies.forEach((body, seq) => {
    const event: CallEvent = { ...body, callId: 'call-1', at: T0 + seq * 5_000, seq };
    state = reduceCall(state, { kind: 'event', event });
  });
  return state;
}

const STARTED: CallEventBody = { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: DEMO_GOAL_LABEL };
const ASKED: CallEventBody = { type: 'transcript_line', speaker: 'menu', text: 'Refunds. In a few words, please tell us what the refund is for.' };

describe('the assistant answering a menu out loud', () => {
  it('shows what it said as the assistant speaking', () => {
    const state = after(STARTED, ASKED, { type: 'speech_said', text: 'A double charge on my electricity bill' });
    expect(state.transcript).toEqual({ text: 'A double charge on my electricity bill', speaker: 'assistant' });
    // The status itself is left as it was (pwa Req 5.1).
    expect(state.status).toBe('dialling');
  });

  it('shows nothing new once the user has joined', () => {
    const state = after(STARTED, { type: 'user_joined' }, { type: 'speech_said', text: 'Refund please' });
    expect(state.transcript?.text).not.toBe('Refund please');
  });
});
