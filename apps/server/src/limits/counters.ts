// The Cap counters' store (call-engine Req 10.6; tech.md: in memory until
// deploy, DynamoDB after). Each counter is a number under a key that is
// added to atomically and forgotten after its expiry time. The memory store
// is what runs on a laptop, and a restart resets it; the DynamoDB store in
// dynamo-counters.ts is the same interface over one table with TTL.
export interface CounterStore {
  // Adds `by` (which may be negative) to the counter and returns its new value.
  add(key: string, by: number, expiresAtMs: number): Promise<number>;
  // The counter's value, 0 when it is unset or expired.
  get(key: string): Promise<number>;
  // Sets a counter outright (the admin's off switch).
  set(key: string, value: number, expiresAtMs: number): Promise<void>;
}

export class MemoryCounterStore implements CounterStore {
  private readonly values = new Map<string, { value: number; expiresAtMs: number }>();
  private readonly now: () => number;

  constructor(now: () => number) {
    this.now = now;
  }

  private live(key: string): { value: number; expiresAtMs: number } | undefined {
    const entry = this.values.get(key);
    if (entry !== undefined && entry.expiresAtMs <= this.now()) {
      this.values.delete(key);
      return undefined;
    }
    return entry;
  }

  add(key: string, by: number, expiresAtMs: number): Promise<number> {
    const value = (this.live(key)?.value ?? 0) + by;
    this.values.set(key, { value, expiresAtMs: Math.max(expiresAtMs, this.live(key)?.expiresAtMs ?? 0) });
    if (this.values.size > 50_000) this.sweep();
    return Promise.resolve(value);
  }

  get(key: string): Promise<number> {
    return Promise.resolve(this.live(key)?.value ?? 0);
  }

  set(key: string, value: number, expiresAtMs: number): Promise<void> {
    this.values.set(key, { value, expiresAtMs });
    return Promise.resolve();
  }

  private sweep(): void {
    const now = this.now();
    for (const [key, entry] of this.values) if (entry.expiresAtMs <= now) this.values.delete(key);
  }
}
