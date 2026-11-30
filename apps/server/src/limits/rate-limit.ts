// Endpoint rate limits (call-engine Req 10.3; design.md, "Chosen values"):
// a fixed one-minute window per key. A request over the limit is refused
// with the time the window resets.
export const START_PER_MINUTE_PER_IP = 5;
export const TOKEN_PER_MINUTE_PER_IP = 10;
export const WEBHOOKS_PER_MINUTE = 60;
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
