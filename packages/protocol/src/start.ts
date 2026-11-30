// What the screens send to start a call, and what comes back (Req 2.1, 2.6).
// The request carries a Company_Id, never a number to dial.
import type { TimeValue } from '@on-hold/menu-map';

export interface StartRequest {
  readonly companyId: string;
  readonly reason: string;
}

// Each Cap a start request can meet, and the Off_Switch (call-engine Req
// 10.2 to 10.5). `resetsAt` is when the Cap lets a call through again: 00:00
// UTC for the daily Caps, the end of the minute for a rate limit, and null
// where it lifts when a live call ends, or when the service is switched back on.
export type StartCap =
  | 'one_call_per_user'
  | 'calls_per_user_per_day'
  | 'calls_per_ip_per_day'
  | 'company_concurrency'
  | 'service_minutes_per_day'
  | 'rate_limit'
  | 'off_switch';

export const START_CAPS: readonly StartCap[] = [
  'one_call_per_user',
  'calls_per_user_per_day',
  'calls_per_ip_per_day',
  'company_concurrency',
  'service_minutes_per_day',
  'rate_limit',
  'off_switch',
];

export interface StartRefusal {
  readonly cap: StartCap;
  readonly resetsAt: TimeValue | null;
}

export type StartResult =
  | { readonly ok: true; readonly callId: string }
  | { readonly ok: false; readonly refusal: StartRefusal };
