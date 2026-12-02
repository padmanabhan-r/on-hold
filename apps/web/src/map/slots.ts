// Each menu's row on the map: the options its words name, in the menu's order,
// and then any key pressed from it that the words don't name, in key order (the
// words were cut short, or the key was wrong). Every option and every branch
// gets its own slot, so the box a key leads to never lands on an option's stub
// (Air India call of 2 Dec 2026: a 4 pressed at a menu read as "1 or 2" drew
// over both stubs).
import type { MapView } from '@on-hold/menu-map';
import { parseMenuOptions, type MenuOption } from '@on-hold/protocol';

export function menuSlots(text: string | null, pressed: readonly string[]): MenuOption[] {
  const options = text === null ? [] : parseMenuOptions(text);
  const named = new Set(options.map((option) => option.key));
  const extra = [...new Set(pressed)].filter((key) => !named.has(key)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return [...options, ...extra.map((key) => ({ key, label: '' }))];
}

// The slots of every menu in the view, by node id. A menu whose words name no
// option and from which no key was pressed has none.
export function viewSlots(view: MapView): Map<string, MenuOption[]> {
  const pressed = new Map<string, string[]>();
  for (const edge of view.edges) {
    if (edge.action.kind !== 'key') continue;
    pressed.set(edge.parentId, [...(pressed.get(edge.parentId) ?? []), edge.action.keys]);
  }
  return new Map(
    view.nodes.map((node) => [node.id, node.kind === 'prompt' ? menuSlots(node.text, pressed.get(node.id) ?? []) : []]),
  );
}
