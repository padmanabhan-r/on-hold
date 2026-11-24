// The Normal_Form and the Text_Matcher (Req 3). Steps 1 to 10 follow design.md,
// "The Normal_Form", in that order. Nothing here reads a setting, state or
// locale (Req 3.21), and no step throws for any string (Req 3.5).
import { CONTRACTIONS, FILLER_WORDS, WHOLE_WORD_SYMBOLS, lookUp } from './word-lists.ts';

// Step 1: a maximal run of ASCII letters with no letter (category L or M),
// digit (category Nd), `'` or `’` directly before or after it. The lookarounds
// make the run a whole word in the sense of Req 3.16; a run touching a
// non-ASCII letter or mark is not all ASCII and is never replaced.
const ASCII_WHOLE_WORD = /(?<![\p{L}\p{M}\p{Nd}'\u2019])[A-Za-z]+(?![\p{L}\p{M}\p{Nd}'\u2019])/gu;

// Step 5: category P, except `*`, `#` and `'`.
const PUNCTUATION = /[^\P{P}*#']/gu;

// Step 6: a maximal run of letters and `'`.
const LETTERS_AND_APOSTROPHES = /[\p{L}\p{M}']+/gu;

// Step 8: a run of code points with the White_Space property.
const WHITE_SPACE = /\p{White_Space}+/gu;

// Steps 2 and 3: default (locale-free) lower case, then every final sigma ς
// (U+03C2) as σ (U+03C3), so the result no longer depends on the characters
// around a Σ.
export function lowerFold(text: string): string {
  return text.toLowerCase().replaceAll('\u03c2', '\u03c3');
}

function replaceWholeWords(text: string): string {
  return text.replace(ASCII_WHOLE_WORD, (word) => lookUp(WHOLE_WORD_SYMBOLS, word.toLowerCase()) ?? word);
}

function expandContractions(text: string): string {
  return text.replace(LETTERS_AND_APOSTROPHES, (run) => {
    const core = run.replace(/^'+|'+$/g, '');
    return lookUp(CONTRACTIONS, core) ?? run;
  });
}

function collapseWhiteSpace(text: string): string {
  return text.replace(WHITE_SPACE, ' ').replace(/^ | $/g, '');
}

function dropFillerWords(text: string): string {
  return text
    .split(' ')
    .filter((token) => !FILLER_WORDS.includes(token))
    .join(' ');
}

export function normalForm(text: string): string {
  let t = replaceWholeWords(text); // 1. number words and key names
  t = lowerFold(t); // 2. lower case, 3. final sigma folded
  t = t.replaceAll('\u2019', "'"); // 4. one apostrophe
  t = t.replace(PUNCTUATION, ''); // 5. punctuation removed
  t = expandContractions(t); // 6. contractions written in full
  t = t.replaceAll("'", ''); // 7. remaining apostrophes removed
  t = collapseWhiteSpace(t); // 8. white space
  t = dropFillerWords(t); // 9. filler words removed
  return t.normalize('NFC'); // 10. NFC
}

// The Text_Matcher (Req 3.1, 3.14).
export function sameText(a: string, b: string): boolean {
  return normalForm(a) === normalForm(b);
}
