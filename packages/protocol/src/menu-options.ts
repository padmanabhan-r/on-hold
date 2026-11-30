// Reads the key options a menu prompt offers ("For billing, press 2."). Pure.
// It answers [] whenever it is not sure, so a caller never draws a guess.
export interface MenuOption {
  readonly key: string;
  readonly label: string;
}

const KEY_WORDS: Readonly<Record<string, string>> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  star: '*',
  asterisk: '*',
  hash: '#',
  pound: '#',
};
const KEY = '((?:the\\s+)?(?:\\d|[a-z]+)(?:\\s+(?:key|button))?)';
// "For X, press N" (also "To X" and "If X").
const LEAD_FORM = new RegExp(`^(?:for|to|if)\\s+(.+?),?\\s+(?:then\\s+)?(?:please\\s+)?press\\s+${KEY}$`, 'i');
// "Press N for X" (also "to X").
const TRAIL_FORM = new RegExp(`^(?:please\\s+)?press\\s+${KEY}\\s+(?:for|to)\\s+(.+)$`, 'i');
const BARE_PRESS = /\bpress\b/i;
const CLAUSE_BREAK = /,?\s+(?:or|and)\s+(?=(?:for|to|if|press)\b)/i;

function keyOf(raw: string): string | null {
  const word = raw
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\s+(?:key|button)$/, '');
  if (/^\d$/.test(word)) return word;
  return KEY_WORDS[word] ?? null;
}

function labelOf(raw: string): string | null {
  const text = raw.trim().replace(/[\s.,;:!?]+$/, '').replace(/\s+/g, ' ');
  // A label that holds a digit or "press" is two options run together.
  if (text === '' || /\d|\bpress\b/i.test(text)) return null;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function clauseOption(clause: string): MenuOption | null {
  const text = clause.trim().replace(/^(?:or|and)\s+/i, '');
  let keyText: string;
  let labelText: string;
  const lead = LEAD_FORM.exec(text);
  const trail = TRAIL_FORM.exec(text);
  if (lead?.[1] !== undefined && lead[2] !== undefined) [labelText, keyText] = [lead[1], lead[2]];
  else if (trail?.[1] !== undefined && trail[2] !== undefined) [keyText, labelText] = [trail[1], trail[2]];
  else return null;
  const key = keyOf(keyText);
  const label = labelOf(labelText);
  return key === null || label === null ? null : { key, label };
}

export function parseMenuOptions(text: string): { key: string; label: string }[] {
  const found: { key: string; label: string }[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const body = sentence.trim().replace(/[.!?]+$/, '');
    if (!BARE_PRESS.test(body)) continue; // an introduction, or a "say" option
    for (const clause of body.split(CLAUSE_BREAK)) {
      const option = clauseOption(clause);
      if (option === null) return [];
      const same = found.find((other) => other.key === option.key);
      if (same === undefined) found.push(option);
      else if (same.label !== option.label) return [];
    }
  }
  return found;
}
