// A Storage held in memory. With `failWrites` set, setItem throws the way a
// full or private-mode localStorage does.
export class FakeStorage implements Storage {
  // Storage's own index signature, which nothing here uses.
  [name: string]: unknown;
  readonly #items = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.#items.size;
  }

  key(index: number): string | null {
    return [...this.#items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.#items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.#items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.#items.delete(key);
  }

  clear(): void {
    this.#items.clear();
  }

  keys(): string[] {
    return [...this.#items.keys()];
  }
}
