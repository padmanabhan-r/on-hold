// The owner's ask on 1 Dec 2026: the demo should show the assistant answering
// a menu that wants speech, in its own voice. After "Billing and refunds" key 1,
// Cobweb Lane asks what the refund is for and listens for speech or keys; a
// spoken answer is noted and the caller goes to the refunds queue. A saved
// route still keys 2 then 1, and the engine answers the spoken step live.
import { DEMO_AGENT_GREETING, DEMO_BILLING_MENU, DEMO_MAIN_MENU, DEMO_QUEUE_INTRO, DEMO_REASON_NOTED, DEMO_REASON_PROMPT } from '@on-hold/protocol';
import { emptyTree, merge, type CallPath } from '@on-hold/menu-map';
import { describe, expect, it } from 'vitest';
import { planRoute } from '../../src/calls/route.ts';
import { agentGreetingDelayMs, fixedClipVoice, type ClipManifest } from '../../src/demo-helpline/clips.ts';
import { menuChoiceTwiml, menuOutcome, reasonAnswerTwiml } from '../../src/demo-helpline/twiml.ts';
import { clipStore, clipUrlFor, gatherAttributes, playedUrls, storedClipDir, TEST_BASE_URL, testContext } from '../support/helpline.ts';

const ctx = testContext(clipStore([storedClipDir()]));

describe('Cobweb Lane asks what the refund is for', () => {
  it('asks after billing key 1, in the phone menu voice, listening for speech or a key', () => {
    expect(menuOutcome({ menu: 'billing', attempt: 0, misses: 0, digits: '1' })).toEqual({ kind: 'reason', attempt: 0 });
    const twiml = menuChoiceTwiml(ctx, { menu: 'billing', attempt: 0, misses: 0, digits: '1' });
    expect(playedUrls(twiml)).toEqual([clipUrlFor(DEMO_REASON_PROMPT, 'menu')]);
    const gather = gatherAttributes(twiml);
    expect(gather).toMatchObject({ input: 'speech dtmf', speechTimeout: 'auto', actionOnEmptyResult: 'true', method: 'POST' });
    expect(gather?.['action']).toBe(`${TEST_BASE_URL}/demo/reason?attempt=0`);
    expect(fixedClipVoice('reason-prompt')).toBe('menu');
    expect(fixedClipVoice('reason-noted')).toBe('menu');
  });

  it('notes a spoken answer, then plays the queue message, the hold and the agent', () => {
    const twiml = reasonAnswerTwiml(ctx, { said: true, attempt: 0 });
    const played = playedUrls(twiml);
    expect(played[0]).toBe(clipUrlFor(DEMO_REASON_NOTED, 'menu'));
    expect(played[1]).toBe(clipUrlFor(DEMO_QUEUE_INTRO, 'menu'));
    expect(played.at(-1)).toBe(clipUrlFor(DEMO_AGENT_GREETING, 'agent'));
    expect(gatherAttributes(twiml)?.['action']).toBe(`${TEST_BASE_URL}/demo/agent/turn`);
  });

  it('asks once more when nothing is said, then puts the caller through anyway', () => {
    const again = reasonAnswerTwiml(ctx, { said: false, attempt: 0 });
    expect(playedUrls(again)).toEqual([clipUrlFor(DEMO_REASON_PROMPT, 'menu')]);
    expect(gatherAttributes(again)?.['action']).toBe(`${TEST_BASE_URL}/demo/reason?attempt=1`);
    const through = reasonAnswerTwiml(ctx, { said: false, attempt: 1 });
    expect(playedUrls(through)[0]).toBe(clipUrlFor(DEMO_QUEUE_INTRO, 'menu'));
  });

  it('times the agent greeting from the noted line, the queue message and the hold', () => {
    const clip = (seconds: number) => ({ file: 'x.mp3', text: '', voice: 'menu' as const, seconds, bytes: 1 });
    const manifest = { clips: { 'reason-noted': clip(1.5), 'queue-intro': clip(2) }, hold: { seconds: 31 } } as unknown as ClipManifest;
    expect(agentGreetingDelayMs(manifest)).toBe(34_500);
  });
});

describe('a saved route through the spoken step', () => {
  function treeWithSpokenStep(atMs: number) {
    const empty = emptyTree('demo-helpline');
    if (!empty.ok) throw new Error('empty tree');
    const path: CallPath = {
      companyId: 'demo-helpline',
      steps: [
        { action: { kind: 'connect' }, at: atMs, heard: { kind: 'prompt', text: DEMO_MAIN_MENU.prompt, heardAt: atMs + 1_100, confidence: 0.95, goalLabels: [] } },
        { action: { kind: 'key', keys: '2' }, at: atMs + 23_000, heard: { kind: 'prompt', text: DEMO_BILLING_MENU.prompt, heardAt: atMs + 24_100, confidence: 0.93, goalLabels: [] } },
        { action: { kind: 'key', keys: '1' }, at: atMs + 35_500, heard: { kind: 'prompt', text: DEMO_REASON_PROMPT, heardAt: atMs + 36_500, confidence: 0.9, goalLabels: [] } },
        { action: { kind: 'speech', phrase: 'A double charge on my bill' }, at: atMs + 41_000, heard: { kind: 'outcome', outcome: 'queue', heardAt: atMs + 47_000, confidence: 1, goalLabels: ['refunds'] } },
      ],
    };
    const merged = merge(empty.value, path);
    if (!merged.ok) throw new Error('merge');
    return merged.value.tree;
  }

  it('keys the leading 2 and 1, and leaves the spoken step to be answered live', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    const route = planRoute(treeWithSpokenStep(now - 60_000), 'refunds', now);
    expect(route?.sendDigits).toBe('WWW2WWW1');
    expect(route?.prompts).toEqual([DEMO_MAIN_MENU.prompt, DEMO_BILLING_MENU.prompt]);
    expect(route?.continueAt).toBe(DEMO_REASON_PROMPT);
  });
});
