// The size budget (Req 11.2; design.md, "Limits and the size budget"). One
// DynamoDB item holds at most 400,000 bytes; the server reserves 40,000 for
// the key and other attributes, so the saved JSON text may take 360,000. The
// hand-built upper bound for a tree at every Limit at once is 300,543 bytes.
import { describe, expect, it } from 'vitest';
import {
  emptyTree,
  loadTree,
  MAX_CHILDREN,
  MAX_DEPTH,
  MAX_LABELS,
  MAX_NODES,
  MAX_TEXT_LENGTH,
  merge,
  serializeTree,
  treesEqual,
} from '../src/index.ts';
import type { Action, CallPath, HeardItem, MenuTree, PathStep } from '../src/index.ts';

const UPPER_BOUND = 300_543;
const BUDGET = 360_000;

const MAX_TIME = Number.MAX_SAFE_INTEGER; // 16 bytes in JSON
const LONGEST_CONFIDENCE = 0.0000012345678901234567; // 24 bytes in JSON

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

// Two code points that JSON.stringify writes at the same, largest cost, and
// that no step of the Normal_Form changes or removes. Texts are made of both,
// so every stored text can be 160 code points of the costliest kind and still
// differ from its siblings.
interface CostlyPair {
  readonly name: string;
  readonly a: string;
  readonly b: string;
}
const PAIRS: readonly CostlyPair[] = [
  // `\u0001` and `\u0002`: 6 bytes each.
  { name: 'U+0001 control characters', a: '\u0001', b: '\u0002' },
  // Lone high surrogates, written `\ud800` and `\ud801`: 6 bytes each. Two
  // high surrogates in a row never form a pair.
  { name: 'lone surrogates', a: '\ud800', b: '\ud801' },
  // 4-byte UTF-8 characters with no case, so lower-casing labels keeps them.
  { name: '4-byte characters', a: '\u{1f600}', b: '\u{1f601}' },
];

// Text number n: 160 code points, `b` where bit i of n is set and `a`
// elsewhere, so different n give different texts and Normal_Forms.
function costlyText(pair: CostlyPair, n: number): string {
  return Array.from({ length: MAX_TEXT_LENGTH }, (_, i) => (i < 31 && (n >>> i) & 1 ? pair.b : pair.a)).join('');
}

// One Node of the tree to build: the Action from its parent and what was heard.
interface Plan {
  readonly parent: Plan | null; // null: a child of the Start_Node
  readonly action: Action;
  readonly heard: HeardItem;
}

// The largest tree the Limits allow, built through merge: 50 Nodes; a chain
// from the Start_Node down to depth 12; a Node with 16 children (and another
// with 16, and one with 8); every text, phrase and label 160 code points of
// the pair's costliest characters; 4 labels on every Node; every time at
// 2^53 − 1 and every Confidence at the longest a double in [0, 1] prints; a
// 160-character Company_Id. Leaves are `message` outcomes, the largest Node
// shape; inner Nodes are prompts, since an outcome can't have children; every
// Edge below the first is a speech Action, the largest Action.
function largestTree(pair: CostlyPair): MenuTree {
  const companyId = 'a'.repeat(MAX_TEXT_LENGTH);
  let n = 0;
  const labels = [0, 1, 2, 3].map((i) => costlyText(pair, i));
  const heard = (kind: 'prompt' | 'message'): HeardItem => {
    const base = { text: costlyText(pair, (n += 1)), heardAt: MAX_TIME, confidence: LONGEST_CONFIDENCE, goalLabels: labels };
    return kind === 'prompt' ? { ...base, kind: 'prompt' } : { ...base, kind: 'outcome', outcome: 'message' };
  };
  const speech = (): Action => ({ kind: 'speech', phrase: costlyText(pair, (n += 1)) });
  const child = (parent: Plan | null, kind: 'prompt' | 'message'): Plan => ({
    parent,
    action: parent === null ? { kind: 'connect' } : speech(),
    heard: heard(kind),
  });

  const leaves: Plan[] = [];
  const root = child(null, 'prompt'); // depth 1
  const chain: Plan[] = [root];
  for (let depth = 2; depth <= MAX_DEPTH; depth += 1) {
    chain.push(child(chain.at(-1) ?? null, depth === MAX_DEPTH ? 'message' : 'prompt'));
  }
  leaves.push(chain.at(-1) ?? root);
  // The chain gives each Node on it one child. Fill the root and the Node at
  // depth 3 to 16 children, and the Node at depth 4 with what is left.
  const fill = (parent: Plan, count: number): void => {
    for (let j = 0; j < count; j += 1) leaves.push(child(parent, 'message'));
  };
  fill(root, MAX_CHILDREN - 1);
  fill(chain[2] ?? root, MAX_CHILDREN - 1);
  fill(chain[3] ?? root, MAX_NODES - 1 - MAX_DEPTH - 2 * (MAX_CHILDREN - 1));

  const pathTo = (leaf: Plan): CallPath => {
    const plans: Plan[] = [];
    for (let at: Plan | null = leaf; at !== null; at = at.parent) plans.unshift(at);
    const steps = plans.map((plan): PathStep => ({ action: plan.action, at: MAX_TIME, heard: plan.heard }));
    return { companyId, steps };
  };

  const start = emptyTree(companyId);
  if (!start.ok) throw new Error(`emptyTree failed: ${start.error.rule}`);
  let tree = start.value;
  for (const leaf of leaves) {
    const result = merge(tree, pathTo(leaf));
    if (!result.ok) throw new Error(`merge failed: ${result.error.code} at step ${String(result.error.stepIndex)}`);
    // The tree reaches the Limits without breaking one.
    expect(result.value.limitReports).toEqual([]);
    expect(result.value.collision).toBeNull();
    tree = result.value.tree;
  }
  return tree;
}

function depthsAndChildren(tree: MenuTree): { readonly depth: number; readonly children: number } {
  const parentOf = new Map(tree.edges.map((edge) => [edge.child, edge.parent]));
  let depth = 0;
  for (const node of tree.nodes) {
    let d = 0;
    for (let at = parentOf.get(node.id); at !== undefined; at = parentOf.get(at)) d += 1;
    depth = Math.max(depth, d);
  }
  const counts = new Map<string, number>();
  for (const edge of tree.edges) counts.set(edge.parent, (counts.get(edge.parent) ?? 0) + 1);
  return { depth, children: Math.max(...counts.values()) };
}

describe('the size budget', () => {
  for (const pair of PAIRS) {
    it(`serialized tree at every Limit fits the item budget (${pair.name})`, () => {
      const tree = largestTree(pair);
      expect(tree.nodes).toHaveLength(MAX_NODES);
      expect(depthsAndChildren(tree)).toEqual({ depth: MAX_DEPTH, children: MAX_CHILDREN });
      for (const node of tree.nodes) if (node.kind !== 'start') expect(node.labels).toHaveLength(MAX_LABELS);

      const text = serializeTree(tree);
      const bytes = utf8Bytes(text);
      expect(bytes).toBeLessThanOrEqual(UPPER_BOUND);
      expect(bytes).toBeLessThanOrEqual(BUDGET);

      const loaded = loadTree(text);
      if (!loaded.ok) throw new Error(`load failed: ${JSON.stringify(loaded.error)}`);
      expect(treesEqual(loaded.value, tree)).toBe(true);
    });
  }

  it('the hand-built upper-bound document measures exactly 300,543 bytes', () => {
    // design.md's costing: 50 Nodes, a 160-character Company_Id, every
    // non-start Node costed as a `message` outcome with a 160-code-point text
    // and 4 labels of 160 code points, every Edge with a 160-code-point
    // phrase, each code point written as a 6-byte escape.
    const id = '0123456789abcdef'.repeat(2);
    const text = JSON.stringify('\u0001'.repeat(MAX_TEXT_LENGTH));
    const time = JSON.stringify(MAX_TIME);
    const confidence = JSON.stringify(LONGEST_CONFIDENCE);
    expect([text.length, time.length, confidence.length]).toEqual([962, 16, 24]);
    const labels = Array.from({ length: MAX_LABELS }, () => text).join(',');
    const node =
      `{"id":"${id}","kind":"outcome","outcome":"message","text":${text},` +
      `"confidence":${confidence},"heardAt":${time},"labels":[${labels}]}`;
    const edge =
      `{"parent":"${id}","child":"${id}","action":{"kind":"speech","phrase":${text}},` +
      `"firstHeard":${time},"lastConfirmed":${time}}`;
    const nodes = [`{"id":"${id}","kind":"start"}`, ...Array.from({ length: MAX_NODES - 1 }, () => node)];
    const edges = Array.from({ length: MAX_NODES - 1 }, () => edge);
    const document =
      `{"schemaVersion":1,"companyId":"${'a'.repeat(MAX_TEXT_LENGTH)}",` +
      `"nodes":[${nodes.join(',')}],"edges":[${edges.join(',')}]}`;
    expect(() => {
      JSON.parse(document);
    }).not.toThrow();
    expect(utf8Bytes(document)).toBe(UPPER_BOUND);
  });
});
