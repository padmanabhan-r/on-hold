// Regression, from the owner's Apple Support call (1 Dec 2026, eee1b729):
// "Why is the new Apple call still showing the previous map?" Apple's saved
// tree still held the menus heard on earlier test calls, before the line was
// known to be a voice assistant. On the live screen, superseded branches the
// call isn't on are left out, and what is kept from earlier calls is marked so
// the screen can draw it behind this call's path.
import { buildMapView, emptyTree, merge, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { VOICE_ASSISTANT_PROMPT } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { focusOnCall, hasEarlierBranches } from '../../src/map/focus.ts';

const COMPANY = 'apple-support';

function path(steps: CallPath['steps']): CallPath {
  return { companyId: COMPANY, steps };
}

const prompt = (text: string, at: number) => ({ kind: 'prompt' as const, text, heardAt: at, confidence: 0.9, goalLabels: [] });

// Two earlier calls heard the bot's words as menus; a later one as one voice-assistant step.
const OLD_A = path([
  { action: { kind: 'connect' }, at: 1_000, heard: prompt('Welcome to Apple Support. What Apple product can I help you with today?', 1_000) },
]);
const OLD_B = path([
  { action: { kind: 'connect' }, at: 2_000, heard: prompt('Hi there. What can I help you with today?', 2_000) },
]);
const VOICE = path([
  { action: { kind: 'connect' }, at: 3_000, heard: prompt(VOICE_ASSISTANT_PROMPT, 3_000) },
  { action: { kind: 'wait' }, at: 9_000, heard: { kind: 'outcome', outcome: 'queue', heardAt: 9_000, confidence: 1, goalLabels: ['applecare'] } },
]);

function treeOf(...paths: CallPath[]): MenuTree {
  const empty = emptyTree(COMPANY);
  if (!empty.ok) throw new Error('tree');
  let tree = empty.value;
  for (const p of paths) {
    const merged = merge(tree, p);
    if (!merged.ok) throw new Error(merged.error.code);
    tree = merged.value.tree;
  }
  return tree;
}

describe("the live map shows this call's path first (Apple call eee1b729)", () => {
  it('leaves out the superseded menus of earlier calls at the start of a new call', () => {
    const view = buildMapView(treeOf(OLD_A, OLD_B, VOICE));
    if (!view.ok) throw new Error('view');
    const shown = focusOnCall(view.value);
    const prompts = shown.nodes.filter((n) => n.kind === 'prompt').map((n) => n.text);
    expect(prompts).toEqual([VOICE_ASSISTANT_PROMPT]);
    expect(shown.edges.every((e) => shown.nodes.some((n) => n.id === e.childId))).toBe(true);
    // The voice assistant and its queue are from an earlier call: drawn, but behind.
    expect(hasEarlierBranches(shown)).toBe(true);
  });

  it("keeps a branch this call is on, even a superseded one, and marks nothing as earlier once it's the call's own path", () => {
    const tree = treeOf(OLD_A, OLD_B, VOICE);
    const now = buildMapView(tree, VOICE);
    if (!now.ok) throw new Error('view');
    const shown = focusOnCall(now.value);
    expect(shown.nodes.filter((n) => n.kind !== 'start').every((n) => n.active)).toBe(true);
    expect(hasEarlierBranches(shown)).toBe(false);
    // A call that goes down an old branch keeps it on the map.
    const old = buildMapView(tree, OLD_A);
    if (!old.ok) throw new Error('view');
    expect(focusOnCall(old.value).nodes.some((n) => n.active && n.kind === 'prompt')).toBe(true);
  });

  it('leaves a tree with nothing superseded as it was', () => {
    const view = buildMapView(treeOf(VOICE));
    if (!view.ok) throw new Error('view');
    expect(focusOnCall(view.value)).toBe(view.value);
  });
});
