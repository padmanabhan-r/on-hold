// Listen in (call-engine task 16): a toggle on a live call from dialling
// until the join; it asks the server for the call's audio and plays it about
// half a second behind, receive-only. The source and the audio output are fakes.
import { DEMO_COMPANY_ID, LISTEN_SAMPLE_RATE, type ListenAudio } from '@on-hold/protocol';
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { base64Bytes, createListenPlayer, LISTEN_DELAY_S, type PlayerContext } from '../src/calls/listen-player.ts';
import { LISTEN_BUTTON, LISTEN_UNAVAILABLE_TEXT, LISTENING_NOTE, STOP_LISTENING_BUTTON } from '../src/components/ListenIn.tsx';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

class FakeContext implements PlayerContext {
  currentTime = 10;
  readonly sampleRate = 48000;
  closed = false;
  resumed = 0;
  readonly destination = {} as AudioNode;
  readonly started: { at: number; length: number; first: number }[] = [];
  createBuffer(_channels: number, length: number): AudioBuffer {
    const data = new Float32Array(length);
    return { length, getChannelData: () => data } as unknown as AudioBuffer;
  }
  createBufferSource(): AudioBufferSourceNode {
    const node = {
      buffer: null as AudioBuffer | null,
      connect: () => undefined,
      start: (at: number) => {
        const buffer = node.buffer as AudioBuffer;
        this.started.push({ at, length: buffer.length, first: buffer.getChannelData(0)[0] ?? 0 });
      },
    };
    return node as unknown as AudioBufferSourceNode;
  }
  resume(): Promise<void> {
    this.resumed += 1;
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}

// 100 ms of μ-law silence (0xff), base64.
function piece(seq: number, callId = 'fake-call-1'): ListenAudio {
  const bytes = new Uint8Array(LISTEN_SAMPLE_RATE / 10).fill(0xff);
  return { type: 'listen_audio', callId, seq, format: 'mulaw_8000', payload: btoa(String.fromCharCode(...bytes)) };
}

async function onHold(options: { live: boolean; context?: () => PlayerContext | null }) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  if (options.live) {
    source.joinsInBrowser = true;
    source.offerListen();
  }
  renderApp({ source, ...(options.context === undefined ? {} : { playerContext: options.context }) });
  await user.click(screen.getByRole('button', { name: 'Start the sample call' }));
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'on_hold' });
  });
  return { user, source };
}

describe('Listen in', () => {
  it('is not offered on the recorded demo', async () => {
    await onHold({ live: false });
    expect(screen.queryByRole('button', { name: LISTEN_BUTTON })).toBeNull();
  });

  it('asks for the audio on a tap, plays it half a second behind, and stops on a second tap, never opening the microphone', async () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    const context = new FakeContext();
    const { user, source } = await onHold({ live: true, context: () => context });
    const button = screen.getByRole('button', { name: LISTEN_BUTTON });
    // One state, said once: the label changes; no pressed state on top of it.
    expect(button.getAttribute('aria-pressed')).toBeNull();
    expect(source.listenRequests).toEqual([]);
    await user.click(button);
    expect(source.listenRequests).toEqual([true]);
    expect(screen.getByText(LISTENING_NOTE)).toBeTruthy();
    act(() => {
      source.emitAudio(piece(0));
      source.emitAudio(piece(1));
    });
    // Half a second behind, then straight after the first piece's 4,794 frames at 48 kHz.
    expect(context.started.map((s) => Math.round(s.at * context.sampleRate))).toEqual([(10 + LISTEN_DELAY_S) * 48000, (10 + LISTEN_DELAY_S) * 48000 + 4794]);
    await user.click(screen.getByRole('button', { name: STOP_LISTENING_BUTTON }));
    expect(source.listenRequests).toEqual([true, false]);
    expect(context.closed).toBe(true);
    act(() => source.emitAudio(piece(2)));
    expect(context.started).toHaveLength(2);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('stops when you leave the call’s page, telling the server', async () => {
    const context = new FakeContext();
    const { user, source } = await onHold({ live: true, context: () => context });
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    await user.click(screen.getByRole('link', { name: 'On Hold' }));
    expect(window.location.pathname).toBe('/app');
    expect(source.listenRequests).toEqual([true, false]);
    expect(context.closed).toBe(true);
  });

  it('stops at the Join tap, before the call is handed over', async () => {
    const context = new FakeContext();
    const { user, source } = await onHold({ live: true, context: () => context });
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    await user.click(screen.getByRole('button', { name: 'Join' }));
    expect(screen.queryByRole('button', { name: STOP_LISTENING_BUTTON })).toBeNull();
    expect(context.closed).toBe(true);
  });

  it('stops by itself when you join, and is gone after', async () => {
    const context = new FakeContext();
    const { user, source } = await onHold({ live: true, context: () => context });
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    act(() => {
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    // Still offered while a person waits for you to join.
    expect(screen.getByRole('button', { name: STOP_LISTENING_BUTTON })).toBeTruthy();
    act(() => void source.emit({ type: 'user_joined' }));
    expect(screen.queryByRole('button', { name: STOP_LISTENING_BUTTON })).toBeNull();
    expect(context.closed).toBe(true);
  });

  it('says so where the browser can’t play audio', async () => {
    const { user, source } = await onHold({ live: true, context: () => null });
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    expect(screen.getByText(LISTEN_UNAVAILABLE_TEXT)).toBeTruthy();
    expect(source.listenRequests).toEqual([]);
    expect(screen.queryByRole('button', { name: LISTEN_BUTTON })).toBeNull();
  });
});

describe('createListenPlayer', () => {
  it('decodes μ-law to samples at the context rate and lays the pieces end to end, catching up when far behind', () => {
    const context = new FakeContext();
    const player = createListenPlayer(context);
    expect(context.resumed).toBe(1);
    player.play(piece(0));
    player.play(piece(1));
    // 48 kHz frames; the first piece's last sample waits for the next piece to meet it.
    expect(context.started.map((s) => [Math.round(s.at * context.sampleRate), s.length])).toEqual([
      [10.5 * 48000, 4794],
      [10.5 * 48000 + 4794, 4800],
    ]);
    // μ-law 0xff is silence.
    expect(context.started[0]?.first).toBe(0);
    context.currentTime = 20;
    player.play(piece(2));
    expect(context.started.at(-1)?.at).toBe(20 + LISTEN_DELAY_S);
    player.stop();
    player.play(piece(3));
    expect(context.started).toHaveLength(3);
    expect(context.closed).toBe(true);
  });

  it('reads base64 into bytes', () => {
    expect([...base64Bytes(btoa('\u0000\u007fÿ'))]).toEqual([0, 127, 255]);
  });
});
