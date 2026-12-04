// The Allow_List (call-engine Req 5.3 to 5.5, widened by task 12;
// safety.md): Company_Id to the number to dial. It holds the demo helpline,
// the real companies of the company list (company-list.ts), and any
// toll-free US or Canada customer-service number a user types, kept as a
// Company_Id of its own ("number-1" and ten digits). The engine looks a
// company up at the moment it makes the create-call request, and runs the
// dial rules on the number it gets, so a number that breaks a rule is never
// dialled.
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, type ListedCompany } from '@on-hold/protocol';
import type { CompanyEntry } from './company-list.ts';
import { DEMO_COMPANY, type AllowList } from './state.ts';
import { checkDialNumber, isTollFree } from './dial-rules.ts';

export interface AllowListSource {
  readonly demoNumber: string;
  readonly companies?: readonly CompanyEntry[];
}

function numbers(src: AllowListSource): ReadonlyMap<string, string> {
  return new Map<string, string>([[DEMO_COMPANY, src.demoNumber], ...(src.companies ?? []).map((c): [string, string] => [c.id, c.number])]);
}

// A typed number's own Company_Id: "+1XXXXXXXXXX" is "number-1XXXXXXXXXX".
const TYPED_ID = /^number-1(\d{10})$/;

export function typedCompanyId(number: string): string {
  return `number-${number.replace(/\D/g, '')}`;
}

// The number a typed number's Company_Id stands for, or null. It must still be
// a toll-free US or Canada number that passes every dial rule, so the app
// can't be used to ring a private person.
export function typedNumberOf(companyId: string): string | null {
  const m = TYPED_ID.exec(companyId);
  if (m === null) return null;
  const number = `+1${m[1] ?? ''}`;
  return isTollFree(number) && checkDialNumber(number).ok ? number : null;
}

export function allowList(src: AllowListSource): AllowList {
  const listed = numbers(src);
  return (companyId) => listed.get(companyId) ?? typedNumberOf(companyId);
}

// The Company_Id for a number a user typed: the listed company with that
// number, or else the number's own Company_Id when it is a toll-free US or
// Canada number that passes the dial rules; null otherwise. The demo helpline
// is reached from its own button, never by its number.
export function companyByNumber(src: AllowListSource): (number: string) => string | null {
  const byNumber = new Map((src.companies ?? []).map((c): [string, string] => [c.number, c.id]));
  return (number) => {
    const listed = byNumber.get(number);
    if (listed !== undefined) return listed;
    const id = typedCompanyId(number);
    return typedNumberOf(id) === null ? null : id;
  };
}

// What the screens may show: names and Company_Ids, never a number.
export function listedCompanies(src: AllowListSource): readonly ListedCompany[] {
  return [
    { id: DEMO_COMPANY_ID, name: DEMO_COMPANY_NAME, fictional: true, signInRequired: false },
    ...(src.companies ?? []).map((c) => ({ id: c.id, name: c.name, fictional: false, signInRequired: true })),
  ];
}
