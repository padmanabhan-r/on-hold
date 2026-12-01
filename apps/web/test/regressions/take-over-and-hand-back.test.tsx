// Take over and hand back (owner's request, 1 Dec 2026): on a live call, the
// user can put themselves on the line during the menu or the hold, press the
// menu's keys themselves, and hand the call back so On Hold waits again. The
// recorded demo has no such control. The server, socket and Voice SDK are fakes.
import { DEMO_COMPANY_ID, TAKE_OVER_LIMIT, type CallEvent } from '@on-hold/protocol';
import { emptyTree } from '@on-hold/menu-map';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { createCallState, holdSeconds, reduceCall, type CallState } from '../../src/calls/call-state.ts';
import { LiveSource, type SocketLike, type VoiceJoin } from '../../src/calls/live-source.ts';
import { STATUS_TEXT } from '../../src/calls/status-text.ts';
import { HAND_BACK_BUTTON, KEYPAD_LABEL, TAKE_OVER_BUTTON, TAKING_OVER_TEXT } from '../../src/components/TakeOver.tsx';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

// ---- the call on screen ----------------------------------------------------

const tree = (() => {
  const made = emptyTree('demo-helpline');
  if (!made.ok) throw new Error('empty tree');
  return made.value;
})();

function stamp(seq: number, at: number, body: Record<string, unknown>): CallEvent {
  return { callId: 'call-1', seq, at, ...body } as CallEvent;
}

function feed(state: CallState, bodies: readonly [number, Record<string, unknown>][]): CallState {
  let next = state;
  for (const [at, body] of bodies) next = reduceCall(next, { kind: 'event', event: stamp(next.events.length, at, body) });
  return next;
}

function onHold(): CallState {
  return feed(createCallState({ callId: 'call-1', startTree: tree, now: 0 }), [
    [0, { type: 'call_started', companyId: 'demo-helpline', goalLabel: 'refunds' }],
    [9_000, { type: 'call_answered' }],
    [20_000, { type: 'menu_heard', text: 'For billing, press 2.', confidence: 0.9 }],
    [21_000, { type: 'key_pressed', keys: '2', reason: 'Billing.' }],
    [30_000, { type: 'on_hold' }],
  ]);
}

describe('the call state', () => {
  it('takes a take-over request during the menu or the hold, once, and not before the answer or once a person answered', () => {
    const dialling = feed(createCallState({ callId: 'call-1', startTree: tree, now: 0 }), [[0, { type: 'call_started', companyId: 'demo-helpline', goalLabel: 'refunds' }]]);
    expect(reduceCall(dialling, { kind: 'take_over_requested' })).toBe(dialling);

    const held = onHold();
    const asked = reduceCall(held, { kind: 'take_over_requested' });
    expect(asked.takeOver).toBe('requested');
    expect(reduceCall(asked, { kind: 'take_over_requested' })).toBe(asked);

    const answered = feed(held, [[60_000, { type: 'person_detected', confidence: 0.9 }]]);
    expect(reduceCall(answered, { kind: 'take_over_requested' })).toBe(answered);
  });

  it('puts the user on the line on user_took_over, ending the hold, and back on hold on handed_back', () => {
    let call = reduceCall(onHold(), { kind: 'take_over_requested' });
    call = feed(call, [[40_000, { type: 'user_took_over' }]]);
    expect(call.status).toBe('taken_over');
    expect(call.takeOver).toBe('on_line');
    expect(STATUS_TEXT.taken_over).toBeTruthy();
    call = reduceCall(call, { kind: 'tick', now: 100_000 });
    expect(holdSeconds(call)).toBe(10); // 30 s to 40 s: the minute on the line isn't hold

    call = reduceCall(call, { kind: 'hand_back_requested' });
    expect(call.takeOver).toBe('handing_back');
    call = feed(call, [
      [100_000, { type: 'handed_back' }],
      [100_000, { type: 'on_hold' }],
    ]);
    expect(call.status).toBe('on_hold');
    expect(call.takeOver).toBe('none');
    call = reduceCall(call, { kind: 'tick', now: 105_000 });
    expect(holdSeconds(call)).toBe(15);
  });

  it('goes back to where it was when a take-over never reached the user', () => {
    let call = reduceCall(onHold(), { kind: 'take_over_requested' });
    call = feed(call, [[35_000, { type: 'handed_back' }]]);
    expect(call.status).toBe('on_hold');
    expect(call.takeOver).toBe('none');
  });

  it('allows at most a few take-overs a call', () => {
    let call = onHold();
    for (let i = 0; i < TAKE_OVER_LIMIT; i += 1) {
      call = reduceCall(call, { kind: 'take_over_requested' });
      call = feed(call, [
        [40_000 + i * 10_000, { type: 'user_took_over' }],
        [45_000 + i * 10_000, { type: 'handed_back' }],
        [45_000 + i * 10_000, { type: 'on_hold' }],
      ]);
    }
    expect(reduceCall(call, { kind: 'take_over_requested' }).takeOver).toBe('none');
  });

  it('draws the map up to the take-over and no further', () => {
    let call = reduceCall(onHold(), { kind: 'take_over_requested' });
    call = feed(call, [[40_000, { type: 'user_took_over' }]]);
    const path = call.path;
    call = feed(call, [
      [80_000, { type: 'handed_back' }],
      [80_000, { type: 'on_hold' }],
      [90_000, { type: 'menu_heard', text: 'Press 9 for anything.', confidence: 0.9 }],
      [99_000, { type: 'person_detected', confidence: 0.9 }],
    ]);
    expect(call.path).toEqual(path);
    expect(call.tookOverAt).toBe(40_000);
  });
});

// ---- the live source -------------------------------------------------------

class Socket implements SocketLike {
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
}

class Voice implements VoiceJoin {
  ringingNow = false;
  accepted = 0;
  left = 0;
  readonly digits: string[] = [];
  #ringing: (() => void) | null = null;
  identify = (): Promise<void> => Promise.resolve();
  prepare = (): Promise<void> => Promise.resolve();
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
  sendDigits(digits: string): void {
    this.digits.push(digits);
  }
}

describe('LiveSource', () => {
  async function started() {
    const sockets: Socket[] = [];
    const voice = new Voice();
    const source = new LiveSource(
      {
        baseUrl: '',
        fetch: async () => new Response(JSON.stringify({ ok: true, callId: 'call-1' }), { status: 201 }),
        openSocket: () => {
          const socket = new Socket();
          sockets.push(socket);
          return socket;
        },
        voice,
        timers: { setTimeout: () => undefined, clearTimeout: () => undefined },
      },
      'https://onhold.example.test',
    );
    const done = source.start({ companyId: 'demo-helpline', reason: 'refund' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    sockets[0]?.open();
    await done;
    return { source, socket: sockets[0], voice };
  }

  it('asks the server to take over, answers the ring that follows, and sends the user’s own keys down the line only', async () => {
    const { source, socket, voice } = await started();
    expect(source.takeOver()).toBe(true);
    expect(socket?.sent.at(-1)).toEqual({ type: 'take_over', callId: 'call-1' });
    voice.ring();
    expect(voice.accepted).toBe(1);
    source.sendDigits('5');
    expect(voice.digits).toEqual(['5']);
    expect(socket?.sent.some((m) => JSON.stringify(m).includes('"5"'))).toBe(false);
  });

  it('hands back by asking the server, which drops the leg: the page never hangs up first', async () => {
    const { source, socket, voice } = await started();
    source.takeOver();
    voice.ring();
    source.handBack();
    expect(socket?.sent.at(-1)).toEqual({ type: 'hand_back', callId: 'call-1' });
    expect(voice.left).toBe(0);
  });

  it('refuses to take over while the socket is down', async () => {
    const { source, socket } = await started();
    if (socket !== undefined) socket.readyState = 3;
    expect(source.takeOver()).toBe(false);
  });
});

// ---- the screen ------------------------------------------------------------

async function liveOnHold(options: { live: boolean }) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  if (options.live) {
    source.joinsInBrowser = true;
    source.offerTakeOver();
  }
  renderApp({ source });
  await user.click(screen.getByRole('button', { name: 'Start the sample call' }));
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'call_answered' });
    source.emit({ type: 'on_hold' });
  });
  return { user, source };
}

describe('the live call screen', () => {
  it('offers no take-over on the recorded demo', async () => {
    await liveOnHold({ live: false });
    expect(screen.queryByRole('button', { name: TAKE_OVER_BUTTON })).toBeNull();
  });

  it('takes over on a tap, then shows a keypad and Hand back once the user is on the line', async () => {
    const { user, source } = await liveOnHold({ live: true });
    await user.click(screen.getByRole('button', { name: TAKE_OVER_BUTTON }));
    expect(source.takeOvers).toBe(1);
    expect(screen.getByText(TAKING_OVER_TEXT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: TAKE_OVER_BUTTON })).toBeNull();

    act(() => void source.emit({ type: 'user_took_over' }));
    expect(screen.getByTestId('status-text').textContent).toContain(STATUS_TEXT.taken_over);
    const keypad = screen.getByRole('group', { name: KEYPAD_LABEL });
    await user.click(within(keypad).getByRole('button', { name: '1' }));
    await user.click(within(keypad).getByRole('button', { name: '#' }));
    expect(source.digits).toEqual(['1', '#']);

    await user.click(screen.getByRole('button', { name: HAND_BACK_BUTTON }));
    expect(source.handBacks).toBe(1);
    act(() => {
      source.emit({ type: 'handed_back' });
      source.emit({ type: 'on_hold' });
    });
    expect(screen.queryByRole('group', { name: KEYPAD_LABEL })).toBeNull();
    expect(screen.getByRole('button', { name: TAKE_OVER_BUTTON })).toBeTruthy();
  });

  it('gives way to Join once a person answers', async () => {
    const { source } = await liveOnHold({ live: true });
    act(() => void source.emit({ type: 'person_detected', confidence: 0.95 }));
    expect(screen.queryByRole('button', { name: TAKE_OVER_BUTTON })).toBeNull();
  });
});
