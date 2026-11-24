// The Empty_Tree_Function and the Merge (Req 1, 2, 4, 5, 11; design.md, "The
// Merge" and "Tie rules").
import { checkCompanyId } from './company-id.ts';
import { MAX_CHILDREN, MAX_DEPTH, MAX_LABELS, MAX_NODES, MAX_TEXT_LENGTH } from './limits.ts';
import { childNodeId, startNodeId, type PreparedHeard } from './node-id.ts';
import { hasTooManyKeys, prepareStep, type PreparedStep } from './path/prepare.ts';
import { validatePath } from './path/validate.ts';
import type { Result } from './result.ts';
import { canonicalTree } from './tree/canonical.ts';
import { actionKey, buildIndex, heardKey, type TreeIndex } from './tree/index.ts';
import {
  LIMIT_REPORT_ORDER,
  type Action,
  type CallPath,
  type CollisionReport,
  type CompanyIdError,
  type LimitName,
  type LimitReport,
  type MenuEdge,
  type MenuNode,
  type MenuTree,
  type MergeOk,
  type NodeId,
  type PathError,
} from './types.ts';

const LIMIT_VALUES: Readonly<Record<LimitName, number>> = Object.freeze({
  max_depth: MAX_DEPTH,
  max_children: MAX_CHILDREN,
  max_text_length: MAX_TEXT_LENGTH,
  max_labels: MAX_LABELS,
  max_nodes: MAX_NODES,
});

export function emptyTree(companyId: string): Result<MenuTree, CompanyIdError> {
  const error = checkCompanyId(companyId);
  if (error !== null) return Object.freeze({ ok: false, error });
  const start: MenuNode = { id: startNodeId(companyId), kind: 'start' };
  return Object.freeze({ ok: true, value: canonicalTree(companyId, [start], []) });
}

// How a child's Node_Id is computed. The Merge passes childNodeId; a test can
// pass another to force a collision.
export type ChildIdFunction = (parent: NodeId, action: Action, heard: PreparedHeard) => NodeId;

type HearingNode = Exclude<MenuNode, { readonly kind: 'start' }>;

function byCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function storedText(node: HearingNode): string | null {
  return node.kind === 'prompt' || node.outcome === 'message' ? node.text : null;
}

// Tie rule 1 (Req 4.4): later heardAt, then higher Confidence, then the text
// first in code-unit order. True when the new hearing replaces the stored one.
function newHearingWins(node: HearingNode, step: PreparedStep, newText: string | null): boolean {
  if (step.heardAt !== node.heardAt) return step.heardAt > node.heardAt;
  if (step.confidence !== node.confidence) return step.confidence > node.confidence;
  const oldText = storedText(node);
  return oldText !== null && newText !== null && newText < oldText;
}

// Tie rule 5 (Req 11.5): labels the Node doesn't carry, in code-unit order,
// until it carries Max_Labels. `full` is true when some were left out.
function addLabels(
  carried: readonly string[],
  incoming: readonly string[],
): { readonly labels: readonly string[]; readonly full: boolean } {
  const labels = [...carried];
  const fresh = incoming.filter((label) => !carried.includes(label)).sort(byCodeUnits);
  let full = false;
  for (const label of fresh) {
    if (labels.length < MAX_LABELS) labels.push(label);
    else full = true;
  }
  return { labels: labels.sort(byCodeUnits), full };
}

function heardText(heard: PreparedHeard): string | null {
  return heard.kind === 'prompt' || heard.outcome === 'message' ? heard.text : null;
}

function newNode(id: NodeId, step: PreparedStep, labels: readonly string[]): HearingNode {
  const { heard, confidence, heardAt } = step;
  if (heard.kind === 'prompt') return { id, kind: 'prompt', text: heard.text, confidence, heardAt, labels };
  if (heard.outcome === 'message') {
    return { id, kind: 'outcome', outcome: 'message', text: heard.text, confidence, heardAt, labels };
  }
  return { id, kind: 'outcome', outcome: heard.outcome, confidence, heardAt, labels };
}

// The stored Node after this step's hearing and labels (tie rules 1 and 5).
function updatedNode(node: HearingNode, step: PreparedStep, labels: readonly string[]): HearingNode {
  const text = heardText(step.heard);
  if (!newHearingWins(node, step, text)) return { ...node, labels };
  const { confidence, heardAt } = step;
  if (node.kind === 'prompt') return { ...node, text: text ?? node.text, confidence, heardAt, labels };
  if (node.outcome === 'message') return { ...node, text: text ?? node.text, confidence, heardAt, labels };
  return { ...node, confidence, heardAt, labels };
}

// The stored Edge after this step (tie rule 2 for the phrase, then the times).
function updatedEdge(edge: MenuEdge, step: PreparedStep): MenuEdge {
  let action = edge.action;
  if (edge.action.kind === 'speech' && step.action.kind === 'speech') {
    const stored = edge.action.phrase;
    const incoming = step.action.phrase;
    const incomingFirst =
      step.at !== edge.lastConfirmed ? step.at > edge.lastConfirmed : incoming < stored;
    if (incomingFirst) action = { kind: 'speech', phrase: incoming };
  }
  return {
    ...edge,
    action,
    firstHeard: Math.min(edge.firstHeard, step.at),
    lastConfirmed: Math.max(edge.lastConfirmed, step.at),
  };
}

// Same parent, same Action and matching Heard_Item: a real match, not a collision.
function sameContent(node: HearingNode, edge: MenuEdge, parent: NodeId, step: PreparedStep): boolean {
  return (
    edge.parent === parent &&
    actionKey(edge.action) === actionKey(step.action) &&
    heardKey(node) === heardKey(step.heard)
  );
}

// The Limits a new Node under `parent` would break (Req 11.3, 5.9).
function structuralLimits(index: TreeIndex, parent: NodeId): LimitName[] {
  const broken: LimitName[] = [];
  if ((index.depth.get(parent) ?? 0) + 1 > MAX_DEPTH) broken.push('max_depth');
  if ((index.childCount.get(parent) ?? 0) + 1 > MAX_CHILDREN) broken.push('max_children');
  if (index.nodes.size + 1 > MAX_NODES) broken.push('max_nodes');
  return broken;
}

function reportsFor(names: readonly LimitName[], stepIndex: number): LimitReport[] {
  return LIMIT_REPORT_ORDER.filter((name) => names.includes(name)).map((limit) =>
    Object.freeze({ limit, value: LIMIT_VALUES[limit], stepIndex }),
  );
}

// The Merge with the id function as a parameter. `merge` passes childNodeId.
export function mergeWith(childId: ChildIdFunction, tree: MenuTree, path: CallPath): Result<MergeOk, PathError> {
  const error = validatePath(tree.companyId, path);
  if (error !== null) return Object.freeze({ ok: false, error });

  const index = buildIndex(tree);
  const reports: LimitReport[] = [];
  let collision: CollisionReport | null = null;
  let current = index.startId;

  for (const [i, step] of path.steps.entries()) {
    if (hasTooManyKeys(step.action)) {
      reports.push(...reportsFor(['max_text_length'], i)); // Req 11.8
      break;
    }
    const prepared = prepareStep(step);
    const stepLimits: LimitName[] = prepared.textCut ? ['max_text_length'] : []; // Req 11.4
    const id = childId(current, prepared.action, prepared.heard);
    const existing = index.nodes.get(id);
    const existingEdge = index.parentEdge.get(id);

    if (existing !== undefined) {
      // The Start_Node has no Edge into it, so an id equal to it is a collision too.
      if (existingEdge === undefined || existing.kind === 'start' || !sameContent(existing, existingEdge, current, prepared)) {
        collision = Object.freeze({ nodeId: id, stepIndex: i }); // Req 4.6, 11.9
        break;
      }
      const { labels, full } = addLabels(existing.labels, prepared.labels);
      if (full) stepLimits.push('max_labels');
      index.nodes.set(id, updatedNode(existing, prepared, labels));
      index.parentEdge.set(id, updatedEdge(existingEdge, prepared));
    } else {
      const broken = structuralLimits(index, current);
      if (broken.length > 0) {
        reports.push(...reportsFor(broken, i)); // only the Limits that stopped it
        break;
      }
      const { labels, full } = addLabels([], prepared.labels);
      if (full) stepLimits.push('max_labels');
      index.nodes.set(id, newNode(id, prepared, labels));
      index.parentEdge.set(id, {
        parent: current,
        child: id,
        action: prepared.action,
        firstHeard: prepared.at,
        lastConfirmed: prepared.at,
      });
      index.childCount.set(current, (index.childCount.get(current) ?? 0) + 1);
      index.childCount.set(id, 0);
      index.depth.set(id, (index.depth.get(current) ?? 0) + 1);
    }
    reports.push(...reportsFor(stepLimits, i));
    current = id;
  }

  const merged = canonicalTree(tree.companyId, index.nodes.values(), index.parentEdge.values());
  return Object.freeze({
    ok: true,
    value: Object.freeze({ tree: merged, limitReports: Object.freeze(reports), collision }),
  });
}

export function merge(tree: MenuTree, path: CallPath): Result<MergeOk, PathError> {
  return mergeWith(childNodeId, tree, path);
}
