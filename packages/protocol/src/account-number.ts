// The optional Account_Number a user may type beside the reason when starting
// a call (safety.md, "The account or reference number"). On Hold keys or says
// it only when the company's phone menu asks for an account, reference or
// customer number, on that call only, and never stores, logs or shows it.
// The same check runs in the screens (an inline error) and on the server (a
// 400 naming the field), so a number the server refuses is never sent twice.
//
// Accepted: letters, digits, spaces and dashes; 4 to 20 letters and digits.
// Refused, so the field can't carry something it must not:
// - a card number: 13 to 19 digits that pass the Luhn check;
// - a US or Canadian phone number: 10 digits with a valid area code and
//   exchange, or 11 starting with 1;
// - a Social Security number written the usual way, 3-2-4 digits.

export const ACCOUNT_NUMBER_MIN = 4;
export const ACCOUNT_NUMBER_MAX = 20;
// What a field may hold before it is trimmed: room for spaces and dashes.
export const ACCOUNT_NUMBER_MAX_CHARS = 40;

export type AccountNumberProblem = 'characters' | 'too_short' | 'too_long' | 'card' | 'phone' | 'ssn';

export type AccountNumberCheck =
  | { readonly ok: true; readonly value: string; readonly kind: AccountNumberKind }
  | { readonly ok: false; readonly problem: AccountNumberProblem };

// 'digits': can be keyed on a keypad; 'mixed': has letters, so it can only be said.
export type AccountNumberKind = 'digits' | 'mixed';

export const ACCOUNT_NUMBER_PROBLEM_TEXT: Readonly<Record<AccountNumberProblem, string>> = {
  characters: 'Use only letters, numbers, spaces and dashes.',
  too_short: `That's too short for an account number: use at least ${ACCOUNT_NUMBER_MIN} letters or numbers.`,
  too_long: `That's too long for an account number: use at most ${ACCOUNT_NUMBER_MAX} letters or numbers.`,
  card: 'That looks like a card number. On Hold never gives a card number, so leave it out.',
  phone: "That looks like a phone number. Type your account or reference number, or leave this empty.",
  ssn: 'That looks like a Social Security number. On Hold never gives one, so leave it out.',
};

function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function looksLikePhone(digits: string): boolean {
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  // NANP: an area code and an exchange that both start 2 to 9.
  return national.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(national) && (digits.length === 10 || digits.length === 11);
}

// The typed text, checked. `value` is the text with spaces and dashes removed
// and letters upper-cased: what is keyed or said.
export function checkAccountNumber(text: string): AccountNumberCheck {
  const trimmed = text.trim();
  if (trimmed.length > ACCOUNT_NUMBER_MAX_CHARS) return { ok: false, problem: 'too_long' };
  if (!/^[A-Za-z0-9 -]*$/.test(trimmed)) return { ok: false, problem: 'characters' };
  if (/^\d{3}-\d{2}-\d{4}$/.test(trimmed)) return { ok: false, problem: 'ssn' };
  const value = trimmed.replace(/[\s-]/g, '').toUpperCase();
  if (value.length < ACCOUNT_NUMBER_MIN) return { ok: false, problem: 'too_short' };
  if (value.length > ACCOUNT_NUMBER_MAX) return { ok: false, problem: 'too_long' };
  const digitsOnly = /^\d+$/.test(value);
  if (digitsOnly && value.length >= 13 && value.length <= 19 && luhnValid(value)) return { ok: false, problem: 'card' };
  if (digitsOnly && looksLikePhone(value)) return { ok: false, problem: 'phone' };
  return { ok: true, value, kind: digitsOnly ? 'digits' : 'mixed' };
}

// How the number is said to a menu: one character at a time, so "AB12"
// is read "A, B, 1, 2" and never as a word or "twelve".
export function spokenAccountNumber(value: string): string {
  return [...value].join(', ');
}
