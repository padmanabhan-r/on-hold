// Word lists for the test oracles and generators, copied from design.md
// ("The Normal_Form") rather than imported from src, so a mistake in
// src/text/word-lists.ts can't hide itself from the properties.

// Number words (Req 3.16), lower case, to their digit.
export const NUMBER_WORDS: ReadonlyMap<string, string> = new Map([
  ['zero', '0'],
  ['one', '1'],
  ['two', '2'],
  ['three', '3'],
  ['four', '4'],
  ['five', '5'],
  ['six', '6'],
  ['seven', '7'],
  ['eight', '8'],
  ['nine', '9'],
]);

// Key names (Req 3.17), lower case, to their symbol.
export const KEY_NAMES: ReadonlyMap<string, string> = new Map([
  ['star', '*'],
  ['pound', '#'],
  ['hash', '#'],
]);

// The 13 table words of Normal_Form step 1.
export const TABLE_WORDS: ReadonlySet<string> = new Set([...NUMBER_WORDS.keys(), ...KEY_NAMES.keys()]);

// The longest table word ("three", "seven", "eight", "pound").
export const LONGEST_TABLE_WORD = Math.max(...[...TABLE_WORDS].map((word) => word.length));

// Contractions (Req 3.18), short form with `'`, lower case, to the full form.
export const CONTRACTIONS: ReadonlyMap<string, string> = new Map([
  ["i'm", 'i am'],
  ["i've", 'i have'],
  ["i'll", 'i will'],
  ["i'd", 'i would'],
  ["you're", 'you are'],
  ["you've", 'you have'],
  ["you'll", 'you will'],
  ["you'd", 'you would'],
  ["we're", 'we are'],
  ["we've", 'we have'],
  ["we'll", 'we will'],
  ["we'd", 'we would'],
  ["she's", 'she is'],
  ["she'll", 'she will'],
  ["they're", 'they are'],
  ["they've", 'they have'],
  ["they'll", 'they will'],
  ["it's", 'it is'],
  ["that's", 'that is'],
  ["there's", 'there is'],
  ["here's", 'here is'],
  ["what's", 'what is'],
  ["who's", 'who is'],
  ["where's", 'where is'],
  ["let's", 'let us'],
  ["he's", 'he is'],
  ["he'll", 'he will'],
  ["isn't", 'is not'],
  ["aren't", 'are not'],
  ["wasn't", 'was not'],
  ["weren't", 'were not'],
  ["haven't", 'have not'],
  ["hasn't", 'has not'],
  ["hadn't", 'had not'],
  ["don't", 'do not'],
  ["doesn't", 'does not'],
  ["didn't", 'did not'],
  ["can't", 'cannot'],
  ["won't", 'will not'],
  ["couldn't", 'could not'],
  ["wouldn't", 'would not'],
  ["shouldn't", 'should not'],
]);

// Full form to short form. Every full form in the list has one short form.
export const FULL_FORMS: ReadonlyMap<string, string> = new Map(
  [...CONTRACTIONS].map(([short, full]) => [full, short]),
);

// The longest short form ("shouldn't").
export const LONGEST_CONTRACTION = Math.max(...[...CONTRACTIONS.keys()].map((short) => short.length));

// Filler words (Normal_Form step 9).
export const FILLER_WORDS: readonly string[] = ['um', 'umm', 'uh', 'uhh', 'uhm', 'hmm'];
