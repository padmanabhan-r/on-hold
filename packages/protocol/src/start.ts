// What the screens send to start a call, and what comes back (Req 2.1, 2.6).
// The request carries a Company_Id, never a number to dial.
import type { TimeValue } from '@on-hold/menu-map';

export interface StartRequest {
  readonly companyId: string;
  readonly reason: string;
}

export interface StartRefusal {
  readonly cap: 'calls_per_user_per_day' | 'service_minutes_per_day' | 'rate_limit';
  readonly resetsAt: TimeValue;
}

export type StartResult =
  | { readonly ok: true; readonly callId: string }
  | { readonly ok: false; readonly refusal: StartRefusal };
