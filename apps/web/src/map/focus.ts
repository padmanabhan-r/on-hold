// A menu-map tree keeps at most 160 characters of a menu's words (menu-map
// limits), so a long menu loses its last options there ("For domestic
// trave…", Air India call of 2 Dec 2026). The call itself heard the full
// words, so each step of its map shows every option heard: a menu's kept
// words are swapped for the call's full words that they begin.
import type { MapView } from '@on-hold/menu-map';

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
