// The word lists of the Normal_Form (design.md, "The Normal_Form").
// Lookups use Object.hasOwn on null-prototype objects, so a word such as
// "constructor" never finds an inherited value.

function frozenTable(entries: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  return Object.freeze(Object.assign(Object.create(null) as Record<string, string>, entries));
}

// Step 1: number words (Req 3.16) and key names (Req 3.17), in lower case.
export const WHOLE_WORD_SYMBOLS = frozenTable({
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
  pound: '#',
  hash: '#',
});

// Step 6: contractions (Req 3.18), short form with `'`, in lower case.
export const CONTRACTIONS = frozenTable({
  "i'm": 'i am',
  "i've": 'i have',
  "i'll": 'i will',
  "i'd": 'i would',
  "you're": 'you are',
  "you've": 'you have',
  "you'll": 'you will',
  "you'd": 'you would',
  "we're": 'we are',
  "we've": 'we have',
  "we'll": 'we will',
  "we'd": 'we would',
  "she's": 'she is',
  "she'll": 'she will',
  "they're": 'they are',
  "they've": 'they have',
  "they'll": 'they will',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "here's": 'here is',
  "what's": 'what is',
  "who's": 'who is',
  "where's": 'where is',
  "let's": 'let us',
  "he's": 'he is',
  "he'll": 'he will',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "hadn't": 'had not',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "can't": 'cannot',
  "won't": 'will not',
  "couldn't": 'could not',
  "wouldn't": 'would not',
  "shouldn't": 'should not',
});

// Step 9: filler words (extra rule, Req 3.19, 3.20).
export const FILLER_WORDS: readonly string[] = Object.freeze(['um', 'umm', 'uh', 'uhh', 'uhm', 'hmm']);

export function lookUp(table: Readonly<Record<string, string>>, key: string): string | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}
