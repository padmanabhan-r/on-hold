// Every call draws its own map (owner, 1 Dec 2026: "Do not show the old map on
// a new call. Every call must have a new map."). The live call screen shows
// only this call's path, the start and each step the call has taken, built
// from this call's events; nothing an earlier call heard is drawn, faded or
// not. A "Call again" on a saved route still draws its keys as this call's
// steps as they are pressed. The company's saved tree keeps growing in the
// background, and the Saved menus screen shows all of it.
import type { MapView } from '@on-hold/menu-map';

export function thisCallOnly(view: MapView): MapView {
  const kept = new Set(view.nodes.filter((node) => node.kind === 'start' || node.active).map((node) => node.id));
  if (kept.size === view.nodes.length) return view;
  return {
    companyId: view.companyId,
    nodes: view.nodes.filter((node) => kept.has(node.id)),
    edges: view.edges.filter((edge) => edge.active && kept.has(edge.parentId) && kept.has(edge.childId)),
  };
}

// A saved menu keeps at most 160 characters of its words (menu-map limits), so
// a long menu loses its last options there ("For domestic trave…", Air India
// call of 2 Dec 2026). A call's own map has the full words from the call, so
// each step of it shows every option heard: a menu's saved words are swapped
// for the call's full words that they begin.
export function withFullWords(view: MapView, heard: readonly string[]): MapView {
  const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
  const full = heard.map(flat);
  let changed = false;
  const nodes = view.nodes.map((node) => {
    if (node.kind !== 'prompt' || node.text === null) return node;
    const cut = flat(node.text);
    const longer = full.find((text) => text.length > cut.length && text.startsWith(cut));
    if (longer === undefined) return node;
    changed = true;
    return { ...node, text: longer };
  });
  return changed ? { ...view, nodes } : view;
}
