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
