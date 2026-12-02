// Short names for map nodes (drawing only), from the Map_View alone.
import { buildMapView, emptyTree, merge, type MapView, type MapViewAction, type MapViewNode, type OutcomeKind } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, toCallPath, type CallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { clip, nodeNames, shortLabel } from '../src/map/node-names.ts';
import { headSegments } from '../src/routes/LiveCallScreen.tsx';
import { recordingEvents } from './support/recording.ts';
const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
function demoView(until: CallEvent['type'] | null): MapView {
  const empty = emptyTree(DEMO_COMPANY_ID);
  if (!empty.ok) throw new Error('emptyTree failed');
  const events = recordingEvents(FIRST_RECORDING, 'joined', 'call-1', T0);
  const seen: CallEvent[] = [];
  for (const event of events) {
    seen.push(event);
    if (event.type === until) break;
  }
  const merged = merge(empty.value, toCallPath(seen)!);
  if (!merged.ok) throw new Error('merge failed');
  const view = buildMapView(merged.value.tree, until === null ? undefined : toCallPath(seen)!);
  if (!view.ok) throw new Error('buildMapView failed');
  return view.value;
}
const namesOf = (view: MapView) => view.nodes.map((node) => nodeNames(view).get(node.id));
// A chain: start, a first menu, then one child reached by `action`.
function chain(
  childText: string | null,
  action: MapViewAction,
  parentText: string,
  outcome: OutcomeKind | null = null,
): MapView {
  const base = { labels: [], active: true, here: false, confidence: null };
  const node = (id: string, parentId: string | null, depth: number, kind: MapViewNode['kind'], text: string | null, o: OutcomeKind | null): MapViewNode => ({
    ...base, id, parentId, depth, kind, text, outcome: o,
  });
  const time = 0 as never;
  const edge = (parentId: string, childId: string, a: MapViewAction) => ({
    parentId, childId, action: a, firstHeard: time, lastConfirmed: time, status: 'current' as const, active: true,
  });
  return {
    companyId: DEMO_COMPANY_ID,
    nodes: [
      node('s', null, 0, 'start', null, null),
      node('m', 's', 1, 'prompt', parentText, null),
      node('c', 'm', 2, outcome === null ? 'prompt' : 'outcome', childText, outcome),
    ],
    edges: [edge('s', 'm', { kind: 'connect' }), edge('m', 'c', action)],
  };
}
describe('Short node names', () => {
  it('names every node of the Cobweb Lane hold state', () => {
    expect(namesOf(demoView('on_hold'))).toEqual(['Call start', 'Main menu', 'Billing and refunds', 'Refund queue']);
  });
  it('names every node of the person state', () => {
    expect(namesOf(demoView('person_detected'))).toEqual(['Call start', 'Main menu', 'Billing and refunds', 'Person']);
  });
  it('names a map with no Active_Path the same way, from the tree alone', () => {
    const view = demoView(null);
    expect(namesOf(view)).toContain('Billing and refunds');
    expect(namesOf(view)).toContain('Main menu');
    expect(namesOf(view)).toContain('Person');
  });
  it('writes the head line as the short names in path order', () => {
    expect(headSegments(demoView('on_hold')).join(' › ')).toBe('Main menu › Billing and refunds › Refund queue');
  });
  it('falls back to "Menu after <key>" when the parent lists no such option', () => {
    expect(namesOf(chain('Welcome to the second menu.', { kind: 'key', keys: '4' }, 'Welcome. Listen carefully.'))[2]).toBe('Menu after 4');
    expect(namesOf(chain('Welcome to the second menu.', { kind: 'key', keys: '9' }, 'For billing, press 2.'))[2]).toBe('Menu after 9');
  });
  it('falls back to the clipped first sentence on a speech or wait edge', () => {
    const text = 'Please tell us in a few words what you are calling about today. Thank you.';
    expect(namesOf(chain(text, { kind: 'speech', phrase: 'billing' }, 'Say your reason.'))[2]).toBe('Please tell us');
    expect(namesOf(chain(text, { kind: 'wait' }, 'For billing, press 2.'))[2]).toBe('Please tell us');
  });
  it('names a queue plainly when its option is an action or long, or the edge is not a key', () => {
    expect(namesOf(chain(null, { kind: 'key', keys: '2' }, 'To pay a bill, press 2.', 'queue'))[2]).toBe('Queue');
    expect(namesOf(chain(null, { kind: 'key', keys: '1' }, 'For a bill for a former resident who haunts us, press 1.', 'queue'))[2]).toBe('Queue');
    expect(namesOf(chain(null, { kind: 'wait' }, 'For billing, press 2.', 'queue'))[2]).toBe('Queue');
    expect(namesOf(chain(null, { kind: 'key', keys: '2' }, 'For billing and refunds, press 2.', 'queue'))[2]).toBe('Billing and refunds queue');
  });
  it('names the other outcomes in words', () => {
    for (const [outcome, name] of [['person', 'Person'], ['message', 'Message'], ['cut_off', 'Cut off'], ['unknown', 'Unknown']] as const) {
      expect(namesOf(chain(null, { kind: 'wait' }, 'Hello.', outcome))[2]).toBe(name);
    }
  });
  it('clips at a clause, never mid-word and never with an ellipsis', () => {
    expect(clip('Report a power cut or flickering lights', 5)).toBe('Report a power cut');
    expect(clip('A bill for a former resident who still haunts the house', 5)).toBe('A bill for a former');
    expect(clip('Billing and refunds. For a refund, press 1.', 5)).toBe('Billing and refunds');
    expect(clip('', 4)).toBe('');
  });
});

describe('Short labels on options not taken', () => {
  it('end on a whole word, never on a dangling one, within 24 characters', () => {
    expect(shortLabel('Report a power cut or flickering lights')).toBe('Report a power cut');
    expect(shortLabel('Your meter is moving on its own')).toBe('Your meter is moving');
    expect(shortLabel('Pay a bill')).toBe('Pay a bill');
    expect(shortLabel('A bill sent to a former resident who still haunts the house')).toBe('A bill sent');
    for (const label of ['Report a power cut or flickering lights', 'A very long and winding option label indeed']) {
      const short = shortLabel(label);
      expect(short.length).toBeLessThanOrEqual(24);
      expect(label.startsWith(short) || label.toLowerCase().startsWith(short.toLowerCase())).toBe(true);
      expect(['a', 'an', 'the', 'of', 'to', 'or', 'and', 'on']).not.toContain(short.split(' ').at(-1)?.toLowerCase());
    }
  });
});
