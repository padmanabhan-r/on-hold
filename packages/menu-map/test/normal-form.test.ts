import { describe, expect, it } from 'vitest';
import { normalForm, sameText } from '../src/index.ts';

// Every row of design.md's examples table ("The Normal_Form", Examples), in
// table order: text a, text b, Normal_Form a, Normal_Form b, judgement.
// Non-ASCII characters are written as escapes so each code point is explicit.
const rows: readonly (readonly [string, string, string, string, 'same' | 'different'])[] = [
  ['press one for sales', 'Press 1 for sales.', 'press 1 for sales', 'press 1 for sales', 'same'],
  ['press star', 'press *', 'press *', 'press *', 'same'],
  ['press pound', 'press hash', 'press #', 'press #', 'same'],
  ['press hash', 'press #', 'press #', 'press #', 'same'],
  ["you've reached", 'you have reached', 'you have reached', 'you have reached', 'same'],
  ['You\u2019ve reached', "you've reached", 'you have reached', 'you have reached', 'same'],
  ["we're", 'we are', 'we are', 'we are', 'same'],
  ['were', 'we are', 'were', 'we are', 'different'],
  ["company's", 'companys', 'companys', 'companys', 'same'],
  ['someone', 'some1', 'someone', 'some1', 'different'],
  ['press one', 'press 2', 'press 1', 'press 2', 'different'],
  ['press 1 2', 'press 21', 'press 1 2', 'press 21', 'different'],
  ['Press 1, 2 or 3', 'press 1 2 or 3', 'press 1 2 or 3', 'press 1 2 or 3', 'same'],
  ['um, press 1', 'press 1', 'press 1', 'press 1', 'same'],
  ["one's", 'ones', 'ones', 'ones', 'same'],
  ['sales, refunds', 'sales,refunds', 'sales refunds', 'salesrefunds', 'different'],
  [
    'F\u00fcr Kundenservice dr\u00fccken Sie 1',
    'f\u00fcr kundenservice dr\u00fccken sie 1',
    'f\u00fcr kundenservice dr\u00fccken sie 1',
    'f\u00fcr kundenservice dr\u00fccken sie 1',
    'same',
  ],
  // Café precomposed (NFC) against e + U+0301.
  ['Caf\u00e9', 'Cafe\u0301', 'caf\u00e9', 'caf\u00e9', 'same'],
  // ΟΔΟΣ / οδος (final sigma)
  ['\u039f\u0394\u039f\u03a3', '\u03bf\u03b4\u03bf\u03c2', '\u03bf\u03b4\u03bf\u03c3', '\u03bf\u03b4\u03bf\u03c3', 'same'],
  // ΟΔΟΣ,ΑΒ / ΟΔΟΣΑΒ
  [
    '\u039f\u0394\u039f\u03a3,\u0391\u0392',
    '\u039f\u0394\u039f\u03a3\u0391\u0392',
    '\u03bf\u03b4\u03bf\u03c3\u03b1\u03b2',
    '\u03bf\u03b4\u03bf\u03c3\u03b1\u03b2',
    'same',
  ],
  // ΠΡΟΣ,ΟΧΗ / ΠΡΟΣΟΧΗ
  [
    '\u03a0\u03a1\u039f\u03a3,\u039f\u03a7\u0397',
    '\u03a0\u03a1\u039f\u03a3\u039f\u03a7\u0397',
    '\u03c0\u03c1\u03bf\u03c3\u03bf\u03c7\u03b7',
    '\u03c0\u03c1\u03bf\u03c3\u03bf\u03c7\u03b7',
    'same',
  ],
  // οδος, αβ (final sigma) / οδοσ αβ
  [
    '\u03bf\u03b4\u03bf\u03c2, \u03b1\u03b2',
    '\u03bf\u03b4\u03bf\u03c3 \u03b1\u03b2',
    '\u03bf\u03b4\u03bf\u03c3 \u03b1\u03b2',
    '\u03bf\u03b4\u03bf\u03c3 \u03b1\u03b2',
    'same',
  ],
  ['Stra\u00dfe', 'STRASSE', 'stra\u00dfe', 'strasse', 'different'],
  ['oprima nueve', 'oprima 9', 'oprima nueve', 'oprima 9', 'different'],
  // Fullwidth digit one (U+FF11) against ASCII 1, each followed by 番.
  ['\uff11\u756a', '1\u756a', '\uff11\u756a', '1\u756a', 'different'],
  ['one-two', 'onetwo', '12', 'onetwo', 'different'],
];

describe('Normal_Form examples table (design.md)', () => {
  it.each(rows)('%j and %j', (a, b, formA, formB, judgement) => {
    expect(normalForm(a)).toBe(formA);
    expect(normalForm(b)).toBe(formB);
    expect(sameText(a, b)).toBe(judgement === 'same');
    expect(sameText(b, a)).toBe(judgement === 'same');
  });

  it('covers every row of the table', () => {
    expect(rows).toHaveLength(26);
  });
});
