// Runs public/sw.js in a node:vm context with in-memory stand-ins for the
// browser's `self`, `caches`, `clients` and `fetch`, so tests can fire the
// worker's events and look at what it cached, fetched and opened. The worker
// itself runs unchanged.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, Script } from 'node:vm';

// Under jsdom, `URL` is jsdom's, which node:url's fileURLToPath does not accept.
const swPath = join(import.meta.dirname, '../../public/sw.js');

export const ORIGIN = 'https://on-hold.test';

// What the network answers for a URL, or 'offline' to make the fetch fail.
export type Network = (url: string) => Response | 'offline';

type Listener = (event: unknown) => void;

function keyOf(request: string | { readonly url: string }): string {
  return new URL(typeof request === 'string' ? request : request.url, ORIGIN).href;
}

export class FakeCache {
  readonly entries = new Map<string, Response>();
  private readonly fetchFn: (input: string) => Promise<Response>;

  constructor(fetchFn: (input: string) => Promise<Response>) {
    this.fetchFn = fetchFn;
  }

  async match(request: string | { url: string }): Promise<Response | undefined> {
    return this.entries.get(keyOf(request))?.clone();
  }

  async put(request: string | { url: string }, response: Response): Promise<void> {
    this.entries.set(keyOf(request), response);
  }

  async addAll(requests: readonly string[]): Promise<void> {
    const responses = await Promise.all(requests.map((request) => this.fetchFn(request)));
    responses.forEach((response, index) => {
      if (!response.ok) throw new TypeError(`addAll: ${requests[index]} answered ${response.status}`);
    });
    responses.forEach((response, index) => this.entries.set(keyOf(requests[index] ?? ''), response));
  }
}

export class FakeCacheStorage {
  readonly caches = new Map<string, FakeCache>();
  private readonly fetchFn: (input: string) => Promise<Response>;

  constructor(fetchFn: (input: string) => Promise<Response>) {
    this.fetchFn = fetchFn;
  }

  async has(name: string): Promise<boolean> {
    return this.caches.has(name);
  }

  async open(name: string): Promise<FakeCache> {
    let cache = this.caches.get(name);
    if (cache === undefined) {
      cache = new FakeCache(this.fetchFn);
      this.caches.set(name, cache);
    }
    return cache;
  }

  async delete(name: string): Promise<boolean> {
    return this.caches.delete(name);
  }

  async keys(): Promise<string[]> {
    return [...this.caches.keys()];
  }

  async match(request: string | { url: string }): Promise<Response | undefined> {
    for (const cache of this.caches.values()) {
      const found = await cache.match(request);
      if (found !== undefined) return found;
    }
    return undefined;
  }
}

export class FakeWindowClient {
  readonly messages: unknown[] = [];
  focused = false;

  postMessage(message: unknown): void {
    this.messages.push(message);
  }

  async focus(): Promise<this> {
    this.focused = true;
    return this;
  }
}

export class FakeClients {
  readonly windows: FakeWindowClient[] = [];
  readonly opened: string[] = [];
  readonly matchAllOptions: unknown[] = [];
  claimed = false;

  async matchAll(options: unknown): Promise<FakeWindowClient[]> {
    this.matchAllOptions.push(options);
    return [...this.windows];
  }

  async openWindow(url: string): Promise<null> {
    this.opened.push(url);
    return null;
  }

  async claim(): Promise<void> {
    this.claimed = true;
  }
}

export interface FakeNotification {
  readonly data: unknown;
  closed: boolean;
  close(): void;
}

export interface FiredEvent {
  // The response given to respondWith, if the worker gave one.
  readonly response: Response | undefined;
  readonly respondedWith: boolean;
}

export interface SwHarness {
  readonly caches: FakeCacheStorage;
  readonly clients: FakeClients;
  readonly fetched: string[];
  setNetwork(network: Network): void;
  fire(type: string, fields?: Record<string, unknown>): Promise<FiredEvent>;
  fetchEvent(path: string, mode?: 'navigate' | 'cors' | 'no-cors' | 'same-origin', method?: string): Promise<FiredEvent>;
}

export function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
}

export function textResponse(body: string, contentType = 'text/plain'): Response {
  return new Response(body, { headers: { 'content-type': contentType } });
}

export function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
}

export function createSwHarness(initialNetwork: Network): SwHarness {
  let network = initialNetwork;
  const fetched: string[] = [];
  const fetchFn = async (input: string | { url: string }): Promise<Response> => {
    const url = keyOf(input);
    fetched.push(url);
    const answer = network(url);
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return answer;
  };
  const caches = new FakeCacheStorage(fetchFn);
  const clients = new FakeClients();
  const listeners = new Map<string, Listener[]>();
  const self = {
    location: new URL('/sw.js', ORIGIN),
    clients,
    addEventListener(type: string, listener: Listener): void {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
  };
  const context = createContext({ self, caches, fetch: fetchFn, Response, URL, console });
  new Script(readFileSync(swPath, 'utf8'), { filename: swPath }).runInContext(context);

  async function fire(type: string, fields: Record<string, unknown> = {}): Promise<FiredEvent> {
    const pending: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    const event = {
      ...fields,
      waitUntil(promise: Promise<unknown>): void {
        pending.push(promise);
      },
      respondWith(promise: Promise<Response>): void {
        response = promise;
      },
    };
    for (const listener of listeners.get(type) ?? []) listener(event);
    const answered = response === undefined ? undefined : await response;
    // waitUntil may be called while the response is being made, so wait until
    // no new promise has been added.
    for (let seen = -1; seen !== pending.length; ) {
      seen = pending.length;
      await Promise.all(pending);
    }
    return { response: answered, respondedWith: response !== undefined };
  }

  return {
    caches,
    clients,
    fetched,
    setNetwork(next: Network): void {
      network = next;
    },
    fire,
    fetchEvent(path, mode = 'cors', method = 'GET') {
      return fire('fetch', { request: { url: new URL(path, ORIGIN).href, mode, method } });
    },
  };
}

export function fakeNotification(data: unknown): FakeNotification {
  return {
    data,
    closed: false,
    close() {
      this.closed = true;
    },
  };
}
