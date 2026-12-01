// Regression, from the first real helpline call (Apple Support, 1 Dec 2026):
// listening in, the owner heard the company's voice assistant but couldn't
// tell whether On Hold was answering it. Listen in now carries both sides,
// and a light for On Hold and one for the company says who is talking, in
// words as well as light, timed to the audio you hear.
import { DEMO_COMPANY_ID, LISTEN_SAMPLE_RATE, type ListenAudio, type ListenSpeakers } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { LISTEN_DELAY_S, type PlayerContext } from '../../src/calls/listen-player.ts';
import { heardAudio, HOLD_MS, MESSAGE_MS, QUIET, saidPhrase, talkingText, whoIsTalking } from '../../src/calls/talking.ts';
import { LISTEN_BUTTON } from '../../src/components/ListenIn.tsx';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

const DELAY = LISTEN_DELAY_S * 1000;

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('who is talking, worked out from what arrives', () => {
  it('lights a side when its sound is heard, half a second after it arrives, and holds it between words', () => {
    let t = heardAudio(QUIET, { assistant: true, company: false }, 1_000);
    expect(whoIsTalking(t, 1_000 + DELAY - 1)).toEqual({ assistant: false, company: false });
    expect(whoIsTalking(t, 1_000 + DELAY)).toEqual({ assistant: true, company: false });
    expect(whoIsTalking(t, 1_000 + DELAY + MESSAGE_MS + HOLD_MS - 1).assistant).toBe(true);
    expect(whoIsTalking(t, 1_000 + DELAY + MESSAGE_MS + HOLD_MS).assistant).toBe(false);
    // The next 100 ms keeps it lit from the same start, with no flicker.
    t = heardAudio(t, { assistant: true, company: true }, 1_100);
    expect(t.assistant?.from).toBe(1_000 + DELAY);
    expect(whoIsTalking(t, 1_100 + DELAY + 50)).toEqual({ assistant: true, company: true });
  });

  it('lights On Hold for about as long as a phrase takes when no audio says so, and trusts the audio when it does', () => {
    const t = saidPhrase(QUIET, 'Can I speak to an advisor, please?', 5_000);
    expect(whoIsTalking(t, 5_000).assistant).toBe(false);
    expect(whoIsTalking(t, 5_500).assistant).toBe(true);
    expect(whoIsTalking(t, 9_000).assistant).toBe(false);
    const withAudio = heardAudio(QUIET, { assistant: false, company: true }, 4_000);
    expect(saidPhrase(withAudio, 'Can I speak to an advisor, please?', 5_000)).toBe(withAudio);
  });

  it('says it in words for a screen reader', () => {
    expect(talkingText({ assistant: true, company: false }, 'Apple Support')).toBe('On Hold is speaking');
    expect(talkingText({ assistant: false, company: true }, 'Apple Support')).toBe('Apple Support is speaking');
    expect(talkingText({ assistant: true, company: true }, 'Apple Support')).toBe('On Hold and Apple Support are both speaking');
    expect(talkingText({ assistant: false, company: false }, 'Apple Support')).toBe('');
  });
});

class SilentContext implements PlayerContext {
  currentTime = 10;
  readonly sampleRate = 48000;
  readonly destination = {} as AudioNode;
  createBuffer(_channels: number, length: number): AudioBuffer {
    const data = new Float32Array(length);
    return { length, getChannelData: () => data } as unknown as AudioBuffer;
  }
  createBufferSource(): AudioBufferSourceNode {
    return { buffer: null, connect: () => undefined, start: () => undefined } as unknown as AudioBufferSourceNode;
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

function piece(seq: number, speakers: ListenSpeakers): ListenAudio {
  const bytes = new Uint8Array(LISTEN_SAMPLE_RATE / 10).fill(0xff);
  return { type: 'listen_audio', callId: 'fake-call-1', seq, format: 'mulaw_8000', payload: btoa(String.fromCharCode(...bytes)), speakers };
}

describe('the who is talking lights on the live call', () => {
  it('shows On Hold and the company while you listen in, each lit by its own sound', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    source.joinsInBrowser = true;
    source.offerListen();
    const context = new SilentContext();
    renderApp({ source, playerContext: () => context });
    await user.click(screen.getByRole('button', { name: 'Start the sample call' }));
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
      source.emit({ type: 'on_hold' });
    });
    expect(screen.queryByRole('group', { name: "Who's talking" })).toBeNull();
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    const group = screen.getByRole('group', { name: "Who's talking" });
    expect(within(group).getByText('On Hold')).toBeTruthy();

    act(() => {
      for (let i = 0; i < 5; i += 1) source.emitAudio(piece(i, { assistant: true, company: false }));
    });
    expect(await within(group).findByText('On Hold is speaking', {}, { timeout: 2_000 })).toBeTruthy();
    const assistant = group.querySelector('[data-who="assistant"]');
    const company = group.querySelector('[data-who="company"]');
    expect(assistant?.getAttribute('data-on')).toBe('yes');
    expect(company?.getAttribute('data-on')).toBe('no');

    act(() => {
      for (let i = 5; i < 10; i += 1) source.emitAudio(piece(i, { assistant: false, company: true }));
    });
    // On Hold's light holds a moment after its sound, then only the company's is lit.
    expect(await within(group).findByText(/^Cobweb Lane.* is speaking$/, {}, { timeout: 2_500 })).toBeTruthy();
    expect(company?.getAttribute('data-on')).toBe('yes');
    expect(assistant?.getAttribute('data-on')).toBe('no');
  });
});
