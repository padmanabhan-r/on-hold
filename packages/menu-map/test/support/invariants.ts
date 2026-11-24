// Tree checks written apart from the Menu_Map's own code, so a property that
// uses them doesn't trust the code it tests.
import { MAX_CHILDREN, MAX_DEPTH, MAX_LABELS, MAX_NODES, MAX_TEXT_LENGTH } from '../../src/index.ts';
import type { MenuTree } from '../../src/index.ts';

// Code points, counting a lone surrogate as one, as Array.from does.
function length(text: string): number {
  return Array.from(text).length;
}

// Every Limit (Req 11), checked on the tree: at most Max_Nodes Nodes, no Node
// more than Max_Depth Edges below the Start_Node, no Node with more than
// Max_Children children, no Node with more than Max_Labels labels, and no
// Company_Id, text, phrase, label or key string longer than Max_Text_Length.
// Returns one line per Limit broken; an empty list when every Limit holds.
export function checkTreeLimits(tree: MenuTree): string[] {
  const problems: string[] = [];
  if (tree.nodes.length > MAX_NODES) problems.push(`${tree.nodes.length} Nodes`);

  const parentOf = new Map<string, string>();
  const childCount = new Map<string, number>();
  for (const edge of tree.edges) {
    parentOf.set(edge.child, edge.parent);
    childCount.set(edge.parent, (childCount.get(edge.parent) ?? 0) + 1);
  }
  for (const node of tree.nodes) {
    let depth = 0;
    let at = parentOf.get(node.id);
    // Stops one past the Limit, so a cycle can't loop forever.
    while (at !== undefined && depth <= MAX_DEPTH) {
      depth += 1;
      at = parentOf.get(at);
    }
    if (depth > MAX_DEPTH) problems.push(`Node ${node.id} deeper than ${MAX_DEPTH}`);
  }
  for (const [id, count] of childCount) {
    if (count > MAX_CHILDREN) problems.push(`Node ${id} has ${count} children`);
  }

  const texts: string[] = [tree.companyId];
  for (const node of tree.nodes) {
    if (node.kind === 'start') continue;
    if (node.labels.length > MAX_LABELS) problems.push(`Node ${node.id} has ${node.labels.length} labels`);
    texts.push(...node.labels);
    if (node.kind === 'prompt' || node.outcome === 'message') texts.push(node.text);
  }
  for (const { action } of tree.edges) {
    if (action.kind === 'key') texts.push(action.keys);
    if (action.kind === 'speech') texts.push(action.phrase);
  }
  for (const text of texts) {
    if (length(text) > MAX_TEXT_LENGTH) problems.push(`a text of ${length(text)} code points`);
  }
  return problems;
}
