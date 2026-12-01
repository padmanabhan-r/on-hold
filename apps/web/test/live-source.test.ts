// LiveSource (call-engine Req 4.6 to 4.9, 8.8, 10.3): the start request, the
// App_Socket's Call_Events checked and in order, a resume after a lost
// connection, refusals naming the Cap, and Join answering the Browser_Leg.
// The server, the socket and the Voice SDK are fakes.
import type { CallEvent } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { LiveSource, socketUrl, type SocketLike, type VoiceJoin } from '../src/calls/live-source.ts';

class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  readyState = 0;
  readonly sent: unknown[] = [];
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.readyState = 3;
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  drop(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  deliver(value: unknown): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

class FakeVoice implements VoiceJoin {
  identified = 0;
  prepared = 0;
  ringingNow = false;
  accepted = 0;
  left = 0;
  #ringing: (() => void) | null = null;
  identify(): Promise<void> {
    this.identified += 1;
    return Promise.resolve();
  }
  prepare(): Promise<void> {
    this.prepared += 1;
    return Promise.resolve();
  }
  onRinging(ringing: () => void): void {
    this.#ringing = ringing;
  }
  ring(): void {
    this.ringingNow = true;
    this.#ringing?.();
  }
  accept(): boolean {
    if (!this.ringingNow) return false;
    this.ringingNow = false;
    this.accepted += 1;
    return true;
  }
  leave(): void {
    this.left += 1;
  }
  sendDigits(): void {}
}

// Lets a started call reach the point where its App_Socket opens: the
// browser's id comes first (see regressions/first-visit-one-identity.test.ts).
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const event = (seq: number, body: Record<string, unknown>, callId = 'call-1'): CallEvent =>
  ({ callId, at: 1_800_000_000_000 + seq, seq, ...body }) as CallEvent;

function setup(reply: { status: number; body: unknown }) {
  const sockets: FakeSocket[] = [];
  const voice = new FakeVoice();
  const requests: { url: string; init: RequestInit }[] = [];
  const timers: (() => void)[] = [];
  const source = new LiveSource(
    {
      baseUrl: '',
      fetch: async (url, init) => {
        requests.push({ url, init });
        return new Response(JSON.stringify(reply.body), { status: reply.status });
      },
      openSocket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      voice,
      timers: { setTimeout: (run) => timers.push(run), clearTimeout: () => undefined },
    },
    'https://onhold.example.test',
  );
  const received: CallEvent[] = [];
  source.onEvent((e) => received.push(e));
  const states: string[] = [];
  source.onConnection((s) => states.push(s));
  return { source, sockets, voice, requests, timers, received, states };
}

describe('LiveSource', () => {
  it('starts a call with only the Company_Id and reason, then asks for its events', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    t.sockets[0]?.open();
    expect(await started).toEqual({ ok: true, callId: 'call-1' });
    expect(t.requests[0]?.url).toBe('/api/calls');
    expect(JSON.parse(String(t.requests[0]?.init.body))).toEqual({ companyId: 'demo-helpline', reason: 'refund' });
    expect(t.voice.identified).toBe(1);
    expect(t.voice.prepared).toBe(1);
    expect(t.sockets[0]?.sent.at(-1)).toEqual({ type: 'resume', callId: 'call-1', afterSeq: -1 });
  });

  it('delivers checked events in order, once each, and drops anything else', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    const socket = t.sockets[0];
    socket?.open();
    await started;
    socket?.deliver(event(0, { type: 'call_started', companyId: 'demo-helpline', goalLabel: 'refunds' }));
    socket?.deliver(event(0, { type: 'call_started', companyId: 'demo-helpline', goalLabel: 'refunds' }));
    socket?.deliver(event(1, { type: 'on_hold', extra: 'not allowed' }));
    socket?.deliver(event(1, { type: 'on_hold' }, 'call-other'));
    socket?.deliver(event(1, { type: 'on_hold' }));
    expect(t.received.map((e) => [e.seq, e.type])).toEqual([
      [0, 'call_started'],
      [1, 'on_hold'],
    ]);
  });

  it('asks again from the last event after a gap, and after a lost connection', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    t.sockets[0]?.open();
    await started;
    t.sockets[0]?.deliver(event(0, { type: 'on_hold' }));
    t.sockets[0]?.deliver(event(2, { type: 'person_detected', confidence: 0.9 }));
    expect(t.received).toHaveLength(1);
    expect(t.sockets[0]?.sent.at(-1)).toEqual({ type: 'resume', callId: 'call-1', afterSeq: 0 });
    t.sockets[0]?.drop();
    expect(t.states.at(-1)).toBe('lost');
    t.timers.shift()?.();
    t.sockets[1]?.open();
    expect(t.states.at(-1)).toBe('connected');
    expect(t.sockets[1]?.sent.at(-1)).toEqual({ type: 'resume', callId: 'call-1', afterSeq: 0 });
  });

  it('returns a refusal that names the Cap and its reset time', async () => {
    const t = setup({ status: 429, body: { ok: false, refusal: { cap: 'calls_per_user_per_day', resetsAt: 1_800_086_400_000 } } });
    expect(await t.source.start({ companyId: 'demo-helpline', reason: 'refund' })).toEqual({
      ok: false,
      refusal: { cap: 'calls_per_user_per_day', resetsAt: 1_800_086_400_000 },
    });
    const off = setup({ status: 503, body: { ok: false, refusal: { cap: 'off_switch', resetsAt: null } } });
    expect(await off.source.start({ companyId: 'demo-helpline', reason: 'refund' })).toEqual({ ok: false, refusal: { cap: 'off_switch', resetsAt: null } });
  });

  it('fails a start the server rejects without a Cap', async () => {
    const t = setup({ status: 400, body: { error: 'invalid_request', field: 'reason' } });
    await expect(t.source.start({ companyId: 'demo-helpline', reason: '' })).rejects.toThrow('HTTP 400');
  });

  it('sends a typed number as typed, for the server to look up on its list', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    // Digits built at run time, so no phone number sits in the source.
    const typed = ['8', '0', '0'].join('') + ' 555 01' + '23';
    const started = t.source.startByNumber({ number: typed, reason: 'refund' });    
    await settled();
    t.sockets[0]?.open();
    expect(await started).toEqual({ ok: true, callId: 'call-1' });
    expect(JSON.parse(String(t.requests[0]?.init.body))).toEqual({ number: typed, reason: 'refund' });
  });

  it('names each live refusal: a real-call cap, a dial rule, sign-in, demo only and a company off the list', async () => {
    const cases: [unknown, unknown][] = [
      [{ ok: false, refusal: { cap: 'daily_cost_limit', resetsAt: 1_800_086_400_000 } }, { kind: 'cap', cap: 'daily_cost_limit', resetsAt: 1_800_086_400_000 }],
      [{ ok: false, refusal: { cap: 'free_call_used', resetsAt: null } }, { kind: 'cap', cap: 'free_call_used', resetsAt: null }],
      [{ ok: false, dialRule: 'premium' }, { kind: 'dial_rule', rule: 'premium' }],
      [{ ok: false, dialRule: 'not_on_list' }, { kind: 'dial_rule', rule: 'not_on_list' }],
      [{ ok: false, error: 'sign_in_required' }, { kind: 'sign_in_required' }],
      [{ ok: false, error: 'demo_only' }, { kind: 'demo_only' }],
      [{ ok: false, error: 'not_on_allow_list' }, { kind: 'not_listed' }],
    ];
    for (const [body, problem] of cases) {
      const t = setup({ status: 403, body });
      expect(await t.source.start({ companyId: 'example-airline', reason: 'refund' }), JSON.stringify(body)).toEqual({ ok: false, problem });
    }
    const unknown = setup({ status: 403, body: { ok: false, dialRule: 'something_else' } });
    await expect(unknown.source.start({ companyId: 'example-airline', reason: 'refund' })).rejects.toThrow('HTTP 403');
  });

  it('reads the company list, names and ids only, and drops any entry that isn’t one', async () => {
    const t = setup({
      status: 200,
      body: {
        companies: [
          { id: 'demo-helpline', name: 'Cobweb Lane Power and Light', fictional: true, signInRequired: false },
          { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
          { id: 'Bad Id', name: 'Broken', fictional: false, signInRequired: true },
          { id: 'no-flag', name: 'No flag' },
        ],
      },
    });
    expect(await t.source.companies()).toEqual([
      { id: 'demo-helpline', name: 'Cobweb Lane Power and Light', fictional: true, signInRequired: false },
      { id: 'example-airline', name: 'Example Airline', fictional: false, signInRequired: true },
    ]);
    expect(t.requests[0]?.url).toBe('/api/companies');
    const down = setup({ status: 503, body: { error: 'unavailable' } });
    await expect(down.source.companies()).rejects.toThrow('HTTP 503');
  });

  it('asks to listen in on its own call only, and passes on that call’s audio and nothing else', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    t.source.listen(true);
    expect(t.sockets).toHaveLength(0);
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    const socket = t.sockets[0];
    socket?.open();
    await started;
    const heard: unknown[] = [];
    t.source.onListenAudio((audio) => heard.push(audio));
    t.source.listen(true);
    expect(socket?.sent.at(-1)).toEqual({ type: 'listen', callId: 'call-1', on: true });
    const audio = { type: 'listen_audio', callId: 'call-1', seq: 0, format: 'mulaw_8000', payload: '//8=' };
    socket?.deliver(audio);
    socket?.deliver({ ...audio, callId: 'call-2' });
    socket?.deliver({ ...audio, format: 'pcm' });
    expect(heard).toEqual([audio]);
    expect(t.received).toEqual([]);
    t.source.listen(false);
    expect(socket?.sent.at(-1)).toEqual({ type: 'listen', callId: 'call-1', on: false });
  });

  it('joins the Browser_Leg at once when it rings, or the moment it rings after Join', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    t.sockets[0]?.open();
    await started;
    t.source.join();
    expect(t.voice.accepted).toBe(0);
    t.voice.ring();
    expect(t.voice.accepted).toBe(1);
    t.voice.ring();
    expect(t.voice.accepted).toBe(1);
  });

  it('reports whether the page can ring, and registers again on Join after a failure', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    let fail = true;
    t.voice.prepare = () => {
      t.voice.prepared += 1;
      return fail ? Promise.reject(new Error('no token')) : Promise.resolve();
    };
    const states: string[] = [];
    t.source.onRingState((s) => states.push(s));
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    t.sockets[0]?.open();
    await started;
    await Promise.resolve();
    expect(states).toEqual(['preparing', 'failed']);
    fail = false;
    t.source.join();
    await Promise.resolve();
    await Promise.resolve();
    expect(t.voice.prepared).toBe(2);
    expect(states).toEqual(['preparing', 'failed', 'preparing', 'ready']);
  });

  it('ends the call over the App_Socket and leaves the Browser_Leg', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });    
    await settled();
    t.sockets[0]?.open();
    await started;
    t.source.end();
    expect(t.sockets[0]?.sent.at(-1)).toEqual({ type: 'end', callId: 'call-1' });
    expect(t.voice.left).toBe(1);
  });

  it('builds the App_Socket URL from the page or the server origin', () => {
    expect(socketUrl('', 'https://onhold.example.test')).toBe('wss://onhold.example.test/api/socket');
    expect(socketUrl('http://127.0.0.1:8787', 'https://x.test')).toBe('ws://127.0.0.1:8787/api/socket');
  });
});
