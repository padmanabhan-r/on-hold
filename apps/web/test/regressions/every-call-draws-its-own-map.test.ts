// Regression, from the owner's Apple Support calls (1 Dec 2026, eee1b729):
// "Why is the new Apple call still showing the previous map?", then the owner's
// decision: "Do not show the old map on a new call. Every call must have a new
// map." The live screen draws only this call's path; the saved tree, with
// every earlier call's menus, stays for the Saved menus screen.
import { buildMapView, emptyTree, merge, type CallPath, type MenuTree } from '@on-hold/menu-map';
import { VOICE_ASSISTANT_PROMPT } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { thisCallOnly } from '../../src/map/focus.ts';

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

describe('every call draws its own map (Apple call eee1b729)', () => {
  it('draws only the start before this call has taken a step, whatever earlier calls saved', () => {
    const view = buildMapView(treeOf(OLD_A, OLD_B, VOICE));
    if (!view.ok) throw new Error('view');
    const shown = thisCallOnly(view.value);
    expect(shown.nodes.map((n) => n.kind)).toEqual(['start']);
    expect(shown.edges).toEqual([]);
  });

  it("draws a second Apple-like call's own steps and nothing else", () => {
    const tree = treeOf(OLD_A, OLD_B, VOICE);
    const now = buildMapView(tree, VOICE);
    if (!now.ok) throw new Error('view');
    const shown = thisCallOnly(now.value);
    expect(shown.nodes.filter((n) => n.kind === 'prompt').map((n) => n.text)).toEqual([VOICE_ASSISTANT_PROMPT]);
    expect(shown.nodes.every((n) => n.kind === 'start' || n.active)).toBe(true);
    expect(shown.edges.every((e) => e.active)).toBe(true);
    // The saved tree still holds the earlier calls' menus, for the Saved menus screen.
    expect(now.value.nodes.filter((n) => n.kind === 'prompt').length).toBeGreaterThan(1);
  });

  it("draws an old branch when this call is on it, and only that branch", () => {
    const old = buildMapView(treeOf(OLD_A, OLD_B, VOICE), OLD_A);
    if (!old.ok) throw new Error('view');
    const shown = thisCallOnly(old.value);
    expect(shown.nodes.filter((n) => n.kind === 'prompt').map((n) => n.text)).toEqual([
      'Welcome to Apple Support. What Apple product can I help you with today?',
    ]);
  });
});
