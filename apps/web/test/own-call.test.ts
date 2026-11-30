// The "Your own call" field: a company on the list, a +1 number, or neither.
import { describe, expect, it } from 'vitest';
import { DEMO_COMPANY } from '../src/companies.ts';
import { isNorthAmericanNumber, readTarget } from '../src/own-call.ts';

// Numbers are built at run time from parts, so none sits in the source.
const n = (...parts: string[]) => parts.join('');

describe('readTarget', () => {
  it('finds a company on the list by name, in any case', () => {
    expect(readTarget(` ${DEMO_COMPANY.name.toUpperCase()} `)).toEqual({ kind: 'company', company: DEMO_COMPANY });
    expect(readTarget('cobweb lane')).toEqual({ kind: 'company', company: DEMO_COMPANY });
    expect(readTarget('co')).toEqual({ kind: 'unknown-company' });
    expect(readTarget('Some other company')).toEqual({ kind: 'unknown-company' });
    expect(readTarget('   ')).toEqual({ kind: 'empty' });
  });

  it('accepts a 10-digit North American number with or without the leading 1, and keeps no digits', () => {
    expect(readTarget(n('(', '415', ') ', '555', '-', '01', '23'))).toEqual({ kind: 'number' });
    expect(readTarget(n('+1 ', '415', ' ', '555', ' ', '0123'))).toEqual({ kind: 'number' });
  });

  it('refuses numbers of any other shape, service codes and area codes that start with 0 or 1', () => {
    for (const text of [n('9', '11'), n('41', '55', '50'), n('+44 ', '20', '7946', '0000'), n('911', '555', '0123'), n('115', '555', '0123'), n('415', '155', '0123')]) {
      expect(isNorthAmericanNumber(text), text).toBe(false);
      expect(readTarget(text).kind, text).toBe('bad-number');
    }
  });
});
