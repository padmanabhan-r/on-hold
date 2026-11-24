// Trees built to a shape (design.md, "Generators"). Every tree here is built
// with emptyTree and merge, so it is a tree "produced by the Menu_Map".
//
// Shrinking: each builder draws plain values (texts, numbers, plans) and turns
// them into paths and trees in `map`, with no `chain`. fast-check then shrinks
// the plain values, and a smaller plan always gives a smaller tree.
import fc from 'fast-check';
import { emptyTree, findRoute, MAX_TEXT_LENGTH, merge, normalForm } from '../../src/index.ts';
import type { Action, CallPath, HeardItem, MenuEdge, MenuNode, MenuTree, OutcomeKind } from '../../src/index.ts';
import {
  actionArb,
  applyVariant,
  brokenPathArb,
  buildPath,
  companyIdArb,
  confidenceArb,
  CONNECT,
  goalLabelArb,
  heardPlanArb,
  keyActionArb,
  labelCaseArb,
  labelPadArb,
  labelWordArb,
  longTextArb,
  MAX_TIME,
  maxCompanyIdArb,
  maxTextArb,
  menuTextArb,
  nonBlank,
  onCompany,
  OUTCOME_KINDS,
  outcomeContent,
  pickOf,
  promptContent,
  promptPlanArb,
  styledLabel,
  textArb,
  timeArb,
  timeGapsArb,
  validPathArb,
  variantPlanArb,
  type HeardContent,
  type HeardPlan,
  type StepSpec,
  type TimeGaps,
  type VariantPlan,
} from './arbitraries.ts';
import { sameAction } from './predicates.ts';

// ---------------------------------------------------------------------------
// Helpers

export function startTree(companyId: string): MenuTree {
  const result = emptyTree(companyId);
  if (!result.ok) throw new Error(`builder made an invalid Company_Id (rule ${result.error.rule})`);
  return result.value;
}

// Merges the paths in order. Every builder path is a Valid_Call_Path, so a
// Path_Error here is a bug in the builder, not in the Merge.
export function mergeAll(tree: MenuTree, paths: readonly CallPath[]): MenuTree {
  let current = tree;
  for (const path of paths) {
    const result = merge(current, path);
    if (!result.ok) {
      throw new Error(`builder made an invalid path: ${result.error.code} at step ${String(result.error.stepIndex)}`);
    }
    current = result.value.tree;
  }
  return current;
}

function cycled<T>(items: readonly T[], i: number, fallback: T): T {
  return items.length === 0 ? fallback : (items[i % items.length] ?? fallback);
}

function codePointCount(text: string): number {
  return Array.from(text).length;
}

// A variant of `text`, or `text` itself when the variant would be cut to
// Max_Text_Length (a cut variant could stop matching).
function wordingOf(text: string, plan: VariantPlan): string {
  const variant = applyVariant(text, plan);
  return codePointCount(variant.trim()) <= MAX_TEXT_LENGTH ? variant : text;
}

function plan(content: HeardContent, confidence: number, labels: readonly string[] = []): HeardPlan {
  return { content, confidence, labels };
}

const smallTimeArb = fc.integer({ min: 0, max: 2_000_000 });
const gapsArb = fc.array(timeGapsArb, { minLength: 1, maxLength: 4 });

// Actions that give 16 different children under one parent, all within 1 to
// 6 keys (Max_Children).
export const SIXTEEN_KEYS: readonly string[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '#', '11', '12', '13', '14'];
const sixteenActions: readonly Action[] = SIXTEEN_KEYS.map((keys): Action => ({ kind: 'key', keys }));

// ---------------------------------------------------------------------------
// menuModelArb: a small fictional menu

export interface MenuOutcomeModel {
  readonly kind: 'outcome';
  readonly outcome: OutcomeKind;
  readonly wordings: readonly string[]; // `message` only
  readonly labels: readonly string[];
}

export interface MenuPromptModel {
  readonly kind: 'prompt';
  readonly wordings: readonly string[];
  readonly labels: readonly string[];
  readonly options: readonly MenuOption[];
}

export interface MenuOption {
  readonly keys: string;
  readonly then: MenuPromptModel | MenuOutcomeModel;
}

export interface MenuModel {
  readonly companyId: string;
  readonly root: MenuPromptModel;
}

const MENU_MAX_DEPTH = 5;

interface OptionPlan {
  readonly keys: string;
  readonly next: 'prompt' | OutcomeKind;
  readonly message: string;
  readonly variants: readonly VariantPlan[];
  readonly labels: readonly string[];
}

interface SlotPlan {
  readonly base: string;
  readonly variants: readonly VariantPlan[];
  readonly labels: readonly string[];
  readonly options: readonly OptionPlan[];
}

const optionPlanArb: fc.Arbitrary<OptionPlan> = fc.record({
  keys: keyActionArb.map((action) => action.keys),
  next: fc.constantFrom<'prompt' | OutcomeKind>('prompt', 'prompt', ...OUTCOME_KINDS),
  message: menuTextArb,
  variants: fc.array(variantPlanArb, { maxLength: 2 }),
  labels: fc.array(labelWordArb, { maxLength: 2 }),
});

const slotPlanArb: fc.Arbitrary<SlotPlan> = fc.record({
  base: menuTextArb,
  variants: fc.array(variantPlanArb, { maxLength: 2 }),
  labels: fc.array(labelWordArb, { maxLength: 2 }),
  options: fc.array(optionPlanArb, { minLength: 1, maxLength: 5 }),
});

function wordingsOf(base: string, variants: readonly VariantPlan[]): string[] {
  return [base, ...variants.map((variant) => wordingOf(base, variant))];
}

interface PromptDraft {
  readonly kind: 'prompt';
  readonly wordings: readonly string[];
  readonly labels: readonly string[];
  readonly options: MenuOption[];
}

// Prompts are given out breadth first: an option marked `prompt` takes the
// next unused slot while there is one and the menu is not yet 5 deep, and
// otherwise leads to a queue. Options with keys already used are dropped.
function buildMenuModel(companyId: string, slots: readonly SlotPlan[]): MenuModel {
  const drafts: PromptDraft[] = slots.map((slot) => ({
    kind: 'prompt',
    wordings: wordingsOf(slot.base, slot.variants),
    labels: slot.labels,
    options: [],
  }));
  const depth = [1];
  const queue = [0];
  let next = 1;
  for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
    const draft = drafts[i];
    const slot = slots[i];
    if (draft === undefined || slot === undefined) continue;
    const used = new Set<string>();
    for (const option of slot.options) {
      if (used.has(option.keys)) continue;
      used.add(option.keys);
      const child = drafts[next];
      if (option.next === 'prompt' && child !== undefined && (depth[i] ?? 1) < MENU_MAX_DEPTH) {
        depth[next] = (depth[i] ?? 1) + 1;
        queue.push(next);
        next += 1;
        draft.options.push({ keys: option.keys, then: child });
      } else {
        const outcome = option.next === 'prompt' ? 'queue' : option.next;
        const wordings = outcome === 'message' ? wordingsOf(option.message, option.variants) : [];
        draft.options.push({ keys: option.keys, then: { kind: 'outcome', outcome, wordings, labels: option.labels } });
      }
    }
  }
  const root = drafts[0];
  if (root === undefined) throw new Error('menuModelArb needs at least one slot');
  return { companyId, root };
}

// Prompts with 1 to 5 key options leading to sub-prompts or outcomes, each
// prompt with 1 to 3 wordings, depth up to 5.
export const menuModelArb: fc.Arbitrary<MenuModel> = fc
  .tuple(companyIdArb, fc.array(slotPlanArb, { minLength: 1, maxLength: 8 }))
  .map(([companyId, slots]) => buildMenuModel(companyId, slots));

// ---------------------------------------------------------------------------
// callsOnMenuArb: calls that walk a menu model

// One child swapped: the option at `target` (pre-order, cycled) leads to
// something the old menu never said there.
export interface MenuChange {
  readonly target: number;
  readonly replacement: 'prompt' | OutcomeKind;
  readonly text: string;
}

export interface CallPlan {
  readonly choices: readonly number[];
  readonly picks: readonly number[];
  readonly start: number;
  readonly gaps: readonly TimeGaps[];
  readonly confidences: readonly number[];
  readonly withLabels: boolean;
  readonly onChanged: boolean;
}

export interface CallsPlan {
  readonly calls: readonly CallPlan[];
  readonly change: MenuChange | null;
}

export const callPlanArb: fc.Arbitrary<CallPlan> = fc.record({
  choices: fc.array(fc.nat({ max: 9 }), { maxLength: 6 }),
  picks: fc.array(fc.nat({ max: 5 }), { maxLength: 4 }),
  start: smallTimeArb,
  gaps: gapsArb,
  confidences: fc.array(confidenceArb, { minLength: 1, maxLength: 3 }),
  withLabels: fc.boolean(),
  onChanged: fc.boolean(),
});

const menuChangeArb: fc.Arbitrary<MenuChange> = fc.record({
  target: fc.nat({ max: 40 }),
  replacement: fc.constantFrom<'prompt' | OutcomeKind>('prompt', ...OUTCOME_KINDS),
  text: menuTextArb,
});

export const callsPlanArb: fc.Arbitrary<CallsPlan> = fc.record({
  calls: fc.array(callPlanArb, { minLength: 1, maxLength: 8 }),
  change: fc.option(menuChangeArb),
});

function countOptions(prompt: MenuPromptModel): number {
  return prompt.options.reduce((n, o) => n + 1 + (o.then.kind === 'prompt' ? countOptions(o.then) : 0), 0);
}

// "changed" is no word of menuTextArb's vocabulary, so a changed text never
// has the Normal_Form of an old one.
function replacementFor(old: MenuPromptModel | MenuOutcomeModel, change: MenuChange): MenuPromptModel | MenuOutcomeModel {
  const text = `changed ${change.text}`;
  if (change.replacement === 'prompt') {
    return { kind: 'prompt', wordings: [text], labels: [], options: [] };
  }
  let outcome = change.replacement;
  if (old.kind === 'outcome' && old.outcome === outcome && outcome !== 'message') {
    outcome = pickOf(OUTCOME_KINDS, OUTCOME_KINDS.indexOf(outcome) + 1);
  }
  return { kind: 'outcome', outcome, wordings: outcome === 'message' ? [text] : [], labels: [] };
}

export function changeMenu(model: MenuModel, change: MenuChange): MenuModel {
  const total = countOptions(model.root);
  if (total === 0) return model;
  let left = change.target % total;
  const copy = (prompt: MenuPromptModel): MenuPromptModel => ({
    ...prompt,
    options: prompt.options.map((option) => {
      const mine = left;
      left -= 1;
      if (mine === 0) return { ...option, then: replacementFor(option.then, change) };
      return option.then.kind === 'prompt' ? { ...option, then: copy(option.then) } : option;
    }),
  });
  return { ...model, root: copy(model.root) };
}

function heardOf(node: MenuPromptModel | MenuOutcomeModel, pick: number): HeardContent {
  if (node.kind === 'prompt') return promptContent(cycled(node.wordings, pick, 'press one'));
  return outcomeContent(node.outcome, cycled(node.wordings, pick, 'please call back'));
}

// One call down the model: connect, then one option per choice until an
// outcome or the choices run out (a call still in progress).
function walkMenu(model: MenuModel, call: CallPlan): CallPath {
  const specs: StepSpec[] = [];
  const labelsOf = (node: MenuPromptModel | MenuOutcomeModel): readonly string[] => (call.withLabels ? node.labels : []);
  const confidence = (i: number): number => cycled(call.confidences, i, 0.9);
  let node: MenuPromptModel = model.root;
  specs.push({ action: CONNECT, heard: plan(heardOf(node, cycled(call.picks, 0, 0)), confidence(0), labelsOf(node)) });
  for (const [j, choice] of call.choices.entries()) {
    const option = node.options[choice % Math.max(1, node.options.length)];
    if (option === undefined) break;
    const next = option.then;
    const i = j + 1;
    specs.push({
      action: { kind: 'key', keys: option.keys },
      heard: plan(heardOf(next, cycled(call.picks, i, 0)), confidence(i), labelsOf(next)),
    });
    if (next.kind === 'outcome') break;
    node = next;
  }
  return buildPath(model.companyId, call.start, specs, call.gaps);
}

function lastTime(paths: readonly CallPath[]): number {
  let latest = 0;
  for (const path of paths) for (const step of path.steps) latest = Math.max(latest, step.heard.heardAt);
  return latest;
}

function shifted(path: CallPath, by: number): CallPath {
  return {
    ...path,
    steps: path.steps.map((step) => ({ ...step, at: step.at + by, heard: { ...step.heard, heardAt: step.heard.heardAt + by } })),
  };
}

// The calls of the plan, in the plan's order. With a change, the calls marked
// `onChanged` walk the changed menu and come after every other call in time.
export function callsOnMenu(model: MenuModel, callsPlan: CallsPlan): CallPath[] {
  const { change } = callsPlan;
  const changed = change === null ? model : changeMenu(model, change);
  const onChanged = (call: CallPlan): boolean => change !== null && call.onChanged;
  const before = callsPlan.calls.filter((call) => !onChanged(call)).map((call) => walkMenu(model, call));
  const offset = lastTime(before) + 1;
  let b = 0;
  return callsPlan.calls.map((call) => (onChanged(call) ? shifted(walkMenu(changed, call), offset) : before[b++]!));
}

// 1 to 8 Call_Paths that walk the model with random wordings, times and
// labels; sometimes some of them walk a changed version of the model.
export function callsOnMenuArb(model: MenuModel): fc.Arbitrary<CallPath[]> {
  return callsPlanArb.map((callsPlan) => callsOnMenu(model, callsPlan));
}

// A tree from calls on a menu, and one more call on the same menu. When the
// plan has a change, that call walks the changed menu, later than the calls
// on the old one.
export const menuTreeAndCallArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly path: CallPath }> = fc
  .tuple(menuModelArb, callsPlanArb, callPlanArb)
  .map(([model, callsPlan, lastCall]) => {
    const paths = callsOnMenu(model, { ...callsPlan, calls: [...callsPlan.calls, { ...lastCall, onChanged: true }] });
    const path = paths.pop();
    if (path === undefined) throw new Error('callsOnMenu returned no paths');
    return { tree: mergeAll(startTree(model.companyId), paths), path };
  });

// ---------------------------------------------------------------------------
// treeArb and supersededTreeArb

// emptyTree with calls on a menu merged in random order, sometimes followed by
// a few validPathArb paths.
export const treeArb: fc.Arbitrary<MenuTree> = fc
  .tuple(
    menuModelArb,
    callsPlanArb,
    fc.oneof(
      { weight: 3, arbitrary: fc.constant<CallPath[]>([]) },
      { weight: 1, arbitrary: fc.array(validPathArb, { minLength: 1, maxLength: 3 }) },
    ),
  )
  .map(([model, callsPlan, extra]) =>
    mergeAll(startTree(model.companyId), [
      ...callsOnMenu(model, callsPlan),
      ...extra.map((path) => onCompany(path, model.companyId)),
    ]),
  );

function preparedNormalForm(text: string): string {
  return normalForm(Array.from(text.trim()).slice(0, MAX_TEXT_LENGTH).join(''));
}

function sameHeard(a: HeardContent, b: HeardContent): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'prompt' && b.kind === 'prompt') return preparedNormalForm(a.text) === preparedNormalForm(b.text);
  if (a.kind === 'outcome' && b.kind === 'outcome' && a.outcome === b.outcome) {
    return a.outcome !== 'message' || b.outcome !== 'message' || preparedNormalForm(a.text) === preparedNormalForm(b.text);
  }
  return false;
}

function contentOf(heard: HeardItem): HeardContent {
  if (heard.kind === 'prompt') return promptContent(heard.text);
  return heard.outcome === 'message' ? outcomeContent('message', heard.text) : outcomeContent(heard.outcome, '');
}

// `candidate`, or something surely different from `old` when they would match.
function differentHeard(old: HeardContent, candidate: HeardContent): HeardContent {
  if (!sameHeard(old, candidate)) return candidate;
  return old.kind === 'prompt' ? outcomeContent('unknown', '') : promptContent('changed menu');
}

// Path P, then path Q equal to P up to step k but with a different Heard_Item
// at k for the same Action, at later times. Q's item at k is often `cut_off`
// or `unknown`, the case where a dropped call must not hide a working route.
export const supersededTreeArb: fc.Arbitrary<MenuTree> = fc
  .record({
    p: validPathArb,
    k: fc.nat({ max: 13 }),
    replacement: fc.oneof(
      { weight: 2, arbitrary: textArb.map(promptContent) },
      { weight: 2, arbitrary: fc.constantFrom('cut_off', 'unknown').map((o) => outcomeContent(o, '')) },
      { weight: 1, arbitrary: fc.tuple(fc.constantFrom(...OUTCOME_KINDS), textArb).map(([o, t]) => outcomeContent(o, t)) },
    ),
    confidence: confidenceArb,
    tail: fc.array(fc.tuple(actionArb, promptPlanArb), { maxLength: 2 }),
    gap: fc.nat({ max: 5_000 }),
    gaps: gapsArb,
  })
  .map(({ p, k, replacement, confidence, tail, gap, gaps }) => {
    const at = k % p.steps.length;
    const shared = p.steps
      .slice(0, at)
      .map((step): StepSpec => ({ action: step.action, heard: plan(contentOf(step.heard), step.heard.confidence, step.heard.goalLabels) }));
    const old = p.steps[at];
    if (old === undefined) throw new Error('validPathArb made a path with no steps');
    const content = differentHeard(contentOf(old.heard), replacement);
    const specs: StepSpec[] = [...shared, { action: old.action, heard: plan(content, confidence) }];
    if (content.kind === 'prompt') specs.push(...tail.map(([action, heard]) => ({ action, heard })));
    const q = buildPath(p.companyId, lastTime([p]) + 1 + gap, specs, gaps);
    return mergeAll(startTree(p.companyId), [p, q]);
  });

// ---------------------------------------------------------------------------
// Limit builders. Each gives a tree at one Limit and an "over" path that
// breaks it when merged into that tree.

export interface LimitCase {
  readonly tree: MenuTree;
  readonly over: CallPath;
}

// A path of exactly 12 Edges below the Start_Node, all prompts; the over path
// adds a 13th step (Max_Depth).
export const atMaxDepthArb: fc.Arbitrary<LimitCase> = fc
  .record({
    companyId: companyIdArb,
    start: smallTimeArb,
    actions: fc.array(actionArb, { minLength: 12, maxLength: 12 }),
    prompts: fc.array(promptPlanArb, { minLength: 12, maxLength: 12 }),
    last: heardPlanArb,
    gaps: gapsArb,
  })
  .map(({ companyId, start, actions, prompts, last, gaps }) => {
    const specs = prompts.map((heard, i): StepSpec => ({ action: i === 0 ? CONNECT : (actions[i - 1] ?? CONNECT), heard }));
    specs.push({ action: actions[11] ?? { kind: 'wait' }, heard: last });
    const over = buildPath(companyId, start, specs, gaps);
    const atLimit = { ...over, steps: over.steps.slice(0, 12) };
    return { tree: mergeAll(startTree(companyId), [atLimit]), over };
  });

const OVER_ACTIONS: readonly Action[] = [
  { kind: 'wait' },
  { kind: 'speech', phrase: 'agent' },
  { kind: 'key', keys: '15' },
  { kind: 'key', keys: '0#' },
  { kind: 'key', keys: '*9' },
];

// 16 paths sharing step 0 (in different wordings) and differing in step 1's
// Action; the over path has a 17th Action (Max_Children).
export const atMaxChildrenArb: fc.Arbitrary<LimitCase> = fc
  .record({
    companyId: companyIdArb,
    start: smallTimeArb,
    root: menuTextArb,
    wordings: fc.array(variantPlanArb, { maxLength: 3 }),
    confidence: confidenceArb,
    children: fc.array(heardPlanArb, { minLength: 1, maxLength: 4 }),
    overAction: fc.constantFrom(...OVER_ACTIONS),
    overHeard: heardPlanArb,
    gaps: gapsArb,
  })
  .map(({ companyId, start, root, wordings, confidence, children, overAction, overHeard, gaps }) => {
    const rootStep = (j: number): StepSpec => {
      const variant = wordings.length === 0 || j % (wordings.length + 1) === 0 ? root : wordingOf(root, cycled(wordings, j, []));
      return { action: CONNECT, heard: plan(promptContent(variant), confidence) };
    };
    const paths = sixteenActions.map((action, j) =>
      buildPath(companyId, start + j, [rootStep(j), { action, heard: cycled(children, j, children[0]!) }], gaps),
    );
    const over = buildPath(companyId, start + 16, [rootStep(16), { action: overAction, heard: overHeard }], gaps);
    return { tree: mergeAll(startTree(companyId), paths), over };
  });

const LABEL_POOL: readonly string[] = [
  'refunds',
  'billing',
  'sales',
  'agent',
  'accounts',
  'payments',
  'support',
  'orders',
  'returns',
  'claims',
];

function withoutLabels(path: CallPath): CallPath {
  return { ...path, steps: path.steps.map((step) => ({ ...step, heard: { ...step.heard, goalLabels: [] } })) };
}

function withLabelsAt(path: CallPath, i: number, labels: readonly string[]): CallPath {
  return {
    ...path,
    steps: path.steps.map((step, j) => (j === i ? { ...step, heard: { ...step.heard, goalLabels: labels } } : step)),
  };
}

// A Node given 4 labels, then the same path adding 2 more (Max_Labels). The
// six labels are different words, styled with case and spaces.
export const atMaxLabelsArb: fc.Arbitrary<LimitCase> = fc
  .record({
    path: validPathArb,
    k: fc.nat({ max: 11 }),
    words: fc.shuffledSubarray([...LABEL_POOL], { minLength: 6, maxLength: 6 }),
    styles: fc.array(fc.tuple(labelCaseArb, labelPadArb), { minLength: 6, maxLength: 6 }),
  })
  .map(({ path, k, words, styles }) => {
    const labels = words.map((word, i) => {
      const [mode, pad] = styles[i] ?? ['as-is', ''];
      return styledLabel(word, mode, pad);
    });
    const base = withoutLabels(path);
    const at = k % Math.min(base.steps.length, 12);
    const tree = mergeAll(startTree(path.companyId), [withLabelsAt(base, at, labels.slice(0, 4))]);
    return { tree, over: withLabelsAt(base, at, labels.slice(4)) };
  });

type LeafKind = 'prompt' | OutcomeKind;

function leaf(kind: LeafKind, text: string): HeardContent {
  return kind === 'prompt' ? promptContent(text) : outcomeContent(kind, text);
}

// A breadth-first fill to exactly 50 Nodes: the Start_Node, one prompt P with
// 16 children, and 16 children under each of P's first two children. The over
// path adds a child under P's third child, a prompt with room for children, so
// it breaks only Max_Nodes.
export const atMaxNodesArb: fc.Arbitrary<LimitCase> = fc
  .record({
    companyId: companyIdArb,
    start: smallTimeArb,
    root: menuTextArb,
    texts: fc.array(menuTextArb, { minLength: 1, maxLength: 3 }),
    leafKinds: fc.array(fc.constantFrom<LeafKind>('prompt', ...OUTCOME_KINDS), { minLength: 1, maxLength: 3 }),
    confidence: confidenceArb,
    overHeard: heardPlanArb,
    gaps: gapsArb,
  })
  .map(({ companyId, start, root, texts, leafKinds, confidence, overHeard, gaps }) => {
    const text = (i: number): string => cycled(texts, i, 'press one');
    const rootStep: StepSpec = { action: CONNECT, heard: plan(promptContent(root), confidence) };
    const child = (j: number): StepSpec => ({
      action: sixteenActions[j] ?? CONNECT,
      heard: plan(j < 3 ? promptContent(text(j)) : leaf(cycled(leafKinds, j, 'queue'), text(j)), confidence),
    });
    const paths: CallPath[] = [];
    let t = start;
    const add = (specs: readonly StepSpec[]): CallPath => buildPath(companyId, t++, specs, gaps);
    for (let j = 0; j < 16; j += 1) paths.push(add([rootStep, child(j)]));
    for (const parent of [0, 1]) {
      for (let j = 0; j < 16; j += 1) {
        const grandchild: StepSpec = {
          action: sixteenActions[j] ?? CONNECT,
          heard: plan(leaf(cycled(leafKinds, j + parent, 'queue'), text(j + 1)), confidence),
        };
        paths.push(add([rootStep, child(parent), grandchild]));
      }
    }
    const over = add([rootStep, child(2), { action: { kind: 'key', keys: '1' }, heard: overHeard }]);
    return { tree: mergeAll(startTree(companyId), paths), over };
  });

// Max_Text_Length texts that are never blank after trim(). `first` replaces
// the first code point, so labels made with different `first` values stay
// different after preparing.
function fullText(text: string, first: string): string {
  return nonBlank(first + Array.from(text).slice(1).join(''), first.repeat(MAX_TEXT_LENGTH));
}

// Every Limit at once, with Max_Text_Length texts from maxTextArb and a
// 160-character Company_Id: the Start_Node; prompt P0 with 16 children; under
// P0's child C0 a chain of speech Edges down to depth 12; 16 children under
// C1 and 6 under C2, for exactly 50 Nodes; 4 labels on every Node below the
// Start_Node. The over path gives P0 a 17th child (Max_Children and Max_Nodes).
export const atAllLimitsArb: fc.Arbitrary<LimitCase> = fc
  .record({
    companyId: maxCompanyIdArb,
    start: timeArb,
    texts: fc.array(maxTextArb, { minLength: 1, maxLength: 3 }),
    labels: fc.array(maxTextArb, { minLength: 1, maxLength: 2 }),
    confidences: fc.array(confidenceArb, { minLength: 1, maxLength: 3 }),
    gaps: gapsArb,
  })
  .map(({ companyId, start, texts, labels, confidences, gaps }) => {
    let n = 0;
    const text = (): string => fullText(cycled(texts, n, ''), 'p');
    const fourLabels = (): string[] => ['a', 'b', 'c', 'd'].map((first, i) => fullText(cycled(labels, n + i, ''), first));
    const heard = (content: HeardContent): HeardPlan => {
      n += 1;
      return plan(content, cycled(confidences, n, 0.5), fourLabels());
    };
    const message = (): HeardContent => outcomeContent('message', text());
    const prompt = (): HeardContent => promptContent(text());
    const rootStep: StepSpec = { action: CONNECT, heard: heard(prompt()) };
    const childOfRoot = (j: number, content: HeardContent): StepSpec => ({ action: sixteenActions[j] ?? CONNECT, heard: heard(content) });
    const c0 = childOfRoot(0, prompt());
    const c1 = childOfRoot(1, prompt());
    const c2 = childOfRoot(2, prompt());
    const chain: StepSpec[] = Array.from({ length: 10 }, (_, i) => ({
      action: { kind: 'speech', phrase: fullText(cycled(texts, i + 1, ''), 's') },
      heard: heard(i === 9 ? message() : prompt()),
    }));
    const specsList: StepSpec[][] = [[rootStep, c0, ...chain], [rootStep, c1], [rootStep, c2]];
    for (let j = 3; j < 16; j += 1) specsList.push([rootStep, childOfRoot(j, message())]);
    for (let j = 0; j < 16; j += 1) specsList.push([rootStep, c1, { action: sixteenActions[j] ?? CONNECT, heard: heard(message()) }]);
    for (let j = 0; j < 6; j += 1) specsList.push([rootStep, c2, { action: sixteenActions[j] ?? CONNECT, heard: heard(message()) }]);
    const paths = specsList.map((specs) => buildPath(companyId, start, specs, gaps));
    const over = buildPath(companyId, start, [rootStep, { action: { kind: 'wait' }, heard: heard(message()) }], gaps);
    return { tree: mergeAll(startTree(companyId), paths), over };
  });

// treeArb, supersededTreeArb and the limit builders' trees, weighted towards
// treeArb.
export const anyTreeArb: fc.Arbitrary<MenuTree> = fc.oneof(
  { weight: 8, arbitrary: treeArb },
  { weight: 3, arbitrary: supersededTreeArb },
  { weight: 1, arbitrary: atMaxDepthArb.map((c) => c.tree) },
  { weight: 1, arbitrary: atMaxChildrenArb.map((c) => c.tree) },
  { weight: 1, arbitrary: atMaxLabelsArb.map((c) => c.tree) },
  { weight: 1, arbitrary: atMaxNodesArb.map((c) => c.tree) },
  { weight: 1, arbitrary: atAllLimitsArb.map((c) => c.tree) },
);

// ---------------------------------------------------------------------------
// limitRunArb: a tree within every Limit and a run of paths to merge into it
// one after another (Property 36).

// A text that would be blank after trim() takes this one instead, so the path
// stays valid and its text is still cut.
const LONG_FALLBACK = 'press one for sales '.repeat(10);

// `path` with every prompt text, `message` text and phrase replaced by a long
// text, and a long label added to every step (cut under Req 11.4).
function withLongTexts(path: CallPath, texts: readonly string[]): CallPath {
  const long = (i: number): string => nonBlank(cycled(texts, i, LONG_FALLBACK), LONG_FALLBACK);
  return {
    ...path,
    steps: path.steps.map((step, i) => {
      const action: Action = step.action.kind === 'speech' ? { kind: 'speech', phrase: long(i + 1) } : step.action;
      const goalLabels = [...step.heard.goalLabels, long(i + 2)];
      const { heard } = step;
      if (heard.kind === 'prompt') return { ...step, action, heard: { ...heard, text: long(i), goalLabels } };
      if (heard.outcome === 'message') return { ...step, action, heard: { ...heard, text: long(i), goalLabels } };
      return { ...step, action, heard: { ...heard, goalLabels } };
    }),
  };
}

type RunEntry =
  | { readonly kind: 'valid'; readonly path: CallPath }
  | { readonly kind: 'broken'; readonly path: CallPath }
  | { readonly kind: 'over'; readonly fallback: CallPath }
  | { readonly kind: 'long'; readonly path: CallPath; readonly texts: readonly string[] };

const runEntryArb: fc.Arbitrary<RunEntry> = fc.oneof(
  validPathArb.map((path): RunEntry => ({ kind: 'valid', path })),
  brokenPathArb.map((path): RunEntry => ({ kind: 'broken', path })),
  validPathArb.map((fallback): RunEntry => ({ kind: 'over', fallback })),
  fc
    .tuple(validPathArb, fc.array(longTextArb, { minLength: 1, maxLength: 3 }))
    .map(([path, texts]): RunEntry => ({ kind: 'long', path, texts })),
);

// The start tree: the empty tree or a limit builder's tree (each within every
// Limit), with the builder's "over" path. The empty tree has none, so an
// "over" entry takes its fallback path there.
const runStartArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly over: CallPath | null }> = fc.oneof(
  companyIdArb.map((companyId) => ({ tree: startTree(companyId), over: null })),
  atMaxDepthArb,
  atMaxChildrenArb,
  atMaxLabelsArb,
  atMaxNodesArb,
  atAllLimitsArb,
);

// T from emptyTree and the limit builders; 1 to 10 paths from validPathArb,
// brokenPathArb, "over" paths and validPathArb paths with longTextArb texts,
// all given T's Company_Id.
export const limitRunArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly paths: readonly CallPath[] }> = fc
  .tuple(runStartArb, fc.array(runEntryArb, { minLength: 1, maxLength: 10 }))
  .map(([{ tree, over }, entries]) => ({
    tree,
    paths: entries.map((entry) => {
      switch (entry.kind) {
        case 'valid':
        case 'broken':
          return onCompany(entry.path, tree.companyId);
        case 'over':
          return over ?? onCompany(entry.fallback, tree.companyId);
        case 'long':
          return onCompany(withLongTexts(entry.path, entry.texts), tree.companyId);
      }
    }),
  }));

// ---------------------------------------------------------------------------
// divergingPathsArb(tree): Diverging_Paths P and Q. Their first k + 1 steps
// match: Q's are variantArb spellings of P's, with times, Confidences and
// labels drawn apart. Their Actions at k + 1 differ, and their tails are
// independent. The shared steps start with a walk down the tree's own
// prompts, so the paths often pass through stored Nodes, then add fresh steps.

type Spelling = readonly [p: VariantPlan, q: VariantPlan];

interface FreshStep {
  readonly action: Action;
  readonly text: string;
  readonly spelling: Spelling;
}

interface SidePlan {
  readonly start: number;
  readonly gaps: readonly TimeGaps[];
  readonly confidences: readonly number[];
  readonly labels: readonly (readonly string[])[];
  readonly split: readonly [Action, HeardPlan];
  readonly tail: readonly (readonly [Action, HeardPlan])[];
}

export interface DivergingPlan {
  readonly walk: readonly number[];
  readonly spellings: readonly Spelling[];
  readonly fresh: readonly FreshStep[];
  readonly p: SidePlan;
  readonly q: SidePlan;
}

const spellingArb: fc.Arbitrary<Spelling> = fc.tuple(variantPlanArb, variantPlanArb);

const freshStepArb: fc.Arbitrary<FreshStep> = fc.record({
  action: actionArb,
  text: fc.oneof({ weight: 3, arbitrary: menuTextArb }, { weight: 1, arbitrary: textArb }),
  spelling: spellingArb,
});

const sidePlanArb: fc.Arbitrary<SidePlan> = fc.record({
  start: timeArb,
  gaps: gapsArb,
  confidences: fc.array(confidenceArb, { minLength: 1, maxLength: 3 }),
  labels: fc.array(fc.array(labelWordArb, { maxLength: 2 }), { maxLength: 3 }),
  split: fc.tuple(actionArb, heardPlanArb),
  tail: fc.array(fc.tuple(actionArb, promptPlanArb), { maxLength: 3 }),
});

export const divergingPlanArb: fc.Arbitrary<DivergingPlan> = fc.record({
  walk: fc.array(fc.nat({ max: 15 }), { maxLength: 4 }),
  spellings: fc.array(spellingArb, { maxLength: 2 }),
  fresh: fc.array(freshStepArb, { maxLength: 2 }),
  p: sidePlanArb,
  q: sidePlanArb,
});

const OTHER_ACTIONS: readonly Action[] = [{ kind: 'wait' }, { kind: 'key', keys: '1' }];

interface SharedStep {
  readonly action: Action;
  readonly text: string;
  readonly spelling: Spelling;
}

const NO_SPELLING: Spelling = [[], []];

// From the Start_Node through prompt children only, one child per number in
// `walk` (cycled over the children in tree order).
function walkTree(tree: MenuTree, walk: readonly number[], spellings: readonly Spelling[]): SharedStep[] {
  const nodes = new Map<string, MenuNode>(tree.nodes.map((node) => [node.id, node]));
  let current = tree.nodes[0]?.id ?? '';
  const steps: SharedStep[] = [];
  for (const choice of walk) {
    const children = tree.edges.filter(
      (edge: MenuEdge) => edge.parent === current && nodes.get(edge.child)?.kind === 'prompt',
    );
    const edge = children[choice % Math.max(1, children.length)];
    const child = edge === undefined ? undefined : nodes.get(edge.child);
    if (edge === undefined || child?.kind !== 'prompt') break;
    steps.push({ action: edge.action, text: child.text, spelling: cycled(spellings, steps.length, NO_SPELLING) });
    current = child.id;
  }
  return steps;
}

function respelled(action: Action, variant: VariantPlan): Action {
  return action.kind === 'speech' ? { kind: 'speech', phrase: wordingOf(action.phrase, variant) } : action;
}

function sidePath(
  companyId: string,
  shared: readonly SharedStep[],
  side: SidePlan,
  sideIndex: 0 | 1,
  splitAction: Action,
): CallPath {
  const specs: StepSpec[] = shared.map((step, i) => {
    const variant = step.spelling[sideIndex];
    const heard = plan(
      promptContent(wordingOf(step.text, variant)),
      cycled(side.confidences, i, 0.9),
      cycled(side.labels, i, []),
    );
    return { action: respelled(step.action, variant), heard };
  });
  const [, splitHeard] = side.split;
  specs.push({ action: splitAction, heard: splitHeard });
  if (splitHeard.content.kind === 'prompt') specs.push(...side.tail.map(([action, heard]) => ({ action, heard })));
  return buildPath(companyId, side.start, specs, side.gaps);
}

export function divergingPathsFor(
  tree: MenuTree,
  divergingPlan: DivergingPlan,
): { readonly p: CallPath; readonly q: CallPath } {
  const shared = walkTree(tree, divergingPlan.walk, divergingPlan.spellings);
  const fresh: readonly FreshStep[] =
    divergingPlan.fresh.length === 0 && shared.length === 0
      ? [{ action: CONNECT, text: 'press one', spelling: NO_SPELLING }]
      : divergingPlan.fresh;
  for (const step of fresh) shared.push({ ...step, action: shared.length === 0 ? CONNECT : step.action });
  const [pAction] = divergingPlan.p.split;
  const [candidate] = divergingPlan.q.split;
  const qAction = sameAction(pAction, candidate)
    ? (OTHER_ACTIONS.find((action) => !sameAction(pAction, action)) ?? { kind: 'wait' })
    : candidate;
  return {
    p: sidePath(tree.companyId, shared, divergingPlan.p, 0, pAction),
    q: sidePath(tree.companyId, shared, divergingPlan.q, 1, qAction),
  };
}

// Diverging_Paths for a fixed tree.
export function divergingPathsArb(tree: MenuTree): fc.Arbitrary<{ readonly p: CallPath; readonly q: CallPath }> {
  return divergingPlanArb.map((divergingPlan) => divergingPathsFor(tree, divergingPlan));
}

// A tree from anyTreeArb with Diverging_Paths for it, built without chain so
// that all three shrink.
export const treeWithDivergingPathsArb: fc.Arbitrary<{
  readonly tree: MenuTree;
  readonly p: CallPath;
  readonly q: CallPath;
}> = fc.tuple(anyTreeArb, divergingPlanArb).map(([tree, divergingPlan]) => ({ tree, ...divergingPathsFor(tree, divergingPlan) }));

// A tree and a Valid_Call_Path for it: anyTreeArb with validPathArb (given the
// tree's Company_Id), or a tree from calls on a menu with one more call on it,
// sometimes on a changed menu.
export const treeAndPathArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly path: CallPath }> = fc.oneof(
  fc.tuple(anyTreeArb, validPathArb).map(([tree, path]) => ({ tree, path: onCompany(path, tree.companyId) })),
  menuTreeAndCallArb,
);

// ---------------------------------------------------------------------------
// Calls newer or older than a tree (Properties 18 and 19). A path is re-timed
// with a non-decreasing map of its times, which keeps every order Req 2.11
// and 2.12 ask for, so the result is still a Valid_Call_Path.

// Every Time_Value stored in the tree: each heardAt, firstHeard and lastConfirmed.
function treeTimes(tree: MenuTree): number[] {
  const times: number[] = [];
  for (const node of tree.nodes) if (node.kind !== 'start') times.push(node.heardAt);
  for (const edge of tree.edges) times.push(edge.firstHeard, edge.lastConfirmed);
  return times;
}

function pathTimes(path: CallPath): number[] {
  return path.steps.flatMap((step) => [step.at, step.heard.heardAt]);
}

function retimed(path: CallPath, map: (t: number) => number): CallPath {
  return {
    ...path,
    steps: path.steps.map((step) => ({ ...step, at: map(step.at), heard: { ...step.heard, heardAt: map(step.heard.heardAt) } })),
  };
}

// `path` moved to start just after the tree's latest time, keeping its own
// gaps (held at 2^53 − 1). Null when the tree already holds 2^53 − 1, so no
// time is later.
export function laterThanTree(tree: MenuTree, path: CallPath): CallPath | null {
  const latest = Math.max(-1, ...treeTimes(tree));
  if (latest >= MAX_TIME) return null;
  const first = Math.min(...pathTimes(path));
  return retimed(path, (t) => Math.min(latest + 1 + (t - first), MAX_TIME));
}

// `path` moved to start at 0, keeping its own gaps, and held below the tree's
// earliest time. Null when the tree holds time 0, so no time is earlier.
export function earlierThanTree(tree: MenuTree, path: CallPath): CallPath | null {
  const earliest = Math.min(MAX_TIME + 1, ...treeTimes(tree));
  if (earliest <= 0) return null;
  const first = Math.min(...pathTimes(path));
  return retimed(path, (t) => Math.min(t - first, earliest - 1));
}

// A tree and a Valid_Call_Path for it (treeAndPathArb, so often a call on the
// tree's own menu), re-timed after the tree (Property 18) or before it
// (Property 19). `path` is null when the tree leaves no room.
export const newerCallArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly path: CallPath | null }> = treeAndPathArb.map(
  ({ tree, path }) => ({ tree, path: laterThanTree(tree, path) }),
);
export const olderCallArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly path: CallPath | null }> = treeAndPathArb.map(
  ({ tree, path }) => ({ tree, path: earlierThanTree(tree, path) }),
);

// ---------------------------------------------------------------------------
// Route_Finder cases (Properties 20 and 25)

// A tree, a valid Goal_Label and a valid "now".
export const treeGoalNowArb: fc.Arbitrary<{ readonly tree: MenuTree; readonly goal: string; readonly now: number }> = fc
  .tuple(anyTreeArb, goalLabelArb, timeArb)
  .map(([tree, goal, now]) => ({ tree, goal, now }));

export type TimeSide = 'any' | 'before' | 'around' | 'after';

// Two ordered times from two timeArb values. With a pivot (the route's
// Last_Confirmed): both before it, one on each side, or both after it, held
// within 0 to 2^53 − 1. Without one, or for 'any', the two values in order.
export function orderedTimes(pivot: number | null, a: number, b: number, side: TimeSide): readonly [number, number] {
  if (pivot === null || side === 'any') return a <= b ? [a, b] : [b, a];
  const clamp = (t: number): number => Math.min(MAX_TIME, Math.max(0, t));
  if (side === 'before') return [clamp(pivot - a - b), clamp(pivot - a)];
  if (side === 'around') return [clamp(pivot - a), clamp(pivot + b)];
  return [clamp(pivot + a), clamp(pivot + a + b)];
}

// A tree, a valid Goal_Label and ordered valid times n1 <= n2, placed around
// the route's Last_Confirmed when there is a route. The route doesn't depend
// on "now" (Req 6.13), so it is read once at time 0.
export const trustTimesArb: fc.Arbitrary<{
  readonly tree: MenuTree;
  readonly goal: string;
  readonly n1: number;
  readonly n2: number;
}> = fc
  .tuple(anyTreeArb, goalLabelArb, timeArb, timeArb, fc.constantFrom<TimeSide>('any', 'before', 'around', 'after'))
  .map(([tree, goal, a, b, side]) => {
    const probe = findRoute(tree, goal, 0);
    const pivot = probe.ok && probe.value.kind === 'saved' ? probe.value.lastConfirmed : null;
    const [n1, n2] = orderedTimes(pivot, a, b, side);
    return { tree, goal, n1, n2 };
  });
