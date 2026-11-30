// Endpoint rate limits (call-engine Req 10.3; design.md, "Chosen values";
// task 13: a rate limit on every endpoint): a fixed one-minute window per key. A request over the limit is refused
// with the time the window resets.
export const START_PER_MINUTE_PER_IP = 5;
export const TOKEN_PER_MINUTE_PER_IP = 10;
export const WEBHOOKS_PER_MINUTE = 60;
// The company list, App_Socket upgrades and sign-in, per IP.
export const API_PER_MINUTE_PER_IP = 30;
// Every request of any kind, per IP: pages, clips and webhooks included.
export const REQUESTS_PER_MINUTE_PER_IP = 600;
// Sign-in codes sent to one number (Twilio Verify has its own limit too).
export const CODES_PER_MINUTE_PER_NUMBER = 1;
const WINDOW_MS = 60_000;

export type RateResult = { readonly ok: true } | { readonly ok: false; readonly resetsAt: number };

export class RateLimiter {
  private readonly windows = new Map<string, { startMs: number; count: number }>();
  private readonly limit: number;
  private readonly now: () => number;

  constructor(limit: number, now: () => number) {
    this.limit = limit;
    this.now = now;
  }

  hit(key: string): RateResult {
    const now = this.now();
    let w = this.windows.get(key);
    if (w === undefined || now - w.startMs >= WINDOW_MS) {
      w = { startMs: now, count: 0 };
      this.windows.set(key, w);
      if (this.windows.size > 10_000) this.sweep(now);
    }
    if (w.count >= this.limit) return { ok: false, resetsAt: w.startMs + WINDOW_MS };
    w.count += 1;
    return { ok: true };
  }

  private sweep(now: number): void {
    for (const [key, w] of this.windows) if (now - w.startMs >= WINDOW_MS) this.windows.delete(key);
  }
}
