// The Allow_List (call-engine Req 5.3 to 5.5, widened by task 12;
// safety.md): Company_Id to the number to dial. It holds the demo helpline
// and the real companies of the company list (company-list.ts), and nothing
// else. The engine looks a company up at the moment it makes the
// create-call request, and runs the dial rules on the number it gets, so a
// company taken off the list, or a number that breaks a rule, is never dialled.
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, type ListedCompany } from '@on-hold/protocol';
import type { CompanyEntry } from './company-list.ts';
import { DEMO_COMPANY, type AllowList } from './state.ts';

export interface AllowListSource {
  readonly demoNumber: string;
  readonly companies?: readonly CompanyEntry[];
}

function numbers(src: AllowListSource): ReadonlyMap<string, string> {
  return new Map<string, string>([[DEMO_COMPANY, src.demoNumber], ...(src.companies ?? []).map((c): [string, string] => [c.id, c.number])]);
}

export function allowList(src: AllowListSource): AllowList {
  const listed = numbers(src);
  return (companyId) => listed.get(companyId) ?? null;
}

// The Company_Id whose listed number a user typed, or null: a typed number is
// never dialled itself, only the list's number for that company (safety.md).
// The demo helpline is reached from its own button, never by its number.
export function companyByNumber(src: AllowListSource): (number: string) => string | null {
  const byNumber = new Map((src.companies ?? []).map((c): [string, string] => [c.number, c.id]));
  return (number) => byNumber.get(number) ?? null;
}

// What the screens may show: names and Company_Ids, never a number.
export function listedCompanies(src: AllowListSource): readonly ListedCompany[] {
  return [
    { id: DEMO_COMPANY_ID, name: DEMO_COMPANY_NAME, fictional: true, signInRequired: false },
    ...(src.companies ?? []).map((c) => ({ id: c.id, name: c.name, fictional: false, signInRequired: true })),
  ];
}
