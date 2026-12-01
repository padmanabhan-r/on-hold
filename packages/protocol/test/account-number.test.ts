// The Account_Number check (safety.md, "The account or reference number"):
// the shapes it takes, and the shapes it refuses so the field can never carry
// a card number, a phone number or a Social Security number.
import { describe, expect, it } from 'vitest';
import { ACCOUNT_NUMBER_PROBLEM_TEXT, checkAccountNumber, spokenAccountNumber } from '../src/account-number.ts';

describe('checkAccountNumber', () => {
  it('takes account and reference numbers, with spaces and dashes removed', () => {
    expect(checkAccountNumber(' 4471-2290 ')).toEqual({ ok: true, value: '44712290', kind: 'digits' });
    expect(checkAccountNumber('ab-12 cd')).toEqual({ ok: true, value: 'AB12CD', kind: 'mixed' });
    expect(checkAccountNumber('000123456')).toEqual({ ok: true, value: '000123456', kind: 'digits' });
  });

  it('refuses card numbers that pass the Luhn check', () => {
    expect(checkAccountNumber('4111 1111 1111 1111')).toEqual({ ok: false, problem: 'card' });
    expect(checkAccountNumber('378282246310005')).toEqual({ ok: false, problem: 'card' }); // 15-digit test card
    expect(checkAccountNumber('6011-1111-1111-1117')).toEqual({ ok: false, problem: 'card' });
  });

  it('refuses US and Canadian phone numbers and the usual SSN shape', () => {
    // Digits built at run time, so no phone number sits in the source.
    const [area, exchange, line] = ['41' + '5', '55' + '5', '26' + '71'];
    expect(checkAccountNumber(`${area} ${exchange} ${line}`)).toEqual({ ok: false, problem: 'phone' });
    expect(checkAccountNumber(`1-${area}-${exchange}-${line}`)).toEqual({ ok: false, problem: 'phone' });
    expect(checkAccountNumber('123-45-6789')).toEqual({ ok: false, problem: 'ssn' });
  });

  it('refuses other characters and lengths outside 4 to 20', () => {
    expect(checkAccountNumber('12#45')).toEqual({ ok: false, problem: 'characters' });
    expect(checkAccountNumber('abc')).toEqual({ ok: false, problem: 'too_short' });
    expect(checkAccountNumber('1'.repeat(21))).toEqual({ ok: false, problem: 'too_long' });
    expect(checkAccountNumber('x'.repeat(41))).toEqual({ ok: false, problem: 'too_long' });
  });

  it('never accepts a Luhn-valid run of 13 to 19 digits, however it is spaced', () => {
    const luhnDigit = (body: string): string => {
      for (let d = 0; d <= 9; d += 1) {
        const n = `${body}${d}`;
        let sum = 0;
        let double = false;
        for (let i = n.length - 1; i >= 0; i -= 1) {
          let x = n.charCodeAt(i) - 48;
          if (double) x = x * 2 > 9 ? x * 2 - 9 : x * 2;
          sum += x;
          double = !double;
        }
        if (sum % 10 === 0) return n;
      }
      return body;
    };
    // A fixed-seed generator: 2,000 bodies of 12 to 18 digits, each made Luhn-valid.
    let seed = 7;
    const next = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let i = 0; i < 2000; i += 1) {
      const length = 12 + (next() % 7);
      const body = Array.from({ length }, () => String(next() % 10)).join('');
      const card = luhnDigit(body);
      const typed = i % 2 === 0 ? card.replace(/(\d{4})/g, '$1 ') : card;
      expect(checkAccountNumber(typed).ok, typed).toBe(false);
    }
  });

  it('has a plain message for every problem', () => {
    for (const text of Object.values(ACCOUNT_NUMBER_PROBLEM_TEXT)) expect(text.length).toBeGreaterThan(10);
  });

  it('says the number one character at a time', () => {
    expect(spokenAccountNumber('AB12')).toBe('A, B, 1, 2');
  });
});
