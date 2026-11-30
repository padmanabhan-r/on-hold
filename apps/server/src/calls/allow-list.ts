// The Allow_List (call-engine Req 5.3 to 5.5; safety.md): Company_Id to the
// Config value that holds the number to dial. It holds only the demo
// helpline. The engine looks a company up at the moment it makes the
// create-call request, so a company taken off the list is never dialled.
import { DEMO_COMPANY, type AllowList } from './state.ts';

export function allowList(numbers: { readonly demoNumber: string }): AllowList {
  const listed: ReadonlyMap<string, string> = new Map([[DEMO_COMPANY, numbers.demoNumber]]);
  return (companyId) => listed.get(companyId) ?? null;
}
