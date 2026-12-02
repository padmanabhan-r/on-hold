// Regression, from the owner after the Marriott call (1 Dec 2026, f4c75157):
// "The boxes drawn on map must be perfect and accurate and not random." For
// the demo and every real helpline call so far, the Call_Events the engine now
// sends draw exactly these steps, with these names. The events are written by
// hand from each call's log and transcript (server
// test/fixtures/transcripts), as the fixed engine sends them: only real menus,
// the voice assistant as one step, the queue and the person.
import { buildMapView, emptyTree, merge, type MenuTree } from '@on-hold/menu-map';
import { DEMO_BILLING_MENU, DEMO_MAIN_MENU, toCallPath, VOICE_ASSISTANT_PROMPT, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { nodeNames, stepLabels } from '../../src/map/node-names.ts';

function events(companyId: string, bodies: readonly CallEventBody[]): CallEvent[] {
  return [{ type: 'call_started', companyId, goalLabel: 'help' } as CallEventBody, ...bodies].map(
    (body, seq) => ({ ...body, callId: 'call-1', at: 1_000 + seq * 1_000, seq }) as CallEvent,
  );
}

// The names of the drawn steps, in path order after the start.
function drawn(list: readonly CallEvent[]): string[] {
  const path = toCallPath(list);
  if (path === null) return [];
  const empty = emptyTree(path.companyId);
  if (!empty.ok) throw new Error('no tree');
  const merged = merge(empty.value, path);
  if (!merged.ok) throw new Error(`merge failed: ${merged.error.code}`);
  const tree: MenuTree = merged.value.tree;
  const view = buildMapView(tree, path);
  if (!view.ok) throw new Error('no view');
  const names = nodeNames(view.value, stepLabels(list));
  return view.value.nodes
    .filter((node) => node.active && node.kind !== 'start')
    .sort((a, b) => a.depth - b.depth)
    .map((node) => names.get(node.id) ?? '');
}

const VA: CallEventBody = { type: 'menu_heard', text: VOICE_ASSISTANT_PROMPT, confidence: 1 };
const said = (text: string): CallEventBody => ({ type: 'speech_said', text });
const ON_HOLD: CallEventBody = { type: 'on_hold' };
const PERSON: CallEventBody = { type: 'person_detected', confidence: 0.95 };
const ENGLISH = 'To continue in English, press 1. Pour continuer en français, veuillez appuyer sur le 2.';

describe('the map of each call so far (owner, 1 Dec 2026)', () => {
  it('the demo: Main menu, Billing and refunds, Voice assistant, Refund queue, then a person', () => {
    const list = events('demo-helpline', [
      { type: 'call_answered' },
      { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 },
      { type: 'key_pressed', keys: '2', reason: 'Billing.' },
      { type: 'step_labelled', text: DEMO_MAIN_MENU.prompt, label: 'Main menu' },
      { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 0.9 },
      { type: 'key_pressed', keys: '1', reason: 'A refund.' },
      { type: 'step_labelled', text: DEMO_BILLING_MENU.prompt, label: 'Billing and refunds' },
      VA,
      said('A double charge on my bill.'),
      ON_HOLD,
      PERSON,
    ]);
    expect(drawn(list)).toEqual(['Main menu', 'Billing and refunds', 'Voice assistant', 'Person']);
  });

  it('Apple Support, three calls: the voice assistant, and nothing else', () => {
    for (const ending of [[] as CallEventBody[], [{ type: 'call_ended', status: 'cut_off' } as CallEventBody]]) {
      const list = events('apple-support', [{ type: 'call_answered' }, VA, said('I have a question about AppleCare+ coverage for my iPhone.'), ...ending]);
      expect(drawn(list)).toEqual(['Voice assistant']);
    }
  });

  it('Marriott Reservations, two calls: the voice assistant, the transfer, and James', () => {
    const toQueue = events('marriott-reservations', [{ type: 'call_answered' }, VA, said('I have a question about booking a room in Chicago next month.'), ON_HOLD]);
    expect(drawn(toQueue)).toEqual(['Voice assistant', 'Queue']);
    const james = events('marriott-reservations', [{ type: 'call_answered' }, VA, said('A room in Chicago.'), ON_HOLD, PERSON]);
    expect(drawn(james)).toEqual(['Voice assistant', 'Person']);
  });

  it('Costco Member Services: the voice assistant, the transfer, then Joseph', () => {
    const list = events('costco-member-services', [{ type: 'call_answered' }, VA, said('Upgrading to Executive.'), ON_HOLD, PERSON]);
    expect(drawn(list)).toEqual(['Voice assistant', 'Person']);
  });

  it('WestJet: the language choice, pressed 1 for English, then the voice assistant', () => {
    const list = events('westjet', [
      { type: 'call_answered' },
      { type: 'menu_heard', text: ENGLISH, confidence: 0.9 },
      { type: 'key_pressed', keys: '1', reason: 'English.' },
      VA,
      said('I have a question about the checked baggage allowance.'),
    ]);
    // Named before the Planning_Model's name arrives, and the same after it.
    expect(drawn(list)).toEqual(['Language choice', 'Voice assistant']);
    const named = [...list, { type: 'step_labelled', text: ENGLISH, label: 'Language choice', callId: 'call-1', at: 99_000, seq: list.length } as CallEvent];
    expect(drawn(named)).toEqual(['Language choice', 'Voice assistant']);
  });

  it('a name never changes which box a step is: the same text keeps one node', () => {
    const before = events('demo-helpline', [{ type: 'call_answered' }, { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 }]);
    const after = [...before, { type: 'step_labelled', text: DEMO_MAIN_MENU.prompt, label: 'Choices', callId: 'call-1', at: 50_000, seq: before.length } as CallEvent];
    expect(toCallPath(after)).toEqual(toCallPath(before));
    expect(drawn(after)).toEqual(['Choices']);
  });
});
