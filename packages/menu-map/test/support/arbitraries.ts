// fast-check generators for menu-map (design.md, "Generators").
//
// Rules every generator here keeps (Req 17): no generated text holds more than
// 6 ASCII digits, so a shrunk counterexample written into a regression test
// can never look like a phone number to the Phone_Number_Check.
import fc from 'fast-check';
import { MAX_TEXT_LENGTH } from '../../src/index.ts';
import type { Action, CallPath, HeardItem, OutcomeKind, PathStep } from '../../src/index.ts';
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

// ---------------------------------------------------------------------------
// Value generators (design.md generator table). Company_Ids are kebab-case and
// start with a letter (Req 17.10). Key_Actions hold 1 to 6 keys (Req 17.11).
// No text or id holds more than 6 ASCII digits.

const LOWER_LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const ID_CHARS = `${LOWER_LETTERS}0123456789`;
const lowerLetterArb = fc.constantFrom(...LOWER_LETTERS);
const idCharArb = fc.constantFrom(...ID_CHARS);

// 1 to 4 segments of [a-z0-9]{1,8} joined by `-`, first character a letter.
// Digits after the sixth become `x`.
export const companyIdArb: fc.Arbitrary<string> = fc
  .tuple(
    lowerLetterArb,
    fc.string({ unit: idCharArb, maxLength: 7 }),
    fc.array(fc.string({ unit: idCharArb, minLength: 1, maxLength: 8 }), { maxLength: 3 }),
  )
  .map(([first, rest, segments]) => capAsciiDigits([first + rest, ...segments].join('-')));

// Kebab-case ids of exactly 160 characters (Max_Text_Length): no `--`, no
// trailing `-`.
export const maxCompanyIdArb: fc.Arbitrary<string> = fc
  .tuple(lowerLetterArb, fc.array(fc.constantFrom(...ID_CHARS, '-'), { minLength: 159, maxLength: 159 }))
  .map(([first, rest]) => {
    const chars = [first];
    for (const c of rest) chars.push(c === '-' && chars.at(-1) === '-' ? 'a' : c);
    if (chars.at(-1) === '-') chars[chars.length - 1] = 'z';
    return capAsciiDigits(chars.join(''));
  });

export const MAX_TIME = Number.MAX_SAFE_INTEGER;

// Whole numbers: small, 0, 2^53 − 1 and the full range.
export const timeArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 2_000_000 }),
  fc.constant(0),
  fc.constant(MAX_TIME),
  fc.maxSafeNat(),
);

// Gaps before a step's Action and before its Heard_Item; 0 often, so equal
// Time_Values come up (Req 2.12).
export type TimeGaps = readonly [toAction: number, toHeard: number];
const gapArb = fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 5_000 }));
export const timeGapsArb: fc.Arbitrary<TimeGaps> = fc.tuple(gapArb, gapArb);

export interface StepTimes {
  readonly at: number;
  readonly heardAt: number;
}

// `count` step times from a start and the gaps (cycled): each `at` no earlier
// than the previous `heardAt`, each `heardAt` no earlier than its `at`. A time
// past 2^53 − 1 is held there, which keeps the order.
export function timesFrom(start: number, gaps: readonly TimeGaps[], count: number): StepTimes[] {
  const times: StepTimes[] = [];
  let t = Math.min(start, MAX_TIME);
  for (let i = 0; i < count; i += 1) {
    const [toAction, toHeard] = gaps[i % Math.max(1, gaps.length)] ?? [0, 0];
    const at = Math.min(t + toAction, MAX_TIME);
    const heardAt = Math.min(at + toHeard, MAX_TIME);
    times.push({ at, heardAt });
    t = heardAt;
  }
  return times;
}

// n step times in order, gaps of 0 included.
export function timelineArb(n: number): fc.Arbitrary<StepTimes[]> {
  return fc
    .tuple(timeArb, fc.array(timeGapsArb, { minLength: n, maxLength: n }))
    .map(([start, gaps]) => timesFrom(start, gaps, n));
}

// Doubles in [0, 1], plus 0, 1, 0.5 and -0.
export const confidenceArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1, 0.5, -0),
);

// A text that is empty after trim() would be a Path_Error (Req 2.9); the
// generators that promise valid paths put `fallback` in its place.
export function nonBlank(text: string, fallback: string): string {
  return text.trim() === '' ? fallback : text;
}

export const LABEL_WORDS: readonly string[] = ['refunds', 'billing', 'sales', 'agent', 'accounts'];

// A label as the call engine might send it: `refunds`, ` Refunds `, `REFUNDS`.
export function styledLabel(word: string, mode: AsciiCase['mode'], pad: string): string {
  return pad + withAsciiCase(word, { mode, flips: [] }) + pad;
}
export const labelCaseArb = fc.constantFrom('as-is', 'upper', 'title');
export const labelPadArb = fc.constantFrom('', '', ' ', '  ', '\t');

export const labelWordArb: fc.Arbitrary<string> = fc
  .tuple(fc.constantFrom(...LABEL_WORDS), labelCaseArb, labelPadArb)
  .map(([word, mode, pad]) => styledLabel(word, mode, pad));

// Label words with case and spaces; sometimes anyTextArb or longTextArb.
export const labelArb: fc.Arbitrary<string> = fc
  .oneof(
    { weight: 6, arbitrary: labelWordArb },
    { weight: 1, arbitrary: anyTextArb },
    { weight: 1, arbitrary: longTextArb },
  )
  .map((label) => nonBlank(label, 'agent'));

// A valid Goal_Label for the Route_Finder (Req 6.9): labelArb, kept when it
// is 1 to Max_Text_Length code points after trim().
export const goalLabelArb: fc.Arbitrary<string> = labelArb.filter((label) => {
  const length = Array.from(label.trim()).length;
  return length >= 1 && length <= MAX_TEXT_LENGTH;
});

export type KeyAction = Extract<Action, { readonly kind: 'key' }>;
const KEY_CHARS = '0123456789*#';
const keyCharArb = fc.constantFrom(...KEY_CHARS);

// 1 to 6 keys from 0–9, * and #, weighted towards single keys.
export const keyActionArb: fc.Arbitrary<KeyAction> = fc
  .oneof(
    { weight: 3, arbitrary: keyCharArb },
    { weight: 1, arbitrary: fc.string({ unit: keyCharArb, minLength: 2, maxLength: 6 }) },
  )
  .map((keys): KeyAction => ({ kind: 'key', keys }));

const PHRASES: readonly string[] = ['I need a refund', 'agent', 'billing', 'speak to someone', 'yes please'];

// Short spoken answers and their variantArb forms.
export const phraseArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(...PHRASES),
  withVariantArb(fc.constantFrom(...PHRASES)).map(([, variant]) => variant),
);

// A key, speech or wait Action: every Action kind allowed after step 0.
export const actionArb: fc.Arbitrary<Action> = fc.oneof(
  { weight: 3, arbitrary: keyActionArb },
  { weight: 1, arbitrary: phraseArb.map((phrase): Action => ({ kind: 'speech', phrase })) },
  { weight: 1, arbitrary: fc.constant<Action>({ kind: 'wait' }) },
);

// What was heard, without its time.
export type HeardContent =
  | { readonly kind: 'prompt'; readonly text: string }
  | { readonly kind: 'outcome'; readonly outcome: 'message'; readonly text: string }
  | { readonly kind: 'outcome'; readonly outcome: Exclude<OutcomeKind, 'message'> };

export interface HeardPlan {
  readonly content: HeardContent;
  readonly confidence: number;
  readonly labels: readonly string[];
}

export const OUTCOME_KINDS: readonly OutcomeKind[] = ['queue', 'person', 'message', 'cut_off', 'unknown'];

export function promptContent(text: string): HeardContent {
  return { kind: 'prompt', text: nonBlank(text, 'press one') };
}

export function outcomeContent(outcome: OutcomeKind, text: string): HeardContent {
  return outcome === 'message'
    ? { kind: 'outcome', outcome, text: nonBlank(text, 'please call back') }
    : { kind: 'outcome', outcome };
}

export const promptContentArb: fc.Arbitrary<HeardContent> = textArb.map(promptContent);

// Each of the five Outcome_Kinds equally often; `message` with textArb text.
export const outcomeContentArb: fc.Arbitrary<HeardContent> = fc
  .tuple(fc.constantFrom(...OUTCOME_KINDS), textArb)
  .map(([outcome, text]) => outcomeContent(outcome, text));

function heardPlanFrom(content: fc.Arbitrary<HeardContent>): fc.Arbitrary<HeardPlan> {
  return fc.record({ content, confidence: confidenceArb, labels: fc.array(labelArb, { maxLength: 3 }) });
}
export const promptPlanArb: fc.Arbitrary<HeardPlan> = heardPlanFrom(promptContentArb);
export const outcomePlanArb: fc.Arbitrary<HeardPlan> = heardPlanFrom(outcomeContentArb);
export const heardPlanArb: fc.Arbitrary<HeardPlan> = fc.oneof(promptPlanArb, outcomePlanArb);

export function toHeard(plan: HeardPlan, heardAt: number): HeardItem {
  const { content, confidence, labels } = plan;
  const base = { heardAt, confidence, goalLabels: labels };
  if (content.kind === 'prompt') return { ...base, kind: 'prompt', text: content.text };
  if (content.outcome === 'message') return { ...base, kind: 'outcome', outcome: 'message', text: content.text };
  return { ...base, kind: 'outcome', outcome: content.outcome };
}

// A prompt (textArb), or an outcome of each of the five kinds, with
// confidenceArb, 0 to 3 labelArb labels and a timeArb time.
export const heardArb: fc.Arbitrary<HeardItem> = fc
  .tuple(heardPlanArb, timeArb)
  .map(([plan, heardAt]) => toHeard(plan, heardAt));

// ---------------------------------------------------------------------------
// Path generators

export interface StepSpec {
  readonly action: Action;
  readonly heard: HeardPlan;
}

export const CONNECT: Action = Object.freeze({ kind: 'connect' });

// A Call_Path from step specs, timed from `start` with the gaps (cycled).
export function buildPath(
  companyId: string,
  start: number,
  specs: readonly StepSpec[],
  gaps: readonly TimeGaps[],
): CallPath {
  const times = timesFrom(start, gaps, specs.length);
  const steps = specs.map((spec, i): PathStep => {
    const { at, heardAt } = times[i] ?? { at: 0, heardAt: 0 };
    return { action: spec.action, at, heard: toHeard(spec.heard, heardAt) };
  });
  return { companyId, steps };
}

// The same path for another Company_Id, such as the tree's it is merged into.
export function onCompany(path: CallPath, companyId: string): CallPath {
  return { ...path, companyId };
}

// A Valid_Call_Path: step 0 connect, then 0 to 13 steps of actionArb (so some
// are deeper than Max_Depth). Every Heard_Item is a prompt except perhaps the
// last, which may be an outcome.
export const validPathArb: fc.Arbitrary<CallPath> = fc
  .record({
    companyId: companyIdArb,
    start: timeArb,
    first: promptPlanArb,
    rest: fc.array(fc.tuple(actionArb, promptPlanArb), { maxLength: 13, size: 'max' }),
    end: fc.option(outcomeContentArb),
    gaps: fc.array(timeGapsArb, { minLength: 1, maxLength: 4 }),
  })
  .map(({ companyId, start, first, rest, end, gaps }) => {
    const specs: StepSpec[] = [{ action: CONNECT, heard: first }, ...rest.map(([action, heard]) => ({ action, heard }))];
    const last = specs.at(-1);
    if (end !== null && last !== undefined) {
      specs[specs.length - 1] = { ...last, heard: { ...last.heard, content: end } };
    }
    return buildPath(companyId, start, specs, gaps);
  });

// brokenPathArb: a valid path with 1 to 3 faults (Req 2.5 to 2.12). A fault
// that needs more steps than the path has adds plain steps first.
const FAULTS = [
  'no_steps',
  'connect_missing',
  'connect_repeated',
  'outcome_before_end',
  'bad_keys',
  'blank_text',
  'bad_confidence',
  'bad_time',
  'heard_before_action',
  'step_before_previous_heard',
] as const;

interface FaultPlan {
  readonly fault: (typeof FAULTS)[number];
  readonly where: number;
  readonly pick: number;
}

const faultPlanArb: fc.Arbitrary<FaultPlan> = fc.record({
  fault: fc.constantFrom(...FAULTS),
  where: fc.nat(),
  pick: fc.nat(),
});

const BAD_KEYS: readonly string[] = ['', 'a', ' ', '1 2'];
// String.prototype.trim keeps U+0085, so a text of it alone is not empty
// under Req 2.9: a near miss, which the oracles of Properties 3 and 36 judge.
const BLANK_TEXTS: readonly string[] = [' ', '\u3000', '\u0085', '\u2028'];
const BAD_CONFIDENCES: readonly number[] = [Number.NaN, -0.01, 1.01, Number.POSITIVE_INFINITY];
const BAD_TIMES: readonly number[] = [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53];
const NOT_CONNECT: readonly Action[] = [{ kind: 'wait' }, { kind: 'key', keys: '1' }, { kind: 'speech', phrase: 'agent' }];

export function pickOf<T>(items: readonly T[], n: number): T {
  const item = items[n % items.length];
  if (item === undefined) throw new Error('pickOf needs at least one item');
  return item;
}

function withStepCount(steps: PathStep[], count: number): void {
  while (steps.length < count) {
    const t = steps.at(-1)?.heard.heardAt ?? 0;
    steps.push({
      action: { kind: 'wait' },
      at: t,
      heard: { kind: 'prompt', text: 'press one', heardAt: t, confidence: 0.5, goalLabels: [] },
    });
  }
}

function update(steps: PathStep[], i: number, change: (step: PathStep) => PathStep): void {
  const step = steps[i];
  if (step !== undefined) steps[i] = change(step);
}

function asOutcome(heard: HeardItem, outcome: OutcomeKind): HeardItem {
  const { heardAt, confidence, goalLabels } = heard;
  const text = heard.kind === 'prompt' || heard.outcome === 'message' ? heard.text : 'please call back';
  return toHeard({ content: outcomeContent(outcome, text), confidence, labels: goalLabels }, heardAt);
}

function withBlankText(step: PathStep, blank: string, pick: number): PathStep {
  const { action, heard } = step;
  const targets: ('text' | 'phrase' | 'label')[] = ['label'];
  if (heard.kind === 'prompt' || heard.outcome === 'message') targets.push('text');
  if (action.kind === 'speech') targets.push('phrase');
  const target = pickOf(targets, pick);
  if (target === 'phrase') return { ...step, action: { kind: 'speech', phrase: blank } };
  if (target === 'text') {
    if (heard.kind === 'prompt') return { ...step, heard: { ...heard, text: blank } };
    if (heard.outcome === 'message') return { ...step, heard: { ...heard, text: blank } };
  }
  return { ...step, heard: { ...heard, goalLabels: [...heard.goalLabels, blank] } };
}

function applyFault(steps: PathStep[], { fault, where, pick }: FaultPlan): void {
  const later = (): number => 1 + (where % (steps.length - 1)); // an index from 1, with 2 or more steps
  switch (fault) {
    case 'no_steps':
      steps.length = 0;
      return;
    case 'connect_missing':
      withStepCount(steps, 1);
      update(steps, 0, (s) => ({ ...s, action: pickOf(NOT_CONNECT, pick) }));
      return;
    case 'connect_repeated':
      withStepCount(steps, 2);
      update(steps, later(), (s) => ({ ...s, action: CONNECT }));
      return;
    case 'outcome_before_end':
      withStepCount(steps, 2);
      update(steps, where % (steps.length - 1), (s) => ({ ...s, heard: asOutcome(s.heard, pickOf(OUTCOME_KINDS, pick)) }));
      return;
    case 'bad_keys':
      withStepCount(steps, 2);
      update(steps, later(), (s) => ({ ...s, action: { kind: 'key', keys: pickOf(BAD_KEYS, pick) } }));
      return;
    case 'blank_text':
      withStepCount(steps, 1);
      update(steps, where % steps.length, (s) => withBlankText(s, pickOf(BLANK_TEXTS, pick), pick >>> 2));
      return;
    case 'bad_confidence':
      withStepCount(steps, 1);
      update(steps, where % steps.length, (s) => ({ ...s, heard: { ...s.heard, confidence: pickOf(BAD_CONFIDENCES, pick) } }));
      return;
    case 'bad_time': {
      withStepCount(steps, 1);
      const bad = pickOf(BAD_TIMES, pick >>> 1);
      update(steps, where % steps.length, (s) =>
        pick % 2 === 0 ? { ...s, at: bad } : { ...s, heard: { ...s.heard, heardAt: bad } },
      );
      return;
    }
    case 'heard_before_action':
      withStepCount(steps, 1);
      update(steps, where % steps.length, (s) =>
        s.at >= 1 ? { ...s, heard: { ...s.heard, heardAt: s.at - 1 } } : { ...s, at: s.heard.heardAt + 1 },
      );
      return;
    case 'step_before_previous_heard': {
      withStepCount(steps, 2);
      const i = later();
      const previous = steps[i - 1];
      if (previous === undefined) return;
      if (previous.heard.heardAt >= 1) {
        update(steps, i, (s) => ({ ...s, at: previous.heard.heardAt - 1 }));
      } else {
        update(steps, i - 1, (s) => ({ ...s, heard: { ...s.heard, heardAt: (steps[i]?.at ?? 0) + 1 } }));
      }
      return;
    }
  }
}

// A valid path with 1 to 3 faults: no steps, connect missing or repeated,
// outcome before the end, bad keys, white-space-only text, bad Confidence,
// bad time, heard before action, step before the previous heard time.
export const brokenPathArb: fc.Arbitrary<CallPath> = fc
  .tuple(validPathArb, fc.array(faultPlanArb, { minLength: 1, maxLength: 3 }))
  .map(([path, faults]) => {
    const steps = [...path.steps];
    for (const fault of faults) applyFault(steps, fault);
    return { companyId: path.companyId, steps };
  });

// The first n steps of a path (a Path_Prefix for n of at least 1).
export function prefixOf(path: CallPath, n: number): CallPath {
  return { ...path, steps: path.steps.slice(0, n) };
}

// A Path_Prefix of `path`: the first n steps, n from 1 to its length.
export function prefixArb(path: CallPath): fc.Arbitrary<CallPath> {
  return fc.integer({ min: 1, max: Math.max(1, path.steps.length) }).map((n) => prefixOf(path, n));
}
