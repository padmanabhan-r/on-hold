// A voice assistant is one step on the map (1 Dec 2026, from the real Apple
// and Marriott calls). Each question the assistant asked used to become its own
// Prompt_Node, reached by a Speech_Action whose phrase changed from call to
// call, so the second call to Apple drew a second "main menu" beside the first.
// Now the whole exchange is one Prompt_Node with the reserved text
// VOICE_ASSISTANT_PROMPT, and the next stage hangs off it by a Wait_Action, so
// every call through the same assistant merges into the same node.
import { emptyTree, merge, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { describe, expect, it } from 'vitest';
import { isVoiceAssistantPrompt, toCallPath, VOICE_ASSISTANT_PROMPT, type CallEvent, type CallEventBody } from '../src/index.ts';

function events(...items: readonly (readonly [number, CallEventBody])[]): CallEvent[] {
  return items.map(([at, body], seq) => ({ ...body, callId: 'c1', at, seq }) as CallEvent);
}

const STARTED: CallEventBody = { type: 'call_started', companyId: 'apple-support', goalLabel: 'applecare support' };
const heard = (text: string): CallEventBody => ({ type: 'menu_heard', text, confidence: 0.9 });
const said = (text: string): CallEventBody => ({ type: 'speech_said', text });
const VOICE = heard(VOICE_ASSISTANT_PROMPT);

function tree(...paths: (CallPath | null)[]): MenuTree {
  const empty = emptyTree('apple-support');
  if (!empty.ok) throw new Error('bad company id');
  let t = empty.value;
  for (const p of paths) {
    if (p === null) throw new Error('no path');
    const merged = merge(t, p);
    if (!merged.ok) throw new Error(merged.error.code);
    t = merged.value.tree;
  }
  return t;
}

describe('a voice assistant on the map', () => {
  it('knows its reserved prompt text, whatever the case or punctuation', () => {
    expect(isVoiceAssistantPrompt(VOICE_ASSISTANT_PROMPT)).toBe(true);
    expect(isVoiceAssistantPrompt('voice assistant.')).toBe(true);
    expect(isVoiceAssistantPrompt('Press 1 for billing.')).toBe(false);
  });

  it('is one step however many questions it asks, and the next stage hangs off it by a wait', () => {
    const path = toCallPath(
      events(
        [0, STARTED],
        [30_000, VOICE],
        [31_000, said('A question about AppleCare+ for my iPhone.')],
        [40_000, VOICE],
        [41_000, said("I'm not sure. I'd like to speak with an advisor, please.")],
        [60_000, { type: 'on_hold' }],
      ),
    );
    expect(path?.steps.map((s) => [s.action.kind, s.heard.kind === 'prompt' ? s.heard.text : s.heard.outcome])).toEqual([
      ['connect', VOICE_ASSISTANT_PROMPT],
      ['wait', 'queue'],
    ]);
  });

  it('keeps a keyed menu after the assistant as a step of its own', () => {
    const path = toCallPath(
      events(
        [0, STARTED],
        [30_000, VOICE],
        [31_000, said('Booking a room.')],
        [50_000, heard('To take a short survey, press 1.')],
        [51_000, { type: 'key_pressed', keys: '2', reason: 'decline' }],
        [70_000, { type: 'person_detected', confidence: 0.9 }],
      ),
    );
    expect(path?.steps.map((s) => s.action)).toEqual([{ kind: 'connect' }, { kind: 'wait' }, { kind: 'key', keys: '2' }]);
  });

  it('merges a second call through the same assistant into the same node, even when it said other things', () => {
    const first = toCallPath(
      events([0, STARTED], [30_000, VOICE], [31_000, said('AppleCare+ for my iPhone.')], [60_000, { type: 'on_hold' }]),
    );
    const second = toCallPath(
      events(
        [100_000, STARTED],
        [125_000, VOICE],
        [126_000, said('A question about my iPhone cover.')],
        [140_000, VOICE],
        [141_000, said('Can I speak with an advisor, please?')],
        [170_000, { type: 'on_hold' }],
      ),
    );
    const t = tree(first, second);
    const prompts = t.nodes.filter((n) => n.kind === 'prompt');
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({ text: VOICE_ASSISTANT_PROMPT });
    expect(t.nodes.filter((n) => n.kind === 'outcome')).toHaveLength(1);
  });
});
