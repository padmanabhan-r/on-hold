// fast-check generators for menu-map (design.md, "Generators").
//
// Rules every generator here keeps (Req 17): no generated text holds more than
// 6 ASCII digits, so a shrunk counterexample written into a regression test
// can never look like a phone number to the Phone_Number_Check.
import fc from 'fast-check';
import {
  asciiDigitCount,
  blocksWholeWord,
  isApostrophe,
  isAsciiDigit,
  isAsciiLetters,
  isDeletableMark,
  isLetter,
  isLoneHighSurrogate,
  isLoneLowSurrogate,
  isPunctuation,
  isWhiteSpace,
} from './char-classes.ts';
import { digitItems } from './digit-sequence.ts';
import {
  CONTRACTIONS,
  FILLER_WORDS,
  FULL_FORMS,
  KEY_NAMES,
  LONGEST_CONTRACTION,
  LONGEST_TABLE_WORD,
  NUMBER_WORDS,
  TABLE_WORDS,
} from './reference-words.ts';

export const MAX_ASCII_DIGITS = 6;

// ---------------------------------------------------------------------------
// Shared helpers

// Replaces every ASCII digit after the sixth with `x`, one code point for one.
function capAsciiDigits(text: string): string {
  let seen = 0;
  return text.replace(/[0-9]/g, (digit) => {
    seen += 1;
    return seen > MAX_ASCII_DIGITS ? 'x' : digit;
  });
}

// Joins single code points into a text of exactly items.length code points:
// a lone low surrogate straight after a lone high one would pair with it, so
// it is replaced with U+FFFD.
function joinCodePoints(items: readonly string[]): string {
  const out: string[] = [];
  for (const item of items) {
    out.push(isLoneLowSurrogate(item) && isLoneHighSurrogate(out.at(-1)) ? '\ufffd' : item);
  }
  return capAsciiDigits(out.join(''));
}

function firstCodePoints(text: string, n: number): string {
  return Array.from(text).slice(0, n).join('');
}

// Every code point of category P except `*`, `#`, `'` and `’` (the marks
// variantArb may insert), and every White_Space code point, from the
// runtime's own Unicode data.
function scanCodePoints(): { readonly marks: readonly string[]; readonly whiteSpace: readonly string[] } {
  const marks: string[] = [];
  const whiteSpace: string[] = [];
  for (let cp = 0; cp <= 0x10ffff; cp += 1) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const c = String.fromCodePoint(cp);
    if (isDeletableMark(c)) marks.push(c);
    else if (isWhiteSpace(c)) whiteSpace.push(c);
  }
  return { marks, whiteSpace };
}
const SCANNED = scanCodePoints();
export const INSERTABLE_MARKS: readonly string[] = SCANNED.marks;
export const WHITE_SPACE_CODE_POINTS: readonly string[] = SCANNED.whiteSpace;

const COMMON_MARKS = [',', '.', '-', '!', '?', ':', ';', '(', ')', '"', '\u2026', '\u2013', '\u00bf', '\u3001', '\u3002'];

// A–Z case only; every other code point is left as it is.
type AsciiCase = { readonly mode: 'as-is' | 'lower' | 'upper' | 'title' | 'mixed'; readonly flips: readonly boolean[] };

const asciiCaseArb: fc.Arbitrary<AsciiCase> = fc.record({
  mode: fc.constantFrom('as-is', 'lower', 'upper', 'title', 'mixed'),
  flips: fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
});

function swapAsciiCase(c: string): string {
  return c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
}

function withAsciiCase(word: string, { mode, flips }: AsciiCase): string {
  let letterIndex = 0;
  return Array.from(word)
    .map((c) => {
      if (!/^[A-Za-z]$/.test(c)) return c;
      const index = letterIndex;
      letterIndex += 1;
      switch (mode) {
        case 'lower':
          return c.toLowerCase();
        case 'upper':
          return c.toUpperCase();
        case 'title':
          return index === 0 ? c.toUpperCase() : c.toLowerCase();
        case 'mixed':
          return flips[index % flips.length] === true ? swapAsciiCase(c) : c;
        default:
          return c;
      }
    })
    .join('');
}

// ---------------------------------------------------------------------------
// Text generators

// The small vocabulary of menuTextArb (design.md generator table).
export const MENU_WORDS: readonly string[] = [
  'press',
  'one',
  '1',
  'for',
  'sales',
  'star',
  '#',
  'pound',
  'hash',
  "you've",
  'you\u2019ve',
  "we're",
  'were',
  "company's",
  'um',
  'F\u00fcr',
  'dr\u00fccken',
  'caf\u00e9',
  '\u00c9CRIVEZ',
  '\u03a0\u03a1\u039f\u03a3\u039f\u03a7\u0397', // ΠΡΟΣΟΧΗ
  '\u03a0\u0391\u03a4\u0397\u03a3\u03a4\u0395', // ΠΑΤΗΣΤΕ
  '\u03a0\u03b1\u03c4\u03ae\u03c3\u03c4\u03b5', // Πατήστε
  '\u039f\u0394\u039f\u03a3', // ΟΔΟΣ
  '\u03bf\u03b4\u03bf\u03c2', // οδος, final sigma
  '\u03a3\u0391\u03a3', // ΣΑΣ
  '\u041d\u0410\u0416\u041c\u0418\u0422\u0415', // НАЖМИТЕ
  '\u054d\u0535\u0542\u0544\u0535\u0554', // ՍԵՂՄԵՔ
  '\u0130PTAL', // İPTAL
  '\u01c5', // ǅ, a titlecase digraph
  '\u{10414}\u{1042f}\u{10445}\u{1042f}\u{10449}\u{1042f}\u{1043b}', // Deseret, an astral cased script
  '\u65e5\u672c\u8a9e', // 日本語
];

// Separators between menu words: white space of several kinds and punctuation.
const SEPARATORS: readonly string[] = [
  ' ',
  ' ',
  ' ',
  '  ',
  '\t',
  '\n',
  '\r\n',
  '\u00a0',
  '\u2009',
  '\u3000',
  '\u2028',
  ', ',
  ',',
  '. ',
  '.',
  ' - ',
  '-',
  '! ',
  '? ',
  ': ',
  '; ',
  '\u2026 ',
  ' \u2013 ',
  ' (',
  ') ',
  '"',
  ' \u00bf',
];

const EDGES: readonly string[] = ['', '', '', ' ', '  ', '\t', '\n', '.', '!', '?', '\u3000'];

function menuTextFrom(words: readonly string[]): fc.Arbitrary<string> {
  const tokenArb = fc.tuple(fc.constantFrom(...words), asciiCaseArb, fc.constantFrom(...SEPARATORS));
  return fc
    .tuple(fc.constantFrom(...EDGES), fc.array(tokenArb, { minLength: 1, maxLength: 8 }), fc.constantFrom(...EDGES))
    .map(([lead, tokens, trail]) => {
      const body = tokens
        .map(([word, wordCase, separator], index) =>
          withAsciiCase(word, wordCase) + (index < tokens.length - 1 ? separator : ''),
        )
        .join('');
      return capAsciiDigits(lead + body + trail);
    });
}

// Prompts from the small vocabulary, joined by varied white space and
// punctuation, with random A–Z case.
export const menuTextArb: fc.Arbitrary<string> = menuTextFrom(MENU_WORDS);

// menuTextArb with digits, number words and key names added to the
// vocabulary (Property 8).
export const numberMenuTextArb: fc.Arbitrary<string> = menuTextFrom([
  ...MENU_WORDS,
  ...NUMBER_WORDS.keys(),
  ...NUMBER_WORDS.values(),
  ...KEY_NAMES.keys(),
  '*',
]);

// The special characters of anyTextArb, as listed in design.md.
export const SPECIAL_TEXTS: readonly string[] = [
  '"',
  '\\',
  '\n',
  '\r',
  '\t',
  '\u2028',
  '\u0000',
  '\u0001',
  "'",
  '\u2019',
  '\u00e9', // é
  'e\u0301', // e + combining acute
  '\u00df', // ß
  '\u03a3', // Σ
  '\u03c3', // σ
  '\u03c2', // ς
  '\u0391', // Α
  '\u0130', // İ
  '\u0414', // Д
  '\u{10400}', // 𐐀
  '\u65e5', // 日
  '\u{1f600}', // 😀
  '\ud800', // lone high surrogate
  '\udfff', // lone low surrogate
  '\u0661', // ١ Arabic-Indic one
  '\uff11', // １ fullwidth one
];

// The same characters, one code point each (`e` and U+0301 apart).
const SPECIAL_CODE_POINTS: readonly string[] = [...new Set(SPECIAL_TEXTS.flatMap((text) => Array.from(text)))];

const anyCodePointArb = fc.integer({ min: 0, max: 0x10ffff }).map((cp) => String.fromCodePoint(cp));

const codePointArb = fc.oneof(anyCodePointArb, fc.constantFrom(...SPECIAL_CODE_POINTS));

// 1 to 200 code points, each any code point or one of the special characters.
// `size: 'max'` lets lengths reach 200 (fast-check's default size stops near 10).
export const anyTextArb: fc.Arbitrary<string> = fc
  .array(fc.oneof(anyCodePointArb, fc.constantFrom(...SPECIAL_TEXTS)), { minLength: 1, maxLength: 200, size: 'max' })
  .map((items) => capAsciiDigits(firstCodePoints(items.join(''), 200)));

// Exactly 160 code points (Max_Text_Length) from the special characters.
export const maxTextArb: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...SPECIAL_CODE_POINTS), { minLength: 160, maxLength: 160 })
  .map(joinCodePoints);

// 161 to 400 code points, sometimes with more than 160 leading spaces.
export const longTextArb: fc.Arbitrary<string> = fc.oneof(
  fc.array(codePointArb, { minLength: 161, maxLength: 400, size: 'max' }).map(joinCodePoints),
  fc
    .tuple(fc.integer({ min: 161, max: 360 }), fc.array(codePointArb, { minLength: 1, maxLength: 40, size: 'max' }))
    .map(([spaces, rest]) => ' '.repeat(spaces) + joinCodePoints(rest)),
);

export const textArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 6, arbitrary: menuTextArb },
  { weight: 3, arbitrary: anyTextArb },
  { weight: 1, arbitrary: longTextArb },
);

// ---------------------------------------------------------------------------
// variantArb: a text the Normal_Form must judge the same as the given one
// (Req 3.2, 3.16 to 3.18, outside the exception in Req 3.2).

// The random choices inside one transform come from a small seeded generator
// (mulberry32), so a variant is a pure function of the text and a plan of
// plain values. fast-check then shrinks the text and the plan as ordinary
// values; with fc.gen or chain, shrinking a failure did not converge.
class Gen {
  #state: number;
  constructor(seed: number) {
    this.#state = seed >>> 0;
  }
  // A number in [0, 1).
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // A whole number in [min, max].
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
}

function chance(g: Gen): boolean {
  return g.next() < 0.5;
}

function pickFrom<T>(g: Gen, items: readonly T[]): T {
  const item = items[g.int(0, items.length - 1)];
  if (item === undefined) throw new Error('pickFrom needs at least one item');
  return item;
}

// A mark for transform 8, weighted 3 : 1 towards the common ones.
function pickMark(g: Gen): string {
  return pickFrom(g, g.int(0, 3) < 3 ? COMMON_MARKS : INSERTABLE_MARKS);
}

function letterRunEnd(cps: readonly string[], start: number): number {
  let end = start;
  while (end < cps.length && isLetter(cps[end])) end += 1;
  return end;
}

// Transform 1, number words and key names: a whole-word table word becomes its
// symbol (or the other key name for the same symbol), and a symbol with no
// letter, digit or apostrophe beside it becomes a word. Sites are found on
// the text as it stands, left to right, so each sees the changes before it.
function swapWholeWords(cps: readonly string[], g: Gen, words: ReadonlyMap<string, string>): string[] {
  const out = [...cps];
  const symbols = new Set(words.values());
  const wordsFor = (symbol: string): string[] => [...words].filter(([, s]) => s === symbol).map(([w]) => w);
  let i = 0;
  while (i < out.length) {
    const c = out[i];
    if (c !== undefined && symbols.has(c)) {
      if (!blocksWholeWord(out[i - 1]) && !blocksWholeWord(out[i + 1]) && chance(g)) {
        const word = pickFrom(g, wordsFor(c));
        out.splice(i, 1, ...word);
        i += word.length;
      } else {
        i += 1;
      }
      continue;
    }
    if (isLetter(c)) {
      const end = letterRunEnd(out, i);
      const run = out.slice(i, end).join('');
      const symbol = isAsciiLetters(run) ? words.get(run.toLowerCase()) : undefined;
      if (symbol !== undefined && !blocksWholeWord(out[i - 1]) && !blocksWholeWord(out[end])) {
        const options = [symbol, ...wordsFor(symbol).filter((w) => w !== run.toLowerCase())].filter(
          (option) => !isAsciiDigit(option) || asciiDigitCount(out.join('')) < MAX_ASCII_DIGITS,
        );
        if (options.length > 0 && chance(g)) {
          const replacement = Array.from(pickFrom(g, options));
          out.splice(i, end - i, ...replacement);
          i += replacement.length;
          continue;
        }
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return out;
}

// A neighbour that keeps a run of letters and apostrophes the same run after
// Normal_Form step 5: not a letter and not punctuation (which step 5 might
// delete, joining the run to its neighbour).
function hardBoundary(c: string | undefined): boolean {
  return !isLetter(c) && !isPunctuation(c);
}

function isWordCode(c: string | undefined): boolean {
  return isLetter(c) || isApostrophe(c);
}

function withApostrophe(short: string, g: Gen): string[] {
  return Array.from(chance(g) ? short : short.replaceAll("'", '\u2019'));
}

// Transform 1, contractions: a listed short form becomes its full form, and a
// full form (one word, or two words with white space between) becomes its
// short form. Only for runs of ASCII letters and apostrophes with a hard
// boundary on both sides.
function swapContractions(cps: readonly string[], g: Gen): string[] {
  const out = [...cps];
  let i = 0;
  while (i < out.length) {
    if (!isWordCode(out[i])) {
      i += 1;
      continue;
    }
    let end = i;
    while (end < out.length && isWordCode(out[end])) end += 1;
    const run = out.slice(i, end).join('');
    if (hardBoundary(out[i - 1]) && /^[A-Za-z'\u2019]+$/.test(run)) {
      const key = run.toLowerCase().replaceAll('\u2019', "'");
      const full = CONTRACTIONS.get(key);
      const single = FULL_FORMS.get(key);
      if (full !== undefined && hardBoundary(out[end])) {
        if (chance(g)) {
          out.splice(i, end - i, ...full);
          i += full.length;
          continue;
        }
      } else if (single !== undefined && hardBoundary(out[end])) {
        if (chance(g)) {
          const short = withApostrophe(single, g);
          out.splice(i, end - i, ...short);
          i += short.length;
          continue;
        }
      } else if (isAsciiLetters(run)) {
        let mid = end;
        while (mid < out.length && isWhiteSpace(out[mid])) mid += 1;
        let end2 = mid;
        while (end2 < out.length && isWordCode(out[end2])) end2 += 1;
        const run2 = out.slice(mid, end2).join('');
        const pair = mid > end && isAsciiLetters(run2) ? FULL_FORMS.get(`${key} ${run2.toLowerCase()}`) : undefined;
        if (pair !== undefined && hardBoundary(out[end2]) && chance(g)) {
          const short = withApostrophe(pair, g);
          out.splice(i, end2 - i, ...short);
          i += short.length;
          continue;
        }
      }
    }
    i = end;
  }
  return out;
}

// Transform 2: A–Z case changes.
function changeAsciiCase(cps: readonly string[], g: Gen): string[] {
  const mode = pickFrom(g, ['lower', 'upper', 'mixed'] as const);
  const flips = Array.from(cps, () => chance(g));
  return cps.map((c, index) => {
    if (!/^[A-Za-z]$/.test(c)) return c;
    if (mode === 'lower') return c.toLowerCase();
    if (mode === 'upper') return c.toUpperCase();
    return flips[index] === true ? swapAsciiCase(c) : c;
  });
}

function whiteSpaceRun(g: Gen): string[] {
  const length = g.int(1, 3);
  return Array.from({ length }, () => pickFrom(g, WHITE_SPACE_CODE_POINTS));
}

// Transform 3: white space changed where there is already white space (at
// least one code point kept between other code points), and added or removed
// at the ends.
function changeWhiteSpace(cps: readonly string[], g: Gen): string[] {
  const out: string[] = [];
  if (!isWhiteSpace(cps[0]) && chance(g)) out.push(...whiteSpaceRun(g));
  let i = 0;
  while (i < cps.length) {
    const c = cps[i];
    if (c === undefined || !isWhiteSpace(c)) {
      if (c !== undefined) out.push(c);
      i += 1;
      continue;
    }
    let end = i;
    while (end < cps.length && isWhiteSpace(cps[end])) end += 1;
    const atAnEnd = i === 0 || end === cps.length;
    const choice = pickFrom(g, atAnEnd ? (['keep', 'change', 'remove'] as const) : (['keep', 'change'] as const));
    if (choice === 'keep') out.push(...cps.slice(i, end));
    if (choice === 'change') out.push(...whiteSpaceRun(g));
    i = end;
  }
  if (!isWhiteSpace(cps.at(-1)) && chance(g)) out.push(...whiteSpaceRun(g));
  return out;
}

// Transform 4: NFC or NFD.
function renormalise(cps: readonly string[], g: Gen): string[] {
  return Array.from(cps.join('').normalize(pickFrom(g, ['NFC', 'NFD'] as const)));
}

// Transform 5: filler tokens added, with white space on both sides: at the
// start, at the end, or after a white-space code point.
function addFillers(cps: readonly string[], g: Gen): string[] {
  const out = [...cps];
  const count = g.int(1, 2);
  for (let k = 0; k < count; k += 1) {
    const filler = Array.from(
      withAsciiCase(pickFrom(g, FILLER_WORDS), { mode: pickFrom(g, ['as-is', 'upper', 'title'] as const), flips: [] }),
    );
    const afterSpaces = out.flatMap((c, index) => (isWhiteSpace(c) ? [index + 1] : []));
    const place = pickFrom(g, ['start', 'end', ...afterSpaces] as const);
    if (place === 'start') out.unshift(...filler, ' ');
    else if (place === 'end') out.push(' ', ...filler);
    else out.splice(place, 0, ...filler, ' ');
  }
  return out;
}

// Transform 6: `’` and `'` swapped.
function swapApostropheKinds(cps: readonly string[], g: Gen): string[] {
  return cps.map((c) => (isApostrophe(c) && chance(g) ? (c === "'" ? '\u2019' : "'") : c));
}

// What Normal_Form step 6 looks up for a run of letters, apostrophes and
// deletable marks: lower case, one apostrophe, marks deleted, leading and
// trailing apostrophes stripped.
function contractionKey(segment: readonly string[]): string {
  return segment
    .filter((c) => !isDeletableMark(c))
    .join('')
    .toLowerCase()
    .replaceAll('\u2019', "'")
    .replace(/^'+|'+$/g, '');
}

// Places for transform 7: between two letters, inside a run of letters,
// apostrophes and deletable marks (one run for Normal_Form step 6 once the
// marks are gone) that holds no table word as a run of letters, is not a
// listed contraction, and does not become one with the apostrophe.
function apostrophePlaces(cps: readonly string[]): number[] {
  const inSegment = (c: string | undefined): boolean => isWordCode(c) || isDeletableMark(c);
  const places: number[] = [];
  let i = 0;
  while (i < cps.length) {
    if (!inSegment(cps[i])) {
      i += 1;
      continue;
    }
    let end = i;
    while (end < cps.length && inSegment(cps[end])) end += 1;
    const segment = cps.slice(i, end);
    const letterCount = segment.filter((c) => isLetter(c)).length;
    const mayBeContraction = letterCount <= LONGEST_CONTRACTION;
    let holdsTableWord = false;
    for (let s = 0; s < segment.length && !holdsTableWord; s += 1) {
      if (!isLetter(segment[s]) || isLetter(segment[s - 1])) continue;
      const e = letterRunEnd(segment, s);
      const run = segment.slice(s, e).join('');
      holdsTableWord = e - s <= LONGEST_TABLE_WORD && isAsciiLetters(run) && TABLE_WORDS.has(run.toLowerCase());
    }
    if (!holdsTableWord && !(mayBeContraction && CONTRACTIONS.has(contractionKey(segment)))) {
      for (let j = 1; j < segment.length; j += 1) {
        if (!isLetter(segment[j - 1]) || !isLetter(segment[j])) continue;
        const withMark = [...segment.slice(0, j), "'", ...segment.slice(j)];
        if (mayBeContraction && CONTRACTIONS.has(contractionKey(withMark))) continue;
        places.push(i + j);
      }
    }
    i = end;
  }
  return places;
}

// Transform 7: apostrophes inserted inside words.
function insertApostrophes(cps: readonly string[], g: Gen): string[] {
  const out = [...cps];
  const count = g.int(1, 2);
  for (let k = 0; k < count; k += 1) {
    const places = apostrophePlaces(out);
    if (places.length === 0) break;
    out.splice(pickFrom(g, places), 0, pickFrom(g, ["'", '\u2019']));
  }
  return out;
}

// Places for transform 8 (design.md, "How variantArb places punctuation"):
// 0 to n, except where the run of letters before the mark, after it, or the
// run it splits is all ASCII letters and, lower-cased, a table word.
export function markPlaces(cps: readonly string[]): number[] {
  const n = cps.length;
  const letter = cps.map((c) => isLetter(c));
  const runStart: number[] = [];
  for (let k = 0; k < n; k += 1) runStart.push(letter[k] === true && k > 0 && letter[k - 1] === true ? runStart[k - 1]! : k);
  const runEnd: number[] = new Array<number>(n).fill(0);
  for (let k = n - 1; k >= 0; k -= 1) runEnd[k] = letter[k] === true && letter[k + 1] === true ? runEnd[k + 1]! : k + 1;
  const isTableRun = (start: number, end: number): boolean => {
    if (end - start > LONGEST_TABLE_WORD) return false;
    const run = cps.slice(start, end).join('');
    return isAsciiLetters(run) && TABLE_WORDS.has(run.toLowerCase());
  };
  const places: number[] = [];
  for (let i = 0; i <= n; i += 1) {
    const letterBefore = i > 0 && letter[i - 1] === true;
    const letterAfter = i < n && letter[i] === true;
    if (letterBefore && isTableRun(runStart[i - 1]!, i)) continue; // before
    if (letterAfter && isTableRun(i, runEnd[i]!)) continue; // after
    if (letterBefore && letterAfter && isTableRun(runStart[i - 1]!, runEnd[i]!)) continue; // split
    places.push(i);
  }
  return places;
}

// Transform 8, last: 1 to 3 punctuation marks, each placed against the text as
// it stands after the insertions before it. With every place excluded, no
// mark is inserted.
function insertMarks(cps: readonly string[], g: Gen): string[] {
  const out = [...cps];
  const count = g.int(1, 3);
  for (let k = 0; k < count; k += 1) {
    const places = markPlaces(out);
    if (places.length === 0) break;
    out.splice(pickFrom(g, places), 0, pickMark(g));
  }
  return out;
}

// The transforms in design.md's order.
const TRANSFORMS: readonly ((cps: readonly string[], g: Gen) => string[])[] = [
  (cps, g) => swapWholeWords(cps, g, NUMBER_WORDS),
  (cps, g) => swapWholeWords(cps, g, KEY_NAMES),
  swapContractions,
  changeAsciiCase,
  changeWhiteSpace,
  renormalise,
  addFillers,
  swapApostropheKinds,
  insertApostrophes,
  insertMarks,
];

// For each transform: whether it runs, and the seed of its choices.
export type VariantPlan = readonly (readonly [boolean, number])[];

export const variantPlanArb: fc.Arbitrary<VariantPlan> = fc.array(fc.tuple(fc.boolean(), fc.nat()), {
  minLength: TRANSFORMS.length,
  maxLength: TRANSFORMS.length,
});

// `text` with the transforms the plan turns on, in order.
export function applyVariant(text: string, plan: VariantPlan): string {
  let cps = Array.from(text);
  TRANSFORMS.forEach((transform, index) => {
    const [on, seed] = plan[index] ?? [false, 0];
    if (on) cps = transform(cps, new Gen(seed));
  });
  return cps.join('');
}

// A variant of `text` that differs only in what Req 3.2 and 3.16 to 3.18
// allow, outside the exception in Req 3.2.
export function variantArb(text: string): fc.Arbitrary<string> {
  return variantPlanArb.map((plan) => applyVariant(text, plan));
}

// (a, a variant of a), built without chain so that both parts shrink.
export function withVariantArb(base: fc.Arbitrary<string>): fc.Arbitrary<readonly [string, string]> {
  return fc.tuple(base, variantPlanArb).map(([a, plan]) => [a, applyVariant(a, plan)] as const);
}

// ---------------------------------------------------------------------------
// Digit edits for Property 8: a text with one digit or whole-word number word
// added, removed, swapped (for another digit, or with another item) or moved.
// An edit never takes the text above 6 ASCII digits.

function newDigitItem(g: Gen, cps: readonly string[], avoid?: string): string[] {
  const digits = [...NUMBER_WORDS.values()].filter((d) => d !== avoid);
  const digit = pickFrom(g, digits);
  if (asciiDigitCount(cps.join('')) < MAX_ASCII_DIGITS && chance(g)) return [digit];
  const word = [...NUMBER_WORDS].find(([, d]) => d === digit)?.[0] ?? 'zero';
  const wordCase = { mode: pickFrom(g, ['as-is', 'upper', 'title'] as const), flips: [] };
  return [' ', ...withAsciiCase(word, wordCase), ' '];
}

function insertAt(cps: readonly string[], at: number, item: readonly string[]): string[] {
  return [...cps.slice(0, at), ...item, ...cps.slice(at)];
}

function editDigits(text: string, g: Gen): string {
  const cps = Array.from(text);
  const items = digitItems(cps);
  const exchangeable = items.flatMap((x, i) => items.slice(i + 1).flatMap((y) => (x.digit === y.digit ? [] : [[x, y] as const])));
  const kinds = items.length === 0 ? (['add'] as const) : exchangeable.length === 0 ? (['add', 'remove', 'replace', 'move'] as const) : (['add', 'remove', 'replace', 'move', 'exchange'] as const);
  const kind = pickFrom<string>(g, kinds);
  if (kind === 'add') {
    return insertAt(cps, g.int(0, cps.length), newDigitItem(g, cps)).join('');
  }
  if (kind === 'exchange') {
    const [x, y] = pickFrom(g, exchangeable);
    return [
      ...cps.slice(0, x.start),
      ...cps.slice(y.start, y.end),
      ...cps.slice(x.end, y.start),
      ...cps.slice(x.start, x.end),
      ...cps.slice(y.end),
    ].join('');
  }
  const item = pickFrom(g, items);
  const rest = [...cps.slice(0, item.start), ...cps.slice(item.end)];
  if (kind === 'remove') return rest.join('');
  if (kind === 'replace') return insertAt(rest, item.start, newDigitItem(g, rest, item.digit)).join('');
  // move
  const moved = cps.slice(item.start, item.end);
  const piece = moved.length === 1 ? moved : [' ', ...moved, ' '];
  return insertAt(rest, g.int(0, rest.length), piece).join('');
}

// (a, a with one digit edit).
export function withDigitEditArb(base: fc.Arbitrary<string>): fc.Arbitrary<readonly [string, string]> {
  return fc.tuple(base, fc.nat()).map(([a, seed]) => [a, editDigits(a, new Gen(seed))] as const);
}
