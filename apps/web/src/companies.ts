// The companies the app offers (Req 7.5). Until the server's allow-list
// exists, the list holds only the Demo_Company. A company is a name in plain
// text, never a logo, and the browser never holds a number to dial.
import { DEMO_COMPANY_ID, DEMO_COMPANY_NAME, DEMO_GOAL_LABEL } from '@on-hold/protocol';

export interface Company {
  readonly id: string;
  readonly name: string;
  readonly fictional: boolean;
  readonly agentSimulated: boolean;
  readonly defaultReason: string; // 1 to 200 characters (Req 7.2)
  readonly goalLabel: string;
}

export const DEMO_COMPANY: Company = Object.freeze({
  id: DEMO_COMPANY_ID,
  name: DEMO_COMPANY_NAME,
  fictional: true,
  agentSimulated: true,
  defaultReason: 'I was charged twice for my October bill and need a refund.',
  goalLabel: DEMO_GOAL_LABEL,
});

export const COMPANIES: readonly Company[] = Object.freeze([DEMO_COMPANY]);

export function findCompany(id: string): Company | null {
  return COMPANIES.find((company) => company.id === id) ?? null;
}

// The name to show for a Company_Id; an id off the list shows as itself.
export function companyName(id: string): string {
  return findCompany(id)?.name ?? id;
}

export const REASON_MIN = 1;
export const REASON_MAX = 200;

// Req 7.4: 1 to 200 characters (code points) once leading and trailing
// whitespace is removed.
export function reasonIsValid(reason: string): boolean {
  const length = Array.from(reason.trim()).length;
  return length >= REASON_MIN && length <= REASON_MAX;
}
