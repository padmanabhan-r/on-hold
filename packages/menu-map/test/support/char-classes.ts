// Code-point classes used by the test oracles and generators, with the
// definitions of design.md ("The Normal_Form"). Each takes one code point as
// a string, or undefined for "no code point here" (before the start or after
// the end of a text), which belongs to no class.

const LETTER = /^[\p{L}\p{M}]$/u;
const DECIMAL_DIGIT = /^\p{Nd}$/u;
const PUNCTUATION = /^\p{P}$/u;
const WHITE_SPACE = /^\p{White_Space}$/u;

// A letter is a code point of category L or M.
export function isLetter(c: string | undefined): boolean {
  return c !== undefined && LETTER.test(c);
}

// A digit for the whole-word rule is a code point of category Nd.
export function isDecimalDigit(c: string | undefined): boolean {
  return c !== undefined && DECIMAL_DIGIT.test(c);
}

export function isAsciiDigit(c: string | undefined): boolean {
  return c !== undefined && c.length === 1 && c >= '0' && c <= '9';
}

export function isApostrophe(c: string | undefined): boolean {
  return c === "'" || c === '\u2019';
}

export function isPunctuation(c: string | undefined): boolean {
  return c !== undefined && PUNCTUATION.test(c);
}

// Category P marks that Normal_Form step 5 deletes: all but `*`, `#` and the
// two apostrophes.
export function isDeletableMark(c: string | undefined): boolean {
  return isPunctuation(c) && c !== '*' && c !== '#' && !isApostrophe(c);
}

export function isWhiteSpace(c: string | undefined): boolean {
  return c !== undefined && WHITE_SPACE.test(c);
}

// A code point beside a run of letters that stops the run being a whole word
// (Req 3.16): a letter, a digit or an apostrophe.
export function blocksWholeWord(c: string | undefined): boolean {
  return isLetter(c) || isDecimalDigit(c) || isApostrophe(c);
}

export function isAsciiLetters(text: string): boolean {
  return /^[A-Za-z]+$/.test(text);
}

export function isLoneHighSurrogate(c: string | undefined): boolean {
  return c !== undefined && c.length === 1 && c.charCodeAt(0) >= 0xd800 && c.charCodeAt(0) <= 0xdbff;
}

export function isLoneLowSurrogate(c: string | undefined): boolean {
  return c !== undefined && c.length === 1 && c.charCodeAt(0) >= 0xdc00 && c.charCodeAt(0) <= 0xdfff;
}

export function asciiDigitCount(text: string): number {
  return (text.match(/[0-9]/g) ?? []).length;
}
