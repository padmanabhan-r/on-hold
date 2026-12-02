// The Local_Store (Req 8.2 to 8.5, 8.12): Past_Calls in the browser's
// storage. It takes a `Storage`, so tests pass one that fails. Every write
// reports whether it worked; nothing here throws.
//
// Menus are no longer saved (owner, 2 Dec 2026): each call's map is its own,
// kept with its Past_Call. Menu trees an older version saved under
// TREE_KEY_PREFIX are never read; forgetting removes them with the rest.
import { parsePastCall, withPastCall, type PastCall } from './past-calls.ts';

export const TREE_KEY_PREFIX = 'on-hold:v1:tree:';
export const PAST_CALLS_KEY = 'on-hold:v1:past-calls';

export interface LoadedPastCalls {
  readonly calls: readonly PastCall[]; // oldest first
  readonly cleared: boolean; // at least one entry couldn't be read and was removed
}

export class LocalStore {
  readonly #storage: Storage | null;

  // `null` when the browser gives no storage at all: reads find nothing and
  // writes fail.
  constructor(storage: Storage | null) {
    this.#storage = storage;
  }

  #get(key: string): string | null {
    try {
      return this.#storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  #set(key: string, value: string): boolean {
    if (this.#storage === null) return false;
    try {
      this.#storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  #remove(key: string): void {
    try {
      this.#storage?.removeItem(key);
    } catch {
      // Nothing more can be done; the next read tries again.
    }
  }

  #keys(): string[] {
    const storage = this.#storage;
    if (storage === null) return [];
    try {
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key !== null) keys.push(key);
      }
      return keys;
    } catch {
      return [];
    }
  }

  // Past_Calls oldest first. Entries that can't be read are removed (Req 8.4).
  readPastCalls(): LoadedPastCalls {
    const text = this.#get(PAST_CALLS_KEY);
    if (text === null) return { calls: [], cleared: false };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = null;
    }
    if (!Array.isArray(raw)) {
      this.#remove(PAST_CALLS_KEY);
      return { calls: [], cleared: true };
    }
    const calls = raw.map(parsePastCall).filter((call): call is PastCall => call !== null);
    if (calls.length === raw.length) return { calls, cleared: false };
    if (calls.length === 0) this.#remove(PAST_CALLS_KEY);
    else this.#set(PAST_CALLS_KEY, JSON.stringify(calls));
    return { calls, cleared: true };
  }

  // Adds or updates a Past_Call, keeping the newest 50 (Req 8.2).
  savePastCall(call: PastCall): boolean {
    const { calls } = this.readPastCalls();
    return this.#set(PAST_CALLS_KEY, JSON.stringify(withPastCall(calls, call)));
  }

  // Removes every Past_Call, and any menu tree an older version saved (Req 8.12).
  forgetAll(): void {
    for (const key of this.#keys()) {
      if (key.startsWith(TREE_KEY_PREFIX) || key === PAST_CALLS_KEY) this.#remove(key);
    }
  }
}

// The page's localStorage, or null where reading it throws (some private modes).
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
