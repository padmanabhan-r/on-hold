// The dial rules and the company list (task 12; safety.md, "Who can be
// called"): one example per refusal. Every number here is made up and built
// from repeated digits, so no phone number sits in the source (structure.md).
import { DIAL_RULE_TEXT, DIAL_RULES } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { allowList, companyByNumber, listedCompanies } from '../src/calls/allow-list.ts';
import { CompanyListError, parseCompanyList } from '../src/calls/company-list.ts';
import { checkDialNumber, checkTypedNumber, isTaxBenefitsOrBank, readTypedNumber } from '../src/calls/dial-rules.ts';

// +1, an area code, an exchange and four digits.
const n = (code: string, exchange = '555', line = '0100'): string => `+1${code}${exchange}${line}`;
// The same number as a person might type it, joined at run time.
const typed = (code: string, sep = ' ', lead = ''): string => `${lead}${[code, '555', '0100'].join(sep)}`;

describe('checkDialNumber: the rules every number passes before it is dialled', () => {
  it('lets a US or Canadian geographic or toll-free number through', () => {
    expect(checkDialNumber(n('212'))).toEqual({ ok: true });
    expect(checkDialNumber(n('416'))).toEqual({ ok: true });
    expect(checkDialNumber(n('800'))).toEqual({ ok: true });
  });

  it.each([
    ['a number outside +1', `+44${'2'.repeat(10)}`, 'outside_us_canada'],
    ['a +1 number of a Caribbean country', n('876'), 'outside_us_canada'],
    ['a +1 number of Bermuda', n('441'), 'outside_us_canada'],
    ['an N11 code as the area code', n('911'), 'emergency_or_n11'],
    ['an N11 code as the exchange', n('212', '411'), 'emergency_or_n11'],
    ['a 900 premium number', n('900'), 'premium'],
    ['a 976 premium exchange', n('212', '976'), 'premium'],
    ['a personal communications code', n('500'), 'special_use'],
    ['the US government code', n('710'), 'special_use'],
    ['a +1 number that is too short', '+1212555', 'not_a_number'],
    ['an area code starting with 1', n('112'), 'not_a_number'],
  ])('refuses %s', (_, number, rule) => {
    expect(checkDialNumber(number)).toEqual({ ok: false, rule });
  });
});

describe('a number the user typed', () => {
  it('reads spaces, dashes, brackets and a leading 1 into E.164', () => {
    expect(readTypedNumber(` (800) ${['555', '0100'].join('-')} `)).toEqual({ ok: true, number: n('800') });
    expect(readTypedNumber(typed('800', '-', '1-'))).toEqual({ ok: true, number: n('800') });
    expect(readTypedNumber(typed('800', ' ', '+1 '))).toEqual({ ok: true, number: n('800') });
  });

  it.each([
    ['letters', 'call my bank', 'not_a_number'],
    ['too few digits', ['555', '0100'].join('-'), 'not_a_number'],
    ['911', '911', 'emergency_or_n11'],
    ['988', '988', 'emergency_or_n11'],
    ['another country code', `+44 20 ${'7'.repeat(4)} ${'7'.repeat(4)}`, 'outside_us_canada'],
    ['an international prefix', `011 44 ${'7'.repeat(10)}`, 'outside_us_canada'],
    ['a premium number', typed('900', ' ', '1 '), 'premium'],
    ['a geographic number, which could be a private person', typed('212'), 'not_toll_free'],
  ])('refuses %s', (_, text, rule) => {
    expect(checkTypedNumber(text)).toEqual({ ok: false, rule });
  });

  it('accepts each toll-free code', () => {
    for (const code of ['800', '833', '844', '855', '866', '877', '888']) {
      expect(checkTypedNumber(typed(code))).toEqual({ ok: true, number: n(code) });
    }
  });
});

describe('tax, benefits and bank lines', () => {
  it.each([
    ['a tax line by category', 'Example Revenue Office', 'tax'],
    ['a bank by category', 'Example Holdings', 'bank'],
    ['a benefits line by name', 'Example Benefits Helpline', null],
    ['a bank by name', 'First Example Bank', null],
    ['a credit union by name', 'Example Credit Union', null],
    ['the IRS by name', 'IRS', null],
  ])('refuses %s', (_, name, category) => {
    expect(isTaxBenefitsOrBank(name, category)).toBe(true);
  });

  it('lets an airline through', () => {
    expect(isTaxBenefitsOrBank('Example Airline', 'airline')).toBe(false);
  });
});

describe('the company list', () => {
  const entry = { id: 'example-airline', name: 'Example Airline', number: n('800'), category: 'airline' };

  it('reads a valid list', () => {
    expect(parseCompanyList(JSON.stringify([entry]))).toEqual([entry]);
  });

  it.each([
    ['not JSON', '{', 'is not valid JSON'],
    ['not an array', '{}', 'is not a JSON array'],
    ['an unknown field', JSON.stringify([{ ...entry, extra: 1 }]), 'unknown field'],
    ['the demo helpline id', JSON.stringify([{ ...entry, id: 'demo-helpline' }]), "demo helpline's id"],
    ['the same id twice', JSON.stringify([entry, entry]), 'listed twice'],
    ['a premium number', JSON.stringify([{ ...entry, number: n('900') }]), 'dial rules refuse (premium)'],
    ['a number outside the US and Canada', JSON.stringify([{ ...entry, number: n('876') }]), 'dial rules refuse (outside_us_canada)'],
    ['a bank', JSON.stringify([{ ...entry, name: 'Example Bank', category: 'bank' }]), 'tax_benefits_bank'],
  ])('stops the server on %s, never naming the number', (_, text, problem) => {
    let error: unknown;
    try {
      parseCompanyList(text);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(CompanyListError);
    const message = (error as Error).message;
    expect(message).toContain(problem);
    expect(message).not.toMatch(/\d{7}/);
  });

  it('puts the list on the Allow_List with the demo helpline, and shows the screens names only', () => {
    const src = { demoNumber: n('333'), companies: parseCompanyList(JSON.stringify([entry])) };
    const list = allowList(src);
    expect(list('demo-helpline')).toBe(n('333'));
    expect(list('example-airline')).toBe(n('800'));
    expect(list('not-listed')).toBeNull();
    expect(companyByNumber(src)(n('800'))).toBe('example-airline');
    expect(companyByNumber(src)(n('333'))).toBeNull();
    expect(JSON.stringify(listedCompanies(src))).not.toContain('555');
  });
});

it('has a plain one-line reason for every dial rule', () => {
  for (const rule of DIAL_RULES) {
    const text = DIAL_RULE_TEXT[rule];
    expect(text.length).toBeGreaterThan(10);
    expect(text).not.toContain('\n');
  }
});
