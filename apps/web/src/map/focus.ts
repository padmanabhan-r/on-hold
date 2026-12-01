// The live call's map shows this call first (owner, 1 Dec 2026: "Why is the
// new Apple call still showing the previous map?"). The company's saved tree
// is still drawn, so a known menu appears as soon as the call reaches it, but:
// - a superseded branch (one a later call replaced, such as the menus heard
//   before the line turned out to be a voice assistant) is left out, unless
//   this call is on it;
// - what remains from earlier calls is drawn behind this call's path (the
//   nodes keep their 'known' state and the screen fades them), with a quiet
//   legend saying where they came from.
// The Saved screen keeps the whole tree; this is the live screen only.
import type { MapView } from '@on-hold/menu-map';

export function focusOnCall(view: MapView): MapView {
  const children = new Map<string, MapView['edges'][number][]>();
  for (const edge of view.edges) children.set(edge.parentId, [...(children.get(edge.parentId) ?? []), edge]);
  const start = view.nodes.find((node) => node.kind === 'start');
  if (start === undefined) return view;
  const kept = new Set<string>([start.id]);
  const stack = [start.id];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    for (const edge of children.get(id) ?? []) {
      if (edge.status === 'superseded' && !edge.active) continue;
      kept.add(edge.childId);
      stack.push(edge.childId);
    }
  }
  if (kept.size === view.nodes.length) return view;
  return {
    companyId: view.companyId,
    nodes: view.nodes.filter((node) => kept.has(node.id)),
    edges: view.edges.filter((edge) => kept.has(edge.childId)),
  };
}

// Whether the map still shows something this call didn't take: the legend's cue.
export function hasEarlierBranches(view: MapView): boolean {
  return view.nodes.some((node) => node.kind !== 'start' && !node.active);
}
