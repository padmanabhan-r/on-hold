// The dial rules (safety.md, "Who can be called"): which numbers On Hold
// will ever call. The engine runs them on the number the Allow_List returns
// at the moment it makes the create-call request, so a number that breaks a
// rule is never dialled, whatever the list holds. A number a user types is
// checked first by the same rules plus the toll-free one, and is then only
// looked up on the list (allow-list.ts). Pure: no I/O.
//
// North American numbers are +1, a three-digit area code (NPA), a
// three-digit exchange (NXX) and four digits. Codes from the North American
// Numbering Plan Administrator: https://www.nationalnanpa.com/
import type { DialRule } from '@on-hold/protocol';

export type DialCheck = { readonly ok: true } | { readonly ok: false; readonly rule: DialRule };

const NANP = /^\+1([2-9]\d{2})([2-9]\d{2})(\d{4})$/;

// Toll-free codes in service in the US and Canada.
export const TOLL_FREE_CODES: readonly string[] = ['800', '833', '844', '855', '866', '877', '888'];

// +1 area codes of countries other than the US and Canada (the Caribbean and
// Bermuda). US territories keep their codes and count as the US.
const OTHER_COUNTRIES: ReadonlySet<string> = new Set([
  '242', '246', '264', '268', '284', '345', '441', '473', '649', '658', '664', '721',
  '758', '767', '784', '809', '829', '849', '868', '869', '876',
]);

// Premium-rate: the 900 code, and the 976 exchange in any area code.
const PREMIUM_CODES: ReadonlySet<string> = new Set(['900']);
const PREMIUM_EXCHANGES: ReadonlySet<string> = new Set(['976']);

// Codes that are not a business's customer-service line: personal
// communications (500 and the 52x/53x/5xx easily-recognisable codes),
// Canadian non-geographic (600, 622), interexchange (700), the US government
// (710), and the 988 crisis line's code.
const SPECIAL_CODES: ReadonlySet<string> = new Set([
  '500', '521', '522', '523', '524', '525', '526', '527', '528', '529', '533', '544', '566', '577', '588',
  '600', '622', '700', '710', '988',
]);

// N11 service codes (211 to 911) used as an area code or an exchange.
function isN11(code: string): boolean {
  return /^[2-9]11$/.test(code);
}

// The rules every number must pass before it is dialled: the list's numbers and typed ones alike.
export function checkDialNumber(number: string): DialCheck {
  const m = NANP.exec(number);
  if (m === null) return /^\+1/.test(number) ? { ok: false, rule: 'not_a_number' } : { ok: false, rule: 'outside_us_canada' };
  const [, code = '', exchange = ''] = m;
  if (isN11(code) || isN11(exchange)) return { ok: false, rule: 'emergency_or_n11' };
  if (OTHER_COUNTRIES.has(code)) return { ok: false, rule: 'outside_us_canada' };
  if (PREMIUM_CODES.has(code) || PREMIUM_EXCHANGES.has(exchange)) return { ok: false, rule: 'premium' };
  if (SPECIAL_CODES.has(code)) return { ok: false, rule: 'special_use' };
  return { ok: true };
}

export function isTollFree(number: string): boolean {
  const m = NANP.exec(number);
  return m !== null && TOLL_FREE_CODES.includes(m[1] ?? '');
}

// Emergency and short codes a person might type on their own.
const SHORT_CODES = /^(?:[2-9]11|988|112|999|000)$/;

// What a user typed, as an E.164 number, or the rule it breaks. Spaces,
// dashes, dots and brackets are allowed; a leading 1 or +1 is optional.
export function readTypedNumber(text: string): { readonly ok: true; readonly number: string } | { readonly ok: false; readonly rule: DialRule } {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > 32 || !/^\+?[\d\s().-]+$/.test(trimmed)) return { ok: false, rule: 'not_a_number' };
  const digits = trimmed.replace(/\D/g, '');
  if (SHORT_CODES.test(digits)) return { ok: false, rule: 'emergency_or_n11' };
  // A number with its own country code other than 1 is outside the US and Canada.
  if (trimmed.startsWith('+') && !trimmed.startsWith('+1')) return { ok: false, rule: 'outside_us_canada' };
  if (trimmed.startsWith('011')) return { ok: false, rule: 'outside_us_canada' };
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (national.length !== 10) return { ok: false, rule: digits.length > 11 ? 'outside_us_canada' : 'not_a_number' };
  return { ok: true, number: `+1${national}` };
}

// A number a user typed: the dial rules, then toll-free only, so the app
// can't be used to ring a private person.
export function checkTypedNumber(text: string): { readonly ok: true; readonly number: string } | { readonly ok: false; readonly rule: DialRule } {
  const read = readTypedNumber(text);
  if (!read.ok) return read;
  const check = checkDialNumber(read.number);
  if (!check.ok) return check;
  if (!isTollFree(read.number)) return { ok: false, rule: 'not_toll_free' };
  return read;
}

// Tax, benefits and bank lines are never called: a list entry with one of
// these categories, or a name that says it is one, is refused.
export const REFUSED_CATEGORIES: readonly string[] = ['tax', 'benefits', 'bank'];
const REFUSED_NAME =
  /\b(?:irs|internal revenue|tax(?:es)?|revenue agency|cra|social security|ssa|medicare|medicaid|benefits?|unemployment|welfare|snap|food stamps|bank(?:ing)?|credit union|savings and loan)\b/i;

export function isTaxBenefitsOrBank(name: string, category: string | null): boolean {
  return (category !== null && REFUSED_CATEGORIES.includes(category)) || REFUSED_NAME.test(name);
}
