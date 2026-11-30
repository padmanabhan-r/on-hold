// The daily Caps (call-engine Req 10.3, 10.6; design.md, "Chosen values"):
// calls per Anonymous_Id, calls per IP address and the whole service's call
// minutes, each per UTC day. Held in memory, so a restart resets them
// (tech.md); Twilio's TimeLimit stays the hard backstop on every call.
// A day's counters reset at 00:00 UTC.
import { CALL_LENGTH_CAP_MS } from '../calls/state.ts';

export const CALLS_PER_USER_PER_DAY = 20;
export const CALLS_PER_IP_PER_DAY = 40;
export const SERVICE_MINUTES_PER_DAY = 120;
const CALL_LENGTH_CAP_MIN = Math.ceil(CALL_LENGTH_CAP_MS / 60_000);

export type DailyCap = 'calls_per_user_per_day' | 'calls_per_ip_per_day' | 'service_minutes_per_day';

export interface CapRefusal {
  readonly cap: DailyCap;
  readonly resetsAt: number;
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// The next 00:00 UTC after `ms`.
export function nextUtcMidnight(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

export class DailyCaps {
  private day = '';
  private readonly perUser = new Map<string, number>();
  private readonly perIp = new Map<string, number>();
  private serviceMinutes = 0;
  // Minutes held for calls still live: each holds the Call_Length_Cap until it ends.
  private readonly held = new Map<string, number>();
  private readonly now: () => number;

  constructor(now: () => number) {
    this.now = now;
  }

  private roll(): void {
    const today = utcDay(this.now());
    if (today === this.day) return;
    this.day = today;
    this.perUser.clear();
    this.perIp.clear();
    // Calls still live carry their held minutes into the new day.
    this.serviceMinutes = [...this.held.values()].reduce((a, b) => a + b, 0);
  }

  // The first Cap this start would pass, or null.
  check(anonId: string, ip: string): CapRefusal | null {
    this.roll();
    const resetsAt = nextUtcMidnight(this.now());
    if ((this.perUser.get(anonId) ?? 0) >= CALLS_PER_USER_PER_DAY) return { cap: 'calls_per_user_per_day', resetsAt };
    if ((this.perIp.get(ip) ?? 0) >= CALLS_PER_IP_PER_DAY) return { cap: 'calls_per_ip_per_day', resetsAt };
    if (this.serviceMinutes + CALL_LENGTH_CAP_MIN > SERVICE_MINUTES_PER_DAY) return { cap: 'service_minutes_per_day', resetsAt };
    return null;
  }

  // An accepted start: counts it and holds the Call_Length_Cap of minutes.
  started(callId: string, anonId: string, ip: string): void {
    this.roll();
    this.perUser.set(anonId, (this.perUser.get(anonId) ?? 0) + 1);
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
    this.held.set(callId, CALL_LENGTH_CAP_MIN);
    this.serviceMinutes += CALL_LENGTH_CAP_MIN;
  }

  // The call ended: its held minutes give way to the minutes it lasted.
  ended(callId: string, lastedMs: number): void {
    this.roll();
    const held = this.held.get(callId);
    if (held === undefined) return;
    this.held.delete(callId);
    const used = Math.min(CALL_LENGTH_CAP_MIN, Math.ceil(Math.max(0, lastedMs) / 60_000));
    this.serviceMinutes = Math.max(0, this.serviceMinutes - held + used);
  }

  // A start that was counted but placed no call.
  released(callId: string): void {
    this.ended(callId, 0);
  }

  get minutesToday(): number {
    this.roll();
    return this.serviceMinutes;
  }
}
