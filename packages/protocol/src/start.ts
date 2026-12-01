// What the screens send to start a call, and what comes back (Req 2.1, 2.6).
// The request carries a Company_Id, never a number to dial. An optional
// Account_Number (account-number.ts) is used only on this call, only when the
// menu asks for it, and is never stored.
import type { TimeValue } from '@on-hold/menu-map';

export interface StartRequest {
  readonly companyId: string;
  readonly reason: string;
  readonly accountNumber?: string;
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

// Caps the live server adds for real calls (call-engine tasks 13 and 15):
// the daily dollar limit, and the one free real call per verified number.
// Kept apart from StartCap so a screen built before them still compiles; a
// screen that doesn't know one shows its general "couldn't start" line.
export type LiveStartCap = 'daily_cost_limit' | 'free_call_used';
export const LIVE_START_CAPS: readonly LiveStartCap[] = ['daily_cost_limit', 'free_call_used'];
export type AnyStartCap = StartCap | LiveStartCap;

// One plain line naming the cap and when it resets, for every screen.
// `resetsAt` is the reset time already formatted for the reader, or null.
export function startRefusalText(cap: AnyStartCap, resetsAt: string | null): string {
  switch (cap) {
    case 'one_call_per_user':
      return 'You already have a call under way. End it, or wait for it to finish, to start another.';
    case 'calls_per_user_per_day':
      return `You've used today's demo calls. They reset at ${resetsAt ?? 'midnight UTC'}.`;
    case 'calls_per_ip_per_day':
      return `Today's calls from this network are used up. They reset at ${resetsAt ?? 'midnight UTC'}.`;
    case 'company_concurrency':
      return 'This company already has as many calls from On Hold as it takes at once. Try again when one ends.';
    case 'service_minutes_per_day':
      return `On Hold has used all of today's call minutes. They reset at ${resetsAt ?? 'midnight UTC'}.`;
    case 'daily_cost_limit':
      return `On Hold has reached today's spending limit for calls. Calls start again at ${resetsAt ?? 'midnight UTC'}.`;
    case 'free_call_used':
      return "You've used your free call to a real helpline.";
    case 'rate_limit':
      return resetsAt === null ? 'Too many tries in a short time. Try again in a minute.' : `Too many tries in a short time. Try again after ${resetsAt}.`;
    case 'off_switch':
      return 'On Hold has paused new calls for now. Try again later.';
  }
}
