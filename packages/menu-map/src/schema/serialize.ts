// The Serializer (Req 9; design.md, "Saved JSON, Schema_Version 1"). It writes
// the Current_Schema_Version and the tree's fields in a fixed order, with
// JSON.stringify on each string and number and no white space. It writes no
// time of saving and no derived status such as Current_Branch (Req 5.5, 9.2).
// Trees from the Menu_Map are already in canonical order, so equal trees give
// identical text (Req 9.4).
import { CURRENT_SCHEMA_VERSION } from '../limits.ts';
import type { Action, MenuEdge, MenuNode, MenuTree } from '../types.ts';

const str = (value: string): string => JSON.stringify(value);
// JSON.stringify writes -0 as 0, and the Merge and the Loader never store -0.
const num = (value: number): string => JSON.stringify(value);

function writeAction(action: Action): string {
  switch (action.kind) {
    case 'connect':
    case 'wait':
      return `{"kind":${str(action.kind)}}`;
    case 'key':
      return `{"kind":"key","keys":${str(action.keys)}}`;
    case 'speech':
      return `{"kind":"speech","phrase":${str(action.phrase)}}`;
  }
}

function writeLabels(labels: readonly string[]): string {
  return `[${labels.map(str).join(',')}]`;
}

// Field order: id, kind, then outcome and text where they apply, then
// confidence, heardAt and labels.
function writeNode(node: MenuNode): string {
  const head = `{"id":${str(node.id)},"kind":${str(node.kind)}`;
  if (node.kind === 'start') return `${head}}`;
  const tail = `"confidence":${num(node.confidence)},"heardAt":${num(node.heardAt)},"labels":${writeLabels(node.labels)}}`;
  if (node.kind === 'prompt') return `${head},"text":${str(node.text)},${tail}`;
  if (node.outcome === 'message') return `${head},"outcome":"message","text":${str(node.text)},${tail}`;
  return `${head},"outcome":${str(node.outcome)},${tail}`;
}

function writeEdge(edge: MenuEdge): string {
  return (
    `{"parent":${str(edge.parent)},"child":${str(edge.child)},"action":${writeAction(edge.action)},` +
    `"firstHeard":${num(edge.firstHeard)},"lastConfirmed":${num(edge.lastConfirmed)}}`
  );
}

export function serializeTree(tree: MenuTree): string {
  return (
    `{"schemaVersion":${num(CURRENT_SCHEMA_VERSION)},"companyId":${str(tree.companyId)},` +
    `"nodes":[${tree.nodes.map(writeNode).join(',')}],"edges":[${tree.edges.map(writeEdge).join(',')}]}`
  );
}
