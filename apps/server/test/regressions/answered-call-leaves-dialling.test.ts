// Regression, from the AWS server's first live call on 1 Dec 2026: the demo
// helpline answered about 9 s after the start, but the page still said
// "Dialling" until the first transcript line, some 27 s in, because no
// Call_Event said the call was answered. Now the engine says so the moment
// Twilio reports the call in progress.
import { describe, expect, it } from 'vitest';
import type { CallEvent } from '@on-hold/protocol';
import { parseCallEvent } from '@on-hold/protocol';
import type { Effect } from '../../src/calls/state.ts';
import { EngineDriver } from '../support/engine-driver.ts';

function run(): { events: CallEvent[]; answeredAt: number } {
  const d = new EngineDriver();
  const fx: Effect[] = [];
  const feed = (input: Parameters<EngineDriver['feed']>[0]): void => void fx.push(...d.feed(input));
  const later = (ms: number): number => (d.now += ms);
  feed({ kind: 'start', nowMs: later(0), callId: 'call-1', anonId: 'anon-a', companyId: 'demo-helpline', reason: 'I need a refund', tree: null });
  const ask = d.state.calls['call-1']?.ask;
  feed({ kind: 'modelAnswer', nowMs: later(400), callId: 'call-1', askId: ask?.askId ?? -1, answer: { purpose: 'goal', goalLabel: 'refunds' }, usage: null });
  feed({ kind: 'created', nowMs: later(300), callId: 'call-1' });
  feed({ kind: 'callStatus', nowMs: later(1_000), callId: 'call-1', status: 'ringing' });
  const answeredAt = later(8_000);
  feed({ kind: 'callStatus', nowMs: answeredAt, callId: 'call-1', status: 'in-progress' });
  feed({ kind: 'callStatus', nowMs: later(500), callId: 'call-1', status: 'in-progress' });
  return { events: fx.flatMap((e) => (e.kind === 'emit' ? [e.event] : [])), answeredAt };
}

describe('a call the helpline answers', () => {
  it('says it was answered at once, once, before anything is heard', () => {
    const { events, answeredAt } = run();
    expect(events.map((e) => e.type)).toEqual(['call_started', 'call_answered']);
    expect(events[1]?.at).toBe(answeredAt);
  });

  it('sends a Call_Event the Event_Parser accepts', () => {
    const answered = run().events.find((e) => e.type === 'call_answered');
    expect(parseCallEvent(JSON.parse(JSON.stringify(answered)))).toMatchObject({ ok: true });
  });
});
