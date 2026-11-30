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
  prepared = 0;
  ringingNow = false;
  accepted = 0;
  left = 0;
  #ringing: (() => void) | null = null;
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
}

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
    t.sockets[0]?.open();
    expect(await started).toEqual({ ok: true, callId: 'call-1' });
    expect(t.requests[0]?.url).toBe('/api/calls');
    expect(JSON.parse(String(t.requests[0]?.init.body))).toEqual({ companyId: 'demo-helpline', reason: 'refund' });
    expect(t.voice.prepared).toBe(1);
    expect(t.sockets[0]?.sent.at(-1)).toEqual({ type: 'resume', callId: 'call-1', afterSeq: -1 });
  });

  it('delivers checked events in order, once each, and drops anything else', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });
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

  it('joins the Browser_Leg at once when it rings, or the moment it rings after Join', async () => {
    const t = setup({ status: 201, body: { ok: true, callId: 'call-1' } });
    const started = t.source.start({ companyId: 'demo-helpline', reason: 'refund' });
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
