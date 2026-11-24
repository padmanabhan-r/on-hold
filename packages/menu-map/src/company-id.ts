// Company_Id validation (Req 1.12). Rules (a) to (f) are checked in order and
// the first one broken is reported. The error holds no part of the value.
import { MAX_TEXT_LENGTH } from './limits.ts';
import { codePointLength } from './text/code-points.ts';
import type { CompanyIdError, CompanyIdRule } from './types.ts';

const ERRORS: Readonly<Record<CompanyIdRule, CompanyIdError>> = Object.freeze({
  empty: Object.freeze({ code: 'invalid_company_id', rule: 'empty' }),
  too_long: Object.freeze({ code: 'invalid_company_id', rule: 'too_long' }),
  bad_character: Object.freeze({ code: 'invalid_company_id', rule: 'bad_character' }),
  must_start_with_letter: Object.freeze({ code: 'invalid_company_id', rule: 'must_start_with_letter' }),
  ends_with_hyphen: Object.freeze({ code: 'invalid_company_id', rule: 'ends_with_hyphen' }),
  double_hyphen: Object.freeze({ code: 'invalid_company_id', rule: 'double_hyphen' }),
});

function firstBrokenRule(companyId: string): CompanyIdRule | null {
  if (companyId.length === 0) return 'empty'; // (a)
  if (codePointLength(companyId) > MAX_TEXT_LENGTH) return 'too_long'; // (b)
  if (!/^[a-z0-9-]+$/.test(companyId)) return 'bad_character'; // (c)
  if (!/^[a-z]/.test(companyId)) return 'must_start_with_letter'; // (d)
  if (companyId.endsWith('-')) return 'ends_with_hyphen'; // (e)
  if (companyId.includes('--')) return 'double_hyphen'; // (f)
  return null;
}

// The error for the first rule broken, or null when the Company_Id is valid.
export function checkCompanyId(companyId: string): CompanyIdError | null {
  const rule = firstBrokenRule(companyId);
  return rule === null ? null : ERRORS[rule];
}
