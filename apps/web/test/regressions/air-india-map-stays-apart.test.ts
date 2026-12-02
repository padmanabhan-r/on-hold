// Regression, from the owner's Air India call (2 Dec 2026): "Look at the map -
// it is all over the place - drawing over itself." The main menu kept in the
// map's tree was cut at 160 characters, so only options 1 and 2 were read, and the 4 pressed from
// it landed on both stubs; the second menu, which offers 1 and 2, had a 4
// pressed too. Every key now has its own slot, the call's full words give
// every option, and the stubs say the option's own words.
import { buildMapView, emptyTree, merge, type MapView } from '@on-hold/menu-map';
import { parseMenuOptions, toCallPath, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { withFullWords } from '../../src/map/focus.ts';
import { nodePosition, nodeSize, placeNew } from '../../src/map/grid-layout.ts';
import { optionWords, shortLabel } from '../../src/map/node-names.ts';
import { menuSlots } from '../../src/map/slots.ts';
import { STUB_SIZE, stubsFor } from '../../src/map/stubs.ts';

const MAIN =
  'If you are a first class and business class passenger, please press one. If you are a silver, gold, and platinum passenger, please press two. For domestic travel inquiries or assistance, please press three. For international travel inquiries or assistance, please press four';
const TRAVEL = 'For travel-related inquiries and assistance, please press one. For inquiries related to our Maharaja Club program, please press two. Sorry, we did not receive any response.';
const AGAIN = 'Please try again. For travel-related inquiries and... Sorry, that was an invalid entry. Please try again. For travel-related inquiries and assistance, please press one.';

function viewOf(bodies: readonly CallEventBody[]): MapView {
  const events = [{ type: 'call_started', companyId: 'air-india', goalLabel: 'baggage' } as CallEventBody, { type: 'call_answered' } as CallEventBody, ...bodies].map(
    (body, seq) => ({ ...body, callId: 'c', at: 1_000 + seq * 1_000, seq }) as CallEvent,
  );
  const path = toCallPath(events);
  if (path === null) throw new Error('no path');
  const empty = emptyTree('air-india');
  if (!empty.ok) throw new Error('no tree');
  const merged = merge(empty.value, path);
  if (!merged.ok) throw new Error('merge failed');
  const view = buildMapView(merged.value.tree, path);
  if (!view.ok) throw new Error('no view');
  return withFullWords(view.value, [MAIN, TRAVEL, AGAIN]);
}

const CALL: CallEventBody[] = [
  { type: 'menu_heard', text: MAIN, confidence: 0.6 },
  { type: 'key_pressed', keys: '4', reason: 'International.' },
  { type: 'menu_heard', text: TRAVEL, confidence: 0.6 },
  { type: 'key_pressed', keys: '4', reason: 'r' },
  { type: 'menu_heard', text: AGAIN, confidence: 0.6 },
  { type: 'key_pressed', keys: '1', reason: 'r' },
  { type: 'menu_heard', text: 'Please press two.', confidence: 0.6 },
];

describe('the Air India map (2 Dec 2026)', () => {
  it('names the baggage menu\'s options by their subject, never a cut "Inquire about" (second Air India call)', () => {
    const menu =
      'To inquire about booking, please press one. For baggage-related information, press two. For refunds, press three. For check-in assistance, press four.';
    expect(parseMenuOptions(menu).map((o) => shortLabel(optionWords(o.label)))).toEqual(['Booking', 'Baggage', 'Refunds', 'Check-in']);
  });

  it('draws no box on top of another, stubs included', () => {
    const view = viewOf(CALL);
    const layout = placeNew(new Map(), view);
    const stubs = stubsFor(view, layout);
    // Every box as drawn: menus at their grid cells, stubs where stubsFor puts them.
    const kindOf = new Map(view.nodes.map((node) => [node.id, node.kind]));
    const boxes = [
      ...[...layout].map(([id, cell]) => {
        const kind = kindOf.get(id) ?? 'prompt';
        return { ...nodePosition(cell, kind), ...nodeSize(kind) };
      }),
      ...stubs.nodes.map((stub) => ({ ...stub.position, width: STUB_SIZE.width, height: STUB_SIZE.height })),
    ];
    const overlap = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(overlap(a, b)).toBe(false);
  });

  it('reads every option of the main menu from the call, though the tree keeps only 160 characters of it', () => {
    const view = viewOf(CALL);
    const main = view.nodes.find((node) => node.kind === 'prompt' && node.text?.startsWith('If you are a first') === true);
    expect(parseMenuOptions(main?.text ?? '').map((o) => o.key)).toEqual(['1', '2', '3', '4']);
  });

  it('gives a key the words do not name its own slot after the options', () => {
    expect(menuSlots(TRAVEL, ['4']).map((o) => o.key)).toEqual(['1', '2', '4']);
    expect(menuSlots(TRAVEL, ['1']).map((o) => o.key)).toEqual(['1', '2']);
  });

  it("names the stubs by the option's own words", () => {
    const names = parseMenuOptions(MAIN)
      .concat(parseMenuOptions(TRAVEL))
      .map((o) => shortLabel(optionWords(o.label)));
    // Each fits one line of a stub, whole words only.
    expect(names).toEqual(['First class', 'Silver gold', 'Domestic travel', 'International travel', 'Travel-related', 'Maharaja Club']);
  });
});
