// The companies the app offers (Req 7.5). The recorded demo offers only the
// Demo_Company; a live build also offers the server's list (names and ids
// only). A company is a name in plain text, never a logo, and the browser
// never holds a number to dial.
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, DEMO_GOAL_LABEL, type ListedCompany } from '@on-hold/protocol';

export interface Company {
  readonly id: string;
  readonly name: string;
  readonly fictional: boolean;
  readonly agentSimulated: boolean;
  readonly defaultReason: string; // 1 to 200 characters (Req 7.2)
  readonly goalLabel: string;
  readonly signInRequired: boolean; // a real helpline: calls need a signed-in account
}

export const DEMO_COMPANY: Company = Object.freeze({
  id: DEMO_COMPANY_ID,
  name: DEMO_COMPANY_NAME,
  fictional: true,
  agentSimulated: true,
  defaultReason: 'I was charged twice for my October bill and need a refund.',
  goalLabel: DEMO_GOAL_LABEL,
  signInRequired: false,
});

export const COMPANIES: readonly Company[] = Object.freeze([DEMO_COMPANY]);

// A company from the server's list, as the screens show it.
export function fromListed(listed: ListedCompany): Company {
  if (listed.id === DEMO_COMPANY_ID) return DEMO_COMPANY;
  return Object.freeze({
    id: listed.id,
    name: listed.name,
    fictional: listed.fictional,
    agentSimulated: false,
    defaultReason: '',
    goalLabel: '',
    signInRequired: listed.signInRequired,
  });
}

// The companies known on this page: the demo, and the server's list once read.
let known: readonly Company[] = COMPANIES;

export function rememberCompanies(companies: readonly Company[]): void {
  known = companies.some((company) => company.id === DEMO_COMPANY_ID) ? companies : [DEMO_COMPANY, ...companies];
}

export function knownCompanies(): readonly Company[] {
  return known;
}

export function findCompany(id: string): Company | null {
  return known.find((company) => company.id === id) ?? null;
}

// The name to show for a Company_Id. A typed toll-free number's id
// ("number-18005551234") shows as the number; any other id off the list
// shows as itself.
export function companyName(id: string): string {
  const company = findCompany(id);
  if (company !== null) return company.name;
  const typed = /^number-1(\d{3})(\d{3})(\d{4})$/.exec(id);
  return typed === null ? id : `+1 (${typed[1] ?? ''}) ${typed[2] ?? ''}-${typed[3] ?? ''}`;
}

export const REASON_MIN = 1;
export const REASON_MAX = 200;

// Req 7.4: 1 to 200 characters (code points) once leading and trailing
// whitespace is removed.
export function reasonIsValid(reason: string): boolean {
  const length = Array.from(reason.trim()).length;
  return length >= REASON_MIN && length <= REASON_MAX;
}
