// Regression, from a real call on a phone (docs/runs.md, 1 Dec 2026): on a
// first visit the browser has no Anonymous_Id cookie yet, and starting a call
// sent the token request and the start request at once, with the App_Socket
// beside them. The server gives every request that comes without the cookie
// a new id, so the call belonged to one id while the page registered for the
// Browser_Leg under another and its socket carried whichever cookie came back
// last. The page never got the call's events (it stayed on "Connecting") and
// the Browser_Leg rang an identity no page had registered: the call ended
// missed less than a second after it rang.
//
// The fake below answers the way the server does: a request without the
// cookie is given a new id, and the browser keeps the cookie that arrived
// last. The token request is the slower one, as it was on the phone.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveSource, type SocketLike } from '../../src/calls/live-source.ts';
import { twilioVoiceJoin } from '../../src/calls/voice-join.ts';

const registered = vi.hoisted(() => [] as string[]);

vi.mock('@twilio/voice-sdk', () => ({
  Device: class {
    readonly #token: string;
    constructor(token: string) {
      this.#token = token;
    }
    on(): void {
      /* no call rings in this test */
    }
    updateToken(): void {
      /* not needed */
    }
    register(): Promise<void> {
      registered.push(this.#token.replace(/^token-for-/, ''));
      return Promise.resolve();
    }
  },
}));

// The browser's cookie jar and the server's Anonymous_Id rule.
class FirstVisit {
  cookie: string | null = null;
  readonly issued: string[] = [];
  callOwner: string | null = null;
  // Token requests to refuse before giving an id, as a rate limit does.
  tokenRefusals = 0;

  // The id a request is served as: the cookie it carried, or a new one.
  serve(sent: string | null): { id: string; isNew: boolean } {
    if (sent !== null) return { id: sent, isNew: false };
    const id = `anon-${this.issued.length + 1}`;
    this.issued.push(id);
    return { id, isNew: true };
  }

  readonly fetch = async (url: string): Promise<Response> => {
    if (url === '/api/token' && this.tokenRefusals > 0) {
      this.tokenRefusals -= 1;
      return new Response(JSON.stringify({ error: 'rate_limit' }), { status: 429 });
    }
    const sent = this.cookie;
    const { id, isNew } = this.serve(sent);
    // The start request comes back first, the token request later.
    await new Promise((resolve) => setTimeout(resolve, url === '/api/token' ? 15 : 5));
    if (isNew) this.cookie = id;
    if (url === '/api/calls') {
      this.callOwner = id;
      return new Response(JSON.stringify({ ok: true, callId: 'call-1' }), { status: 201 });
    }
    if (url === '/api/token') return new Response(JSON.stringify({ token: `token-for-${id}`, identity: id }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
}

class Socket implements SocketLike {
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  readyState = 0;
  readonly sent: unknown[] = [];
  // The id the browser's cookie held when this socket was opened, if any.
  readonly as: string | null;
  constructor(as: string | null) {
    this.as = as;
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.readyState = 3;
  }
}

function page(browser: FirstVisit) {
  const sockets: Socket[] = [];
  const source = new LiveSource(
    {
      baseUrl: '',
      fetch: browser.fetch,
      openSocket: () => {
        // The server refuses an App_Socket that brings no cookie.
        const socket = new Socket(browser.cookie);
        sockets.push(socket);
        setTimeout(() => {
          if (socket.as === null) {
            socket.readyState = 3;
            socket.onclose?.();
          } else {
            socket.readyState = 1;
            socket.onopen?.();
          }
        }, 1);
        return socket;
      },
      voice: twilioVoiceJoin('', browser.fetch),
      timers: { setTimeout: (run) => setTimeout(run, 1), clearTimeout: (h) => clearTimeout(h as number) },
    },
    'https://onhold.example.test',
  );
  return { source, sockets };
}

// Starts the call and waits for the page to register and its App_Socket to
// ask for the call's events.
async function startAndFollow(browser: FirstVisit) {
  const { source, sockets } = page(browser);
  expect(await source.start({ companyId: 'demo-helpline', reason: 'refund' })).toEqual({ ok: true, callId: 'call-1' });
  await vi.waitFor(() => expect(registered).toHaveLength(1));
  const open = await vi.waitFor(() => {
    const socket = sockets.find((s) => s.readyState === 1);
    expect(socket).toBeDefined();
    return socket as Socket;
  });
  await vi.waitFor(() => expect(open.sent).toContainEqual({ type: 'resume', callId: 'call-1', afterSeq: -1 }));
  source.close();
  return { open, sockets };
}

describe('a first visit starts its call under one Anonymous_Id', () => {
  beforeEach(() => {
    registered.length = 0;
  });

  it('gives the call, the Browser_Leg registration and the App_Socket the same id', async () => {
    const browser = new FirstVisit();
    const { open, sockets } = await startAndFollow(browser);
    expect(browser.issued).toEqual(['anon-1']);
    expect(browser.callOwner).toBe('anon-1');
    expect(registered).toEqual(['anon-1']);
    expect(open.as).toBe('anon-1');
    // No App_Socket went out before the id existed, to be refused.
    expect(sockets.every((s) => s.as === 'anon-1')).toBe(true);
  });

  it('lets the start request give the id when the token request fails, and follows it', async () => {
    const browser = new FirstVisit();
    browser.tokenRefusals = 1;
    const { open, sockets } = await startAndFollow(browser);
    expect(browser.issued).toEqual(['anon-1']);
    expect(browser.callOwner).toBe('anon-1');
    expect(registered).toEqual(['anon-1']);
    expect(open.as).toBe('anon-1');
    expect(sockets.every((s) => s.as === 'anon-1')).toBe(true);
  });
});
