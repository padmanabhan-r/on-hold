// Regression, from the owner's Apple Support calls (1 Dec 2026, eee1b729):
// "Why is the new Apple call still showing the previous map?", then the owner's
// decisions: "Do not show the old map on a new call. Every call must have a new
// map." and (2 Dec 2026) "We dont need to save menus". The live map is built
// from an empty tree for the company and this call's own events, so nothing
// an earlier call heard can reach it.
import { VOICE_ASSISTANT_PROMPT, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { createCallState, reduceCall, type CallState } from '../../src/calls/call-state.ts';

const COMPANY = 'apple-support';
const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);

function play(bodies: readonly (readonly [number, CallEventBody])[]): CallState {
  return bodies.reduce<CallState>(
    (state, [ms, body], seq) => reduceCall(state, { kind: 'event', event: { ...body, callId: 'call-2', at: T0 + ms, seq } as CallEvent }),
    createCallState({ callId: 'call-2', companyId: COMPANY, now: T0 }),
  );
}

describe('every call draws its own map (Apple call eee1b729)', () => {
  it('draws only the start before this call has taken a step', () => {
    const state = play([[0, { type: 'call_started', companyId: COMPANY, goalLabel: 'applecare' }]]);
    expect(state.view.nodes.map((n) => n.kind)).toEqual(['start']);
    expect(state.view.edges).toEqual([]);
  });

  it("draws a call's own steps and nothing else, every one of them on its path", () => {
    const state = play([
      [0, { type: 'call_started', companyId: COMPANY, goalLabel: 'applecare' }],
      [1_000, { type: 'call_answered' }],
      [3_000, { type: 'menu_heard', text: VOICE_ASSISTANT_PROMPT, confidence: 0.9 }],
      [9_000, { type: 'on_hold' }],
    ]);
    expect(state.view.nodes.map((n) => n.kind)).toEqual(['start', 'prompt', 'outcome']);
    expect(state.view.nodes.filter((n) => n.kind === 'prompt').map((n) => n.text)).toEqual([VOICE_ASSISTANT_PROMPT]);
    expect(state.view.nodes.every((n) => n.kind === 'start' || n.active)).toBe(true);
    expect(state.view.edges.every((e) => e.active)).toBe(true);
  });
});
