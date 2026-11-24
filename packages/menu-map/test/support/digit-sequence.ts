// Reference digit sequence of Req 3.11, written apart from src/text so that
// Property 8 checks the Normal_Form against an independent reading of the
// requirement: each whole-word number word is written as its digit on the raw
// text, then the `0`-`9` are taken in order. Nothing else is changed first.
import { blocksWholeWord, isAsciiDigit, isLetter } from './char-classes.ts';
import { NUMBER_WORDS } from './reference-words.ts';

// One digit of the sequence: an ASCII digit, or a whole-word number word,
// with its place in the text's code points [start, end).
export interface DigitItem {
  readonly start: number;
  readonly end: number;
  readonly digit: string;
}

export function digitItems(cps: readonly string[]): DigitItem[] {
  const items: DigitItem[] = [];
  let i = 0;
  while (i < cps.length) {
    const c = cps[i];
    if (isLetter(c)) {
      // A maximal run of letters is a whole word when no letter, digit or
      // apostrophe is directly before or after it (Req 3.16). The run is
      // maximal, so only the digit and apostrophe checks can fail.
      let end = i;
      while (end < cps.length && isLetter(cps[end])) end += 1;
      if (!blocksWholeWord(cps[i - 1]) && !blocksWholeWord(cps[end])) {
        // "in any letter case": compare the run lower-cased.
        const digit = NUMBER_WORDS.get(cps.slice(i, end).join('').toLowerCase());
        if (digit !== undefined) items.push({ start: i, end, digit });
      }
      i = end;
    } else {
      if (c !== undefined && isAsciiDigit(c)) items.push({ start: i, end: i + 1, digit: c });
      i += 1;
    }
  }
  return items;
}

export function digitSequence(text: string): string {
  return digitItems(Array.from(text))
    .map((item) => item.digit)
    .join('');
}
