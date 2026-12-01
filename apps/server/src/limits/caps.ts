// The Caps (call-engine Req 10.3 to 10.6, with the owner's values from task
// 13): what keeps On Hold free for judges without running up a bill.
// - Demo calls: 3 a day per browser (Anonymous_Id) and 6 a day per IP address.
// - The whole service: 60 minutes of calls a day. A starting call holds its
//   Call_Length_Cap of minutes until it ends, then counts the minutes it lasted.
// - Real helplines: one free call per verified phone number (the owner's
//   account is exempt); one live call per account is the engine's own rule.
// - The daily dollar limit: once the day's measured Twilio cost reaches the
//   limit in Config, every new call is refused until 00:00 UTC.
// - The admin's off switch, a counter an admin sets in the store.
// The counters sit behind CounterStore: in memory until deploy (a restart
// resets them), DynamoDB after. Daily counters reset at 00:00 UTC. Twilio's
// TimeLimit stays the hard backstop on every call.
import type { CounterStore } from './counters.ts';

export const DEMO_CALLS_PER_BROWSER_PER_DAY = 3;
export const DEMO_CALLS_PER_IP_PER_DAY = 6;
export const SERVICE_MINUTES_PER_DAY = 60;
export const FREE_REAL_CALLS_PER_NUMBER = 1;
export const DAILY_TWILIO_LIMIT_USD = 1;
// The admin's off switch: any value above 0 under this key refuses every new call.
export const OFF_SWITCH_KEY = 'switch#off';

export type CapName =
  | 'calls_per_user_per_day'
  | 'calls_per_ip_per_day'
  | 'service_minutes_per_day'
  | 'daily_cost_limit'
  | 'free_call_used'
  | 'off_switch';

export interface CapRefusal {
  readonly cap: CapName;
  readonly resetsAt: number | null;
}

export interface CapSettings {
  readonly demoPerBrowserPerDay: number;
  readonly demoPerIpPerDay: number;
  readonly serviceMinutesPerDay: number;
  readonly freeRealCallsPerNumber: number;
  readonly dailyTwilioLimitUsd: number;
}

export const DEFAULT_CAPS: CapSettings = {
  demoPerBrowserPerDay: DEMO_CALLS_PER_BROWSER_PER_DAY,
  demoPerIpPerDay: DEMO_CALLS_PER_IP_PER_DAY,
  serviceMinutesPerDay: SERVICE_MINUTES_PER_DAY,
  freeRealCallsPerNumber: FREE_REAL_CALLS_PER_NUMBER,
  dailyTwilioLimitUsd: DAILY_TWILIO_LIMIT_USD,
};

// Who a start counts against: a demo caller by browser and IP, or a signed-in account.
// The owner (OWNER_PHONE_NUMBER) is outside the daily caps (owner's decision, 1 Dec
// 2026): only the off switch stops them, and their calls use none of the service's
// daily minutes or dollars, so the owner's testing never takes the judges' allowance.
export type CapSubject =
  | { readonly kind: 'demo'; readonly anonId: string; readonly ip: string }
  | { readonly kind: 'real'; readonly accountId: string; readonly exempt: boolean }
  | { readonly kind: 'owner'; readonly accountId: string };

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// The next 00:00 UTC after `ms`.
export function nextUtcMidnight(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

const DAY_MS = 24 * 60 * 60 * 1000;
// The free real call is counted for as long as an account is kept.
const FREE_CALL_KEEP_MS = 400 * DAY_MS;
const MICROS = 1_000_000;

interface Held {
  readonly day: string;
  readonly dayEndMs: number;
  readonly minutes: number;
  readonly subject: CapSubject;
}

export class Caps {
  private readonly store: CounterStore;
  private readonly now: () => number;
  private readonly settings: CapSettings;
  // Minutes held for calls still live, by callId. In memory: after a restart
  // the minutes a live call held stay counted, which errs on the safe side.
  private readonly held = new Map<string, Held>();
  // The owner's calls, by callId, with when they started: their Twilio cost is
  // not counted to the day (Twilio prices a call within hours; kept a day).
  private readonly ownerCalls = new Map<string, number>();

  constructor(store: CounterStore, now: () => number, settings: CapSettings = DEFAULT_CAPS) {
    this.store = store;
    this.now = now;
    this.settings = settings;
  }

  private keys(day: string): { minutes: string; cost: string } {
    return { minutes: `minutes#${day}`, cost: `twilio-usd-micros#${day}` };
  }

  // The first Cap this start would pass, or null. `callMinutes` is the call's Call_Length_Cap.
  async check(subject: CapSubject, callMinutes: number): Promise<CapRefusal | null> {
    const now = this.now();
    const day = utcDay(now);
    const resetsAt = nextUtcMidnight(now);
    const keys = this.keys(day);
    if ((await this.store.get(OFF_SWITCH_KEY)) > 0) return { cap: 'off_switch', resetsAt: null };
    if (subject.kind === 'owner') return null;
    if ((await this.store.get(keys.cost)) >= Math.round(this.settings.dailyTwilioLimitUsd * MICROS)) return { cap: 'daily_cost_limit', resetsAt };
    if (subject.kind === 'demo') {
      if ((await this.store.get(`browser#${day}#${subject.anonId}`)) >= this.settings.demoPerBrowserPerDay) return { cap: 'calls_per_user_per_day', resetsAt };
      if ((await this.store.get(`ip#${day}#${subject.ip}`)) >= this.settings.demoPerIpPerDay) return { cap: 'calls_per_ip_per_day', resetsAt };
    } else if (!subject.exempt && (await this.store.get(`free#${subject.accountId}`)) >= this.settings.freeRealCallsPerNumber) {
      return { cap: 'free_call_used', resetsAt: null };
    }
    if ((await this.store.get(keys.minutes)) + callMinutes > this.settings.serviceMinutesPerDay) return { cap: 'service_minutes_per_day', resetsAt };
    return null;
  }

  // An accepted start: counts it and holds its minutes.
  async started(callId: string, subject: CapSubject, callMinutes: number): Promise<void> {
    const now = this.now();
    const day = utcDay(now);
    const dayEndMs = nextUtcMidnight(now) + DAY_MS;
    if (subject.kind === 'owner') {
      for (const [id, at] of this.ownerCalls) if (at < now - DAY_MS) this.ownerCalls.delete(id);
      this.ownerCalls.set(callId, now);
      return;
    }
    this.held.set(callId, { day, dayEndMs, minutes: callMinutes, subject });
    await this.store.add(this.keys(day).minutes, callMinutes, dayEndMs);
    if (subject.kind === 'demo') {
      await this.store.add(`browser#${day}#${subject.anonId}`, 1, dayEndMs);
      await this.store.add(`ip#${day}#${subject.ip}`, 1, dayEndMs);
    } else if (!subject.exempt) {
      await this.store.add(`free#${subject.accountId}`, 1, now + FREE_CALL_KEEP_MS);
    }
  }

  // The call ended: its held minutes give way to the minutes it lasted.
  async ended(callId: string, lastedMs: number): Promise<void> {
    const held = this.held.get(callId);
    if (held === undefined) return;
    this.held.delete(callId);
    const used = Math.min(held.minutes, Math.ceil(Math.max(0, lastedMs) / 60_000));
    if (used !== held.minutes) await this.store.add(this.keys(held.day).minutes, used - held.minutes, held.dayEndMs);
  }

  // A start that was counted but placed no call: its minutes and a real
  // account's free call are given back.
  async released(callId: string): Promise<void> {
    const held = this.held.get(callId);
    await this.ended(callId, 0);
    if (held?.subject.kind === 'real' && !held.subject.exempt) {
      await this.store.add(`free#${held.subject.accountId}`, -1, this.now() + FREE_CALL_KEEP_MS);
    }
  }

  // Twilio's cost of a call, counted to the UTC day the call was placed: its
  // Cost_Lines' estimate when it ends, then the difference once Twilio prices it.
  async addTwilioCost(callCreatedAtMs: number, usd: number, callId?: string): Promise<void> {
    if (!Number.isFinite(usd) || usd === 0) return;
    if (callId !== undefined && this.ownerCalls.has(callId)) return;
    await this.store.add(this.keys(utcDay(callCreatedAtMs)).cost, Math.round(usd * MICROS), nextUtcMidnight(callCreatedAtMs) + DAY_MS);
  }

  async minutesToday(): Promise<number> {
    return this.store.get(this.keys(utcDay(this.now())).minutes);
  }

  async twilioUsdToday(): Promise<number> {
    return (await this.store.get(this.keys(utcDay(this.now())).cost)) / MICROS;
  }
}
