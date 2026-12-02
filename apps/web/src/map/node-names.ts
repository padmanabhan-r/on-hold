// Short names for the map's nodes, drawn from the Map_View alone so a past
// call's map is named too. A menu is named by the option that led to it, an outcome
// in words. Drawing only: the full prompt stays in the Map_List and in each
// node's accessible name.
import { normalForm, type MapView, type MapViewNode } from '@on-hold/menu-map';
import { isVoiceAssistantPrompt, parseMenuOptions, type CallEvent } from '@on-hold/protocol';
import { OUTCOME_WORDS } from './words.ts';
const ARTICLE = /^(?:a|an|the|your|my|our)\s+/i;
// Words a clipped name must not end on, so it never stops mid-clause.
const DANGLING = new Set([
  'a', 'an', 'the', 'of', 'to', 'for', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'with', 'who', 'that', 'is', 'are', 'your', 'my', 'about',
]);
// Imperatives that start an option read as an action ("Pay a bill"), so
// "<label> queue" would read wrongly.
const ACTION = new Set([
  'report', 'pay', 'speak', 'talk', 'hear', 'check', 'cancel', 'leave', 'get', 'make', 'change', 'track', 'order', 'book',
  'renew', 'update', 'ask', 'request', 'find', 'start', 'stop', 'add', 'reset', 'close', 'open', 'return', 'schedule',
]);
const LABEL_WORDS = 5;
// A name fits one line of its box (map/grid-layout.ts): about 20 characters.
export const NAME_CHARS = 20;
const NOUN_PHRASE_WORDS = 3;
const FALLBACK_WORDS = 4;
// The first words of a text's first sentence, ended before a clause that
// would be cut: "Report a power cut or flickering lights" gives "Report a power cut".
export function clip(text: string, maxWords: number): string {
  const sentence = (text.split(/[.!?:]\s|[.!?:]$/)[0] ?? '').replace(/[,;]/g, ' ').trim();
  const words = sentence.split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  let kept = words.slice(0, maxWords);
  if (kept.length < words.length) {
    const cut = kept.findLastIndex((word) => word === 'or' || word === 'and');
    if (cut > 0) kept = kept.slice(0, cut);
    while (kept.length > 1 && DANGLING.has((kept.at(-1) ?? '').toLowerCase())) kept.pop();
  }
  const clipped = kept.join(' ');
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}
// An option's own words, without the menu's filler around them: "If you are a
// silver, gold, and platinum passenger" gives "silver, gold, and platinum",
// "inquiries related to our Maharaja Club program" gives "Maharaja Club", and
// "domestic travel inquiries or assistance" gives "domestic travel" (Air India
// call of 2 Dec 2026, whose stubs read "You are a first" and "Inquiries related").
const LEAD =
  /^(?:if\s+)?(?:you\s+are|you're|you\s+have|you\s+would\s+like|you\s+want|you\s+need)\s+(?:a|an|the|to)?\s*|^(?:for\s+)?(?:inquiries|enquiries|questions|help|information|info)\s+(?:related\s+to|regarding|about|on|with)\s+(?:our|your|the|a|an)?\s*|^(?:to\s+)?(?:inquire|enquire|ask|know|learn|hear)\s+(?:about|regarding|on)\s+(?:our|your|the|a|an)?\s*/i;
const TAIL =
  /(?:-related)?\s+(?:information|info)$|\s+(?:passengers?|members?|customers?|program(?:me)?|inquiries(?:\s+(?:or|and)\s+assistance)?|enquiries|assistance|services?)$/i;
export function optionWords(label: string): string {
  let words = label.trim();
  for (let i = 0; i < 2; i += 1) words = words.replace(LEAD, '').replace(TAIL, '').trim();
  return words === '' ? label.trim() : words;
}

// The short label drawn on an option not taken: whole words, at most
// `maxWords` and `maxChars`, never ending on a dangling word ("Report a power
// cut", not "Report a power cut or flickerin…"). Drawing only.
export function shortLabel(text: string, maxWords = 5, maxChars = NAME_CHARS): string {
  let label = clip(text, maxWords);
  while (label.length > maxChars && label.includes(' ')) {
    const words = label.split(' ');
    words.pop();
    while (words.length > 1 && DANGLING.has((words.at(-1) ?? '').toLowerCase())) words.pop();
    label = words.join(' ');
  }
  return label;
}

// A name that fits one line: whole words, no dangling end. Drawing only; the
// full text stays in the node's accessible name, its title and the Map_List.
function oneLine(name: string): string {
  return name.length <= NAME_CHARS ? name : shortLabel(name, LABEL_WORDS, NAME_CHARS) || name.slice(0, NAME_CHARS);
}

// "A refund" gives "Refund queue"; an action or a long label gives "Queue".
function queueName(label: string | null): string {
  if (label === null) return OUTCOME_WORDS.queue;
  const noun = label.replace(ARTICLE, '');
  const words = noun.split(/\s+/);
  if (words.length > NOUN_PHRASE_WORDS || ACTION.has((words[0] ?? '').toLowerCase())) return OUTCOME_WORDS.queue;
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} queue`;
}
// A choice of language only ("To continue in English, press 1").
const LANGUAGE = /\b(english|français|french|español|spanish)\b/i;

// The Planning_Model's names for this call's steps (step_labelled), by the
// step's text in normal form, the newest name for a text winning.
export function stepLabels(events: readonly CallEvent[]): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  for (const event of events) if (event.type === 'step_labelled') labels.set(normalForm(event.text), event.label);
  return labels;
}

export function nodeNames(view: MapView, labels: ReadonlyMap<string, string> = new Map()): Map<string, string> {
  const byId = new Map(view.nodes.map((node) => [node.id, node]));
  const edgeTo = new Map(view.edges.map((edge) => [edge.childId, edge]));
  // The label of the option on the edge into `node`, when its parent's text lists one.
  const optionLabel = (node: MapViewNode): string | null => {
    const edge = edgeTo.get(node.id);
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    if (edge?.action.kind !== 'key' || parent?.text == null) return null;
    const keys = edge.action.keys;
    const label = parseMenuOptions(parent.text).find((option) => option.key === keys)?.label;
    return label === undefined ? null : optionWords(label);
  };
  const names = new Map<string, string>();
  for (const node of view.nodes) {
    if (node.kind === 'start') {
      names.set(node.id, 'Call start');
    } else if (node.kind === 'outcome') {
      const label = optionLabel(node);
      names.set(node.id, node.outcome === 'queue' ? queueName(label) : OUTCOME_WORDS[node.outcome ?? 'unknown']);
    } else if (node.text !== null && isVoiceAssistantPrompt(node.text)) {
      names.set(node.id, 'Voice assistant');
    } else if (node.text !== null && LANGUAGE.test(node.text) && parseMenuOptions(node.text).every((o) => LANGUAGE.test(o.label))) {
      names.set(node.id, 'Language choice');
    } else if (node.text !== null && labels.has(normalForm(node.text))) {
      names.set(node.id, oneLine(labels.get(normalForm(node.text)) ?? 'Menu'));
    } else if (node.parentId !== null && byId.get(node.parentId)?.kind === 'start') {
      names.set(node.id, 'Main menu');
    } else {
      const label = optionLabel(node);
      const edge = edgeTo.get(node.id);
      const own = clip(node.text ?? '', FALLBACK_WORDS);
      let fallback = own === '' ? 'Menu' : own;
      if (edge?.action.kind === 'key') fallback = `Menu after ${edge.action.keys}`;
      names.set(node.id, oneLine(label === null ? fallback : clip(label, LABEL_WORDS)));
    }
  }
  return names;
}
