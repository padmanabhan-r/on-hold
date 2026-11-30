// The real companies on the Allow_List (safety.md, "Who can be called";
// structure.md: phone numbers never appear in source, fixtures or docs).
// Their names and numbers come from a git-ignored JSON file or from the
// COMPANY_LIST variable (config.ts reads both), and are checked here once at
// startup: an entry that breaks a dial rule, or is a tax, benefits or bank
// line, stops the server, named by its Company_Id and never by its number.
//
// [{ "id": "example-airline", "name": "Example Airline", "number": "+1XXXXXXXXXX", "category": "airline" }]
import { DEMO_COMPANY } from './state.ts';
import { checkDialNumber, isTaxBenefitsOrBank } from './dial-rules.ts';

export interface CompanyEntry {
  readonly id: string;
  readonly name: string;
  readonly number: string; // E.164; kept on the server, never sent to a browser or written to a log
  readonly category: string | null;
}

export const MAX_COMPANIES = 50;
const COMPANY_ID = /^[a-z][a-z0-9-]{1,63}$/;
const CATEGORY = /^[a-z][a-z-]{0,29}$/;

export class CompanyListError extends Error {
  constructor(problem: string) {
    super(`Refusing to start: the company list ${problem}. See SETUP.md, "Add a company".`);
    this.name = 'CompanyListError';
  }
}

function where(i: number, id: unknown): string {
  return typeof id === 'string' && COMPANY_ID.test(id) ? `entry "${id}"` : `entry ${String(i + 1)}`;
}

export function parseCompanyList(text: string): readonly CompanyEntry[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CompanyListError('is not valid JSON');
  }
  if (!Array.isArray(raw)) throw new CompanyListError('is not a JSON array');
  if (raw.length > MAX_COMPANIES) throw new CompanyListError(`has more than ${String(MAX_COMPANIES)} entries`);
  const seen = new Set<string>();
  return raw.map((item: unknown, i): CompanyEntry => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) throw new CompanyListError(`${where(i, null)} is not an object`);
    const { id, name, number, category, ...rest } = item as Record<string, unknown>;
    const at = where(i, id);
    const extra = Object.keys(rest)[0];
    if (extra !== undefined) throw new CompanyListError(`${at} has an unknown field "${extra.slice(0, 30)}"`);
    if (typeof id !== 'string' || !COMPANY_ID.test(id)) throw new CompanyListError(`${at} has no valid id`);
    if (id === DEMO_COMPANY) throw new CompanyListError(`${at} uses the demo helpline's id`);
    if (seen.has(id)) throw new CompanyListError(`${at} is listed twice`);
    seen.add(id);
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > 80 || /[\p{Cc}<>]/u.test(name)) {
      throw new CompanyListError(`${at} has no valid name`);
    }
    if (category !== undefined && (typeof category !== 'string' || !CATEGORY.test(category))) {
      throw new CompanyListError(`${at} has no valid category`);
    }
    const cat = typeof category === 'string' ? category : null;
    if (typeof number !== 'string') throw new CompanyListError(`${at} has no number`);
    const check = checkDialNumber(number);
    if (!check.ok) throw new CompanyListError(`${at} has a number the dial rules refuse (${check.rule})`);
    if (isTaxBenefitsOrBank(name, cat)) throw new CompanyListError(`${at} is a tax, benefits or bank line (tax_benefits_bank)`);
    return { id, name: name.trim(), number, category: cat };
  });
}
