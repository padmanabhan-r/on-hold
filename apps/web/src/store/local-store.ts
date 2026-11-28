// The Local_Store (Req 8.1 to 8.5, 8.12): saved Menu_Trees and Past_Calls in
// the browser's storage. It takes a `Storage`, so tests pass one that fails.
// Every write reports whether it worked; nothing here throws.
import { emptyTree, loadTree, serializeTree, type MenuTree } from '@on-hold/menu-map';
import { parsePastCall, withPastCall, type PastCall } from './past-calls.ts';

export const TREE_KEY_PREFIX = 'on-hold:v1:tree:';
export const PAST_CALLS_KEY = 'on-hold:v1:past-calls';

export interface LoadedTree {
  readonly tree: MenuTree;
  readonly cleared: boolean; // a stored tree couldn't be read and was removed
}

export interface LoadedPastCalls {
  readonly calls: readonly PastCall[]; // oldest first
  readonly cleared: boolean; // at least one entry couldn't be read and was removed
}

export interface SavedTrees {
  readonly trees: readonly MenuTree[]; // in Company_Id order
  readonly cleared: boolean;
}

function newTree(companyId: string): MenuTree {
  const result = emptyTree(companyId);
  if (!result.ok) throw new Error(`Not a valid Company_Id: ${result.error.rule}`);
  return result.value;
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

  // The tree stored for a company, or an empty one. A tree the Loader
  // rejects, or one stored under another company's key, is removed (Req 8.3, 8.4).
  loadTree(companyId: string): LoadedTree {
    const key = TREE_KEY_PREFIX + companyId;
    const text = this.#get(key);
    if (text === null) return { tree: newTree(companyId), cleared: false };
    const loaded = loadTree(text);
    if (loaded.ok && loaded.value.companyId === companyId) return { tree: loaded.value, cleared: false };
    this.#remove(key);
    return { tree: newTree(companyId), cleared: true };
  }

  // Replaces any tree stored for the tree's company (Req 8.1).
  saveTree(tree: MenuTree): boolean {
    return this.#set(TREE_KEY_PREFIX + tree.companyId, serializeTree(tree));
  }

  // Every stored tree that loads; the others are removed (Req 8.4, 8.6).
  savedTrees(): SavedTrees {
    let cleared = false;
    const trees: MenuTree[] = [];
    const ids = this.#keys()
      .filter((key) => key.startsWith(TREE_KEY_PREFIX))
      .map((key) => key.slice(TREE_KEY_PREFIX.length))
      .sort();
    for (const id of ids) {
      const valid = emptyTree(id).ok;
      if (!valid) {
        this.#remove(TREE_KEY_PREFIX + id);
        cleared = true;
        continue;
      }
      const loaded = this.loadTree(id);
      if (loaded.cleared) cleared = true;
      else trees.push(loaded.tree);
    }
    return { trees, cleared };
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

  // Removes every saved tree and Past_Call (Req 8.12).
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
