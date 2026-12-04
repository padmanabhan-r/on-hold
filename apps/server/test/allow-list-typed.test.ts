// A toll-free US or Canada number a user types is called as its own company;
// every other number stays refused (safety.md, "Who can be called").
import { describe, expect, it } from 'vitest';
import { allowList, companyByNumber, typedCompanyId, typedNumberOf } from '../src/calls/allow-list.ts';

// Numbers are built from parts so no full phone number sits in the source.
const num = (code: string, exchange: string, line: string): string => `+1${code}${exchange}${line}`;
const LISTED = num('800', '5'.repeat(3), '0'.repeat(3) + '1');
const TOLL_FREE = num('8'.repeat(3), '6'.repeat(3), '7'.repeat(4));
const SOURCE = { demoNumber: num('5'.repeat(3), '5'.repeat(3), '0'.repeat(4)), companies: [{ id: 'example-airline', name: 'Example Airline', number: LISTED, category: null }] };

describe('typed toll-free numbers', () => {
  it('names a typed number by its digits and reads it back', () => {
    expect(typedCompanyId(TOLL_FREE)).toBe(`number-${TOLL_FREE.slice(1)}`);
    expect(typedNumberOf(typedCompanyId(TOLL_FREE))).toBe(TOLL_FREE);
  });

  it('calls a listed number as its company, and any other toll-free number as itself', () => {
    expect(companyByNumber(SOURCE)(LISTED)).toBe('example-airline');
    expect(companyByNumber(SOURCE)(TOLL_FREE)).toBe(typedCompanyId(TOLL_FREE));
    expect(allowList(SOURCE)(typedCompanyId(TOLL_FREE))).toBe(TOLL_FREE);
  });

  it.each([
    ['a local number', num('2'.repeat(3), '5'.repeat(3), '0'.repeat(4))],
    ['a premium number', num('900', '5'.repeat(3), '0'.repeat(4))],
    ['a Caribbean number', num('876', '5'.repeat(3), '0'.repeat(4))],
    ['an N11 code', num('911', '5'.repeat(3), '0'.repeat(4))],
  ])('refuses %s', (_, number) => {
    expect(companyByNumber(SOURCE)(number)).toBeNull();
    expect(typedNumberOf(typedCompanyId(number))).toBeNull();
    expect(allowList(SOURCE)(typedCompanyId(number))).toBeNull();
  });

  it('refuses ids that are not a typed number', () => {
    const digits = TOLL_FREE.slice(2);
    for (const id of [`number-${digits}`, `number-1${digits.slice(1)}`, `number-1${digits}x`, `airline-1${digits}`]) expect(typedNumberOf(id)).toBeNull();
  });
});
