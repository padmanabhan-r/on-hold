import { describe, expect, it } from 'vitest';
import { emptyTree, merge, treesEqual } from '../src/index.ts';
import type { Action, CallPath, LimitReport, MenuNode, MenuTree, PathStep } from '../src/index.ts';
import { mergeWith, type ChildIdFunction } from '../src/merge.ts';
import { childNodeId } from '../src/node-id.ts';

const COMPANY = 'demo-haunted-helpline';

function startTree(companyId: string = COMPANY): MenuTree {
  const result = emptyTree(companyId);
  if (!result.ok) throw new Error(`emptyTree failed: ${result.error.rule}`);
  return result.value;
}

function mergeOk(tree: MenuTree, path: CallPath): { tree: MenuTree; limitReports: readonly LimitReport[] } {
  const result = merge(tree, path);
  if (!result.ok) throw new Error(`merge failed: ${result.error.code} at ${String(result.error.stepIndex)}`);
  expect(result.value.collision).toBeNull();
  return result.value;
}

// design.md, "Tie rules", worked example.
describe('the worked example', () => {
  const callA: CallPath = {
    companyId: COMPANY,
    steps: [
      {
        action: { kind: 'connect' },
        at: 1000,
        heard: { kind: 'prompt', text: 'Press one for refunds.', heardAt: 1000, confidence: 0.9, goalLabels: [] },
      },
      {
        action: { kind: 'key', keys: '1' },
        at: 1005,
        heard: { kind: 'outcome', outcome: 'queue', heardAt: 1010, confidence: 0.8, goalLabels: ['Refunds '] },
      },
    ],
  };
  const callB: CallPath = {
    companyId: COMPANY,
    steps: [
      {
        action: { kind: 'connect' },
        at: 1000,
        heard: {
          kind: 'prompt',
          text: 'press 1 for refunds',
          heardAt: 1000,
          confidence: 0.95,
          goalLabels: ['refunds', 'billing', 'sales'],
        },
      },
      {
        action: { kind: 'key', keys: '1' },
        at: 1005,
        heard: { kind: 'outcome', outcome: 'person', heardAt: 1010, confidence: 0.7, goalLabels: ['refunds'] },
      },
    ],
  };
  const callC: CallPath = {
    companyId: COMPANY,
    steps: [
      {
        action: { kind: 'connect' },
        at: 900,
        heard: {
          kind: 'prompt',
          text: 'PRESS 1 FOR REFUNDS',
          heardAt: 900,
          confidence: 0.99,
          goalLabels: ['Payments', 'accounts', 'zebra'],
        },
      },
    ],
  };

  const START = 'b595f28c8fe477452d658670096c622b';
  const PROMPT = 'bfc7dc9f55cae58e997de3796699b047';
  const QUEUE = '0adf7ee0b096e35a5ab62c07f6c9ce3a';
  const PERSON = 'caacae6ec6d21170cfb28f249bff353e';
  // Rule 5: the prompt's labels and which merge reports max_labels depend on
  // whether B or C comes first (Req 11.5 keeps labels already carried; Req 4.10
  // excludes merges with a Limit_Report from order independence).
  const outcomes = {
    bBeforeC: { labels: ['accounts', 'billing', 'refunds', 'sales'], reportedBy: 'C' },
    cBeforeB: { labels: ['accounts', 'billing', 'payments', 'zebra'], reportedBy: 'B' },
  } as const;

  const expectedTree = (promptLabels: readonly string[]): MenuTree => ({
    companyId: COMPANY,
    nodes: [
      { id: START, kind: 'start' },
      {
        id: PROMPT,
        kind: 'prompt',
        text: 'press 1 for refunds',
        confidence: 0.95,
        heardAt: 1000,
        labels: promptLabels,
      },
      { id: QUEUE, kind: 'outcome', outcome: 'queue', confidence: 0.8, heardAt: 1010, labels: ['refunds'] },
      { id: PERSON, kind: 'outcome', outcome: 'person', confidence: 0.7, heardAt: 1010, labels: ['refunds'] },
    ],
    edges: [
      { parent: START, child: PROMPT, action: { kind: 'connect' }, firstHeard: 900, lastConfirmed: 1000 },
      { parent: PROMPT, child: QUEUE, action: { kind: 'key', keys: '1' }, firstHeard: 1005, lastConfirmed: 1005 },
      { parent: PROMPT, child: PERSON, action: { kind: 'key', keys: '1' }, firstHeard: 1005, lastConfirmed: 1005 },
    ],
  });

  const calls = { A: callA, B: callB, C: callC } as const;
  const orders = ['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA'] as const;

  for (const order of orders) {
    const outcome = order.indexOf('B') < order.indexOf('C') ? outcomes.bBeforeC : outcomes.cBeforeB;
    it(`gives the stated tree and reports when merged in the order ${order}`, () => {
      let tree = startTree();
      const reports: Record<string, readonly LimitReport[]> = {};
      for (const name of order) {
        const result = mergeOk(tree, calls[name as keyof typeof calls]);
        tree = result.tree;
        reports[name] = result.limitReports;
      }
      const expected = expectedTree(outcome.labels);
      expect(tree).toEqual(expected);
      expect(treesEqual(tree, expected)).toBe(true);
      expect(Object.isFrozen(tree) && Object.isFrozen(tree.nodes) && Object.isFrozen(tree.edges)).toBe(true);
      // The second of B and C reports max_labels at step 0; the others report nothing.
      expect(reports).toEqual({ A: [], B: [], C: [], [outcome.reportedBy]: [{ limit: 'max_labels', value: 4, stepIndex: 0 }] });
    });
  }
});

// Step i is taken at 2i and heard at 2i + 1, so every path keeps Req 2.12.
function promptStep(i: number, action: Action, text = 'menu', goalLabels: readonly string[] = []): PathStep {
  return { action, at: 2 * i, heard: { kind: 'prompt', text, heardAt: 2 * i + 1, confidence: 0.9, goalLabels } };
}

function pathOf(steps: readonly PathStep[]): CallPath {
  return { companyId: COMPANY, steps };
}

// Connect, then one key step per entry of `keys`, each heard as a prompt.
function keyPath(keys: readonly string[]): CallPath {
  return pathOf([
    promptStep(0, { kind: 'connect' }, 'main menu'),
    ...keys.map((key, i) => promptStep(i + 1, { kind: 'key', keys: key })),
  ]);
}

function prefix(path: CallPath, length: number): CallPath {
  return pathOf(path.steps.slice(0, length));
}

// Merges each path and checks that none of them breaks a Limit.
function grow(tree: MenuTree, paths: readonly CallPath[]): MenuTree {
  return paths.reduce((grown, path) => {
    const result = mergeOk(grown, path);
    expect(result.limitReports).toEqual([]);
    return result.tree;
  }, tree);
}

const numbers = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

function nodeById(tree: MenuTree, id: string): MenuNode {
  const node = tree.nodes.find((candidate) => candidate.id === id);
  if (node === undefined) throw new Error(`no node ${id}`);
  return node;
}

function labelsOf(node: MenuNode): readonly string[] {
  return node.kind === 'start' ? [] : node.labels;
}

function textOf(node: MenuNode): string | null {
  return node.kind === 'prompt' || (node.kind === 'outcome' && node.outcome === 'message') ? node.text : null;
}

const report = (limit: LimitReport['limit'], value: number, stepIndex: number): LimitReport => ({
  limit,
  value,
  stepIndex,
});

// Req 11.3: a new Node past Max_Depth, Max_Children or Max_Nodes stops the Merge.
describe('the structural limits', () => {
  // Start_Node, the main menu and its 16 children: 18 Nodes.
  const fullParent = grow(startTree(), numbers(1, 16).map((key) => keyPath([key])));
  // Then 16 children under child 1 and 16 under child 2: exactly 50 Nodes.
  const fullTree = grow(fullParent, [
    ...numbers(1, 16).map((key) => keyPath(['1', key])),
    ...numbers(1, 16).map((key) => keyPath(['2', key])),
  ]);

  it('builds the trees the tests start from', () => {
    expect(fullParent.nodes).toHaveLength(18);
    expect(fullTree.nodes).toHaveLength(50);
  });

  it('stops at a Node more than Max_Depth Edges from the Start_Node', () => {
    // Step 0 is at depth 1, so step 12 would be at depth 13. Step 13 is never reached.
    const path = keyPath(numbers(1, 13));
    const result = mergeOk(startTree(), path);
    expect(result.limitReports).toEqual([report('max_depth', 12, 12)]);
    expect(treesEqual(result.tree, mergeOk(startTree(), prefix(path, 12)).tree)).toBe(true);
    expect(result.tree.nodes).toHaveLength(13);
  });

  it('stops at a 17th child Node, counting every Branch', () => {
    const path = pathOf([...keyPath(['17']).steps, promptStep(2, { kind: 'key', keys: '1' })]);
    const result = mergeOk(fullParent, path);
    expect(result.limitReports).toEqual([report('max_children', 16, 1)]);
    expect(treesEqual(result.tree, fullParent)).toBe(true);
  });

  it('stops at a 51st Node', () => {
    const result = mergeOk(fullTree, keyPath(['3', '1']));
    expect(result.limitReports).toEqual([report('max_nodes', 50, 2)]);
    expect(treesEqual(result.tree, fullTree)).toBe(true);
  });

  it('reports max_children and max_nodes together, in LIMIT_REPORT_ORDER', () => {
    const result = mergeOk(fullTree, keyPath(['17']));
    expect(result.limitReports).toEqual([report('max_children', 16, 1), report('max_nodes', 50, 1)]);
    expect(treesEqual(result.tree, fullTree)).toBe(true);
  });

  it('reports max_depth and max_nodes together, in LIMIT_REPORT_ORDER', () => {
    // A chain of depth 12 (13 Nodes), then fillers up to exactly 50 Nodes.
    const chain = Array.from({ length: 11 }, () => '1');
    const tree = grow(startTree(), [
      keyPath(chain),
      ...numbers(2, 16).map((key) => keyPath([key])),
      ...numbers(1, 16).map((key) => keyPath(['2', key])),
      ...numbers(1, 6).map((key) => keyPath(['3', key])),
    ]);
    expect(tree.nodes).toHaveLength(50);
    const result = mergeOk(tree, keyPath([...chain, '1']));
    expect(result.limitReports).toEqual([report('max_depth', 12, 12), report('max_nodes', 50, 12)]);
    expect(treesEqual(result.tree, tree)).toBe(true);
  });
});

// Req 11.4: long texts are trimmed, cut to 160 code points, and reported once per step.
describe('long texts', () => {
  const longPhrase = 'say ' + 'a'.repeat(200);
  const longPrompt = '\u{1D49C}'.repeat(200); // 200 code points, 400 code units
  const path = pathOf([
    promptStep(0, { kind: 'connect' }, 'main menu'),
    promptStep(1, { kind: 'speech', phrase: `  ${longPhrase} ` }, `  ${longPrompt}\n`, [` ${'L'.repeat(170)} `, 'ok']),
    promptStep(2, { kind: 'key', keys: '1' }, 'next menu'),
  ]);

  it('stores the cut text, phrase and label, reports max_text_length once and merges the later steps', () => {
    const result = mergeOk(startTree(), path);
    expect(result.limitReports).toEqual([report('max_text_length', 160, 1)]);
    expect(result.tree.nodes).toHaveLength(4);

    const speechEdge = result.tree.edges.find((edge) => edge.action.kind === 'speech');
    expect(speechEdge?.action).toEqual({ kind: 'speech', phrase: longPhrase.slice(0, 160) });
    const node = nodeById(result.tree, speechEdge?.child ?? '');
    expect(textOf(node)).toBe('\u{1D49C}'.repeat(160));
    expect(labelsOf(node)).toEqual(['l'.repeat(160), 'ok']);
    expect(result.tree.edges.some((edge) => edge.action.kind === 'key' && edge.parent === node.id)).toBe(true);
  });
});

// Req 11.5: labels past Max_Labels are left out in code-unit order and reported.
describe('too many labels', () => {
  it('keeps the first four in code-unit order, reports max_labels and merges the later steps', () => {
    const path = pathOf([
      promptStep(0, { kind: 'connect' }, 'main menu', ['F', 'e', 'd', 'c', 'b', 'a']),
      promptStep(1, { kind: 'key', keys: '1' }),
    ]);
    const result = mergeOk(startTree(), path);
    expect(result.limitReports).toEqual([report('max_labels', 4, 0)]);
    const prompt = result.tree.edges.find((edge) => edge.action.kind === 'connect');
    expect(labelsOf(nodeById(result.tree, prompt?.child ?? ''))).toEqual(['a', 'b', 'c', 'd']);
    expect(result.tree.nodes).toHaveLength(3);
  });

  it('lists max_text_length before max_labels for the same step', () => {
    const path = pathOf([promptStep(0, { kind: 'connect' }, 'main menu', ['x'.repeat(161), 'a', 'b', 'c', 'd'])]);
    const result = mergeOk(startTree(), path);
    expect(result.limitReports).toEqual([report('max_text_length', 160, 0), report('max_labels', 4, 0)]);
    const prompt = result.tree.edges.find((edge) => edge.action.kind === 'connect');
    expect(labelsOf(nodeById(result.tree, prompt?.child ?? ''))).toEqual(['a', 'b', 'c', 'd']);
  });
});

// Req 11.8: more than 160 keys stops the Merge at that step with one report.
describe('a key string longer than Max_Text_Length', () => {
  const withKeys = (keys: string, text = 'menu'): CallPath =>
    pathOf([
      promptStep(0, { kind: 'connect' }, 'main menu'),
      promptStep(1, { kind: 'key', keys }, text),
      promptStep(2, { kind: 'key', keys: '2' }),
    ]);

  it('merges 160 keys with no report', () => {
    const result = mergeOk(startTree(), withKeys('1'.repeat(160)));
    expect(result.limitReports).toEqual([]);
    expect(result.tree.nodes).toHaveLength(4);
  });

  it('keeps the earlier steps, merges nothing of that step or later, and reports once', () => {
    const path = withKeys('1'.repeat(161));
    const result = mergeOk(startTree(), path);
    expect(result.limitReports).toEqual([report('max_text_length', 160, 1)]);
    expect(treesEqual(result.tree, mergeOk(startTree(), prefix(path, 1)).tree)).toBe(true);
  });

  it('still reports once when the same step also has a 200-code-point prompt', () => {
    const path = withKeys('1'.repeat(161), '\u{1D49C}'.repeat(200));
    const result = mergeOk(startTree(), path);
    expect(result.limitReports).toEqual([report('max_text_length', 160, 1)]);
    expect(treesEqual(result.tree, mergeOk(startTree(), prefix(path, 1)).tree)).toBe(true);
  });
});

// Req 4.6, 11.9: a Node_Id collision, forced through the core's id function.
describe('a Node_Id collision', () => {
  const FORCED = 'f'.repeat(32);
  // Every key step gets the same id, so two different Nodes share one.
  const collide: ChildIdFunction = (parent, action, heard) =>
    action.kind === 'key' ? FORCED : childNodeId(parent, action, heard);

  const path = pathOf([
    promptStep(0, { kind: 'connect' }, 'main menu'),
    promptStep(1, { kind: 'key', keys: '1' }, 'first menu', ['f', 'e', 'd', 'c', 'b']),
    promptStep(2, { kind: 'key', keys: '2' }, 'x'.repeat(200)),
    promptStep(3, { kind: 'key', keys: '3' }),
  ]);

  function mergeWithOk(tree: MenuTree, callPath: CallPath) {
    const result = mergeWith(collide, tree, callPath);
    if (!result.ok) throw new Error(`merge failed: ${result.error.code}`);
    return result.value;
  }

  it('keeps the earlier steps, fills collision and lists no Limit_Report for that step', () => {
    const result = mergeWithOk(startTree(), path);
    expect(result.collision).toEqual({ nodeId: FORCED, stepIndex: 2 });
    // Step 1's max_labels stays; step 2's long prompt would give max_text_length but isn't listed.
    expect(result.limitReports).toEqual([report('max_labels', 4, 1)]);
    const before = mergeWithOk(startTree(), prefix(path, 2));
    expect(before.collision).toBeNull();
    expect(treesEqual(result.tree, before.tree)).toBe(true);
    expect(result.tree.nodes).toHaveLength(3);
  });
});
