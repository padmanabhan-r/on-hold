// What the "Your own call" field holds: a company on the list, a US or
// Canadian number, or neither. A typed number is only checked for shape
// here. The recorded demo sends it nowhere; a live build sends it to the
// server, which checks it against the dial rules: a listed company's number
// calls that company, and any other toll-free number is called as itself
// (safety.md).
import { knownCompanies, type Company } from './companies.ts';

export type OwnTarget =
  | { readonly kind: 'empty' }
  | { readonly kind: 'company'; readonly company: Company }
  | { readonly kind: 'unknown-company' }
  | { readonly kind: 'number' } // a well-formed +1 number; no digits are kept
  | { readonly kind: 'bad-number' };

const NUMBER_CHARS = /^[\d\s().+-]+$/;

// A North American number: 10 digits, or 11 starting with 1, with an area
// code and exchange that start 2 to 9 and an area code that isn't a service
// code such as 211 or 911.
export function isNorthAmericanNumber(text: string): boolean {
  if (!NUMBER_CHARS.test(text)) return false;
  let digits = text.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length !== 10) return false;
  const area = digits.slice(0, 3);
  const exchange = digits.slice(3, 6);
  if (!/^[2-9]/.test(area) || !/^[2-9]/.test(exchange)) return false;
  return !/^[2-9]11$/.test(area);
}

export function readTarget(text: string, companies: readonly Company[] = knownCompanies()): OwnTarget {
  const value = text.trim();
  if (value === '') return { kind: 'empty' };
  if (/\d/.test(value) && NUMBER_CHARS.test(value)) {
    return isNorthAmericanNumber(value) ? { kind: 'number' } : { kind: 'bad-number' };
  }
  // The whole name, or the start of exactly one name ("Cobweb Lane").
  const wanted = value.toLowerCase().replace(/\s+/g, ' ');
  const exact = companies.find((entry) => entry.name.toLowerCase() === wanted);
  if (exact !== undefined) return { kind: 'company', company: exact };
  const starts = wanted.length >= 3 ? companies.filter((entry) => entry.name.toLowerCase().startsWith(wanted)) : [];
  const [only] = starts;
  return starts.length === 1 && only !== undefined ? { kind: 'company', company: only } : { kind: 'unknown-company' };
}
