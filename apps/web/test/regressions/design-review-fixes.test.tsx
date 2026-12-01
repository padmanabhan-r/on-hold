// Regressions from the design review of 1 Dec 2026 and the owner's live
// calls: the hear-a-person hint beside Take over, the recorded sample's end
// (Morgan's line and the green card), the end screen leading with the summary,
// the one-line hold time when a person answers on a phone, one-line names on
// the map, page titles and focus, and a quieter who's-talking announcement.
import type { MapView } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, DEMO_MAIN_MENU } from '@on-hold/protocol';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { titleFor } from '../../src/App.tsx';
import { STATUS_TEXT } from '../../src/calls/status-text.ts';
import { LISTEN_BUTTON, STOP_LISTENING_BUTTON } from '../../src/components/ListenIn.tsx';
import { heldText } from '../../src/components/StatusPanel.tsx';
import { HEAR_A_PERSON_HINT, TAKE_OVER_BUTTON } from '../../src/components/TakeOver.tsx';
import { NAME_CHARS, nodeNames } from '../../src/map/node-names.ts';
import { LIVE_APP_URL } from '../../src/routes/NewCallScreen.tsx';
import { LIVE_SAMPLE_LINK, MORGAN_HELLO_SRC, missedText, SUMMARY_TITLE, THROUGH_TEXT, THROUGH_TITLE } from '../../src/routes/LiveCallScreen.tsx';
import type { PlayerContext } from '../../src/calls/listen-player.ts';
import { FakeEventSource } from '../support/fake-source.ts';
import { renderApp } from '../support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

// A silent audio output for Listen in.
const silentOutput = (): PlayerContext =>
  ({
    currentTime: 0,
    sampleRate: 48000,
    destination: {} as AudioNode,
    createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }) as unknown as AudioBuffer,
    createBufferSource: () => ({ buffer: null, connect: () => undefined, start: () => undefined }) as unknown as AudioBufferSourceNode,
    resume: () => Promise.resolve(),
    close: () => Promise.resolve(),
  }) as unknown as PlayerContext;

async function sample(options: { live?: boolean; listen?: boolean; takeOver?: boolean } = {}) {
  const user = userEvent.setup();
  const source = new FakeEventSource();
  if (options.live === true) source.joinsInBrowser = true;
  if (options.listen === true) source.offerListen();
  if (options.takeOver === true) source.offerTakeOver();
  renderApp({ source, playerContext: silentOutput });
  await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Try a sample call' }));
  act(() => {
    source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
    source.emit({ type: 'call_answered' });
  });
  return { user, source };
}

describe('the hear-a-person hint beside Take over', () => {
  it('shows only while you listen in and no person has been detected', async () => {
    const { user, source } = await sample({ live: true, listen: true, takeOver: true });
    act(() => void source.emit({ type: 'on_hold' }));
    expect(screen.queryByText(HEAR_A_PERSON_HINT)).toBeNull();
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    expect(screen.getByText(HEAR_A_PERSON_HINT)).toBeTruthy();
    expect(screen.getByRole('button', { name: TAKE_OVER_BUTTON })).toBeTruthy();
    // Listen in off: the hint goes.
    await user.click(screen.getByRole('button', { name: STOP_LISTENING_BUTTON }));
    expect(screen.queryByText(HEAR_A_PERSON_HINT)).toBeNull();
    // On again, then a person is detected: the Join flow takes over and the hint goes.
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    expect(screen.getByText(HEAR_A_PERSON_HINT)).toBeTruthy();
    act(() => void source.emit({ type: 'person_detected', confidence: 0.97 }));
    expect(screen.queryByText(HEAR_A_PERSON_HINT)).toBeNull();
  });

  it('goes once you take over', async () => {
    const { user, source } = await sample({ live: true, listen: true, takeOver: true });
    act(() => void source.emit({ type: 'on_hold' }));
    await user.click(screen.getByRole('button', { name: LISTEN_BUTTON }));
    expect(screen.getByText(HEAR_A_PERSON_HINT)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: TAKE_OVER_BUTTON }));
    expect(screen.queryByText(HEAR_A_PERSON_HINT)).toBeNull();
  });
});

describe('the recorded sample, after Join', () => {
  it("plays Morgan's line once and ends on the green card with a way to a live sample call", async () => {
    const played: string[] = [];
    vi.stubGlobal(
      'Audio',
      class {
        readonly src: string;
        constructor(src: string) {
          this.src = src;
        }
        play() {
          played.push(this.src);
          return Promise.resolve();
        }
      },
    );
    const { user, source } = await sample();
    act(() => {
      source.emit({ type: 'on_hold' });
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    await user.click(screen.getByRole('button', { name: 'Join' }));
    act(() => void source.emit({ type: 'user_joined' }));
    expect(played).toEqual([MORGAN_HELLO_SRC]);
    // "Transcription stopped" is said once: the status line says something else.
    expect(screen.getAllByText(/Transcription stopped/)).toHaveLength(1);
    expect(STATUS_TEXT.joined).not.toContain('Transcription');
    act(() => {
      source.emit({ type: 'call_ended', status: 'ended' });
      source.emit({ type: 'summary', text: 'You joined Morgan.' });
    });
    expect(played).toEqual([MORGAN_HELLO_SRC]);
    expect(screen.getByText(THROUGH_TITLE)).toBeTruthy();
    expect(screen.getByText(THROUGH_TEXT)).toBeTruthy();
    expect(screen.getByRole('link', { name: LIVE_SAMPLE_LINK }).getAttribute('href')).toBe(LIVE_APP_URL);
  });
});

describe('the end of a call', () => {
  it('leads with the summary, takes focus there whoever ended it, and says what next when missed', async () => {
    const { source } = await sample();
    act(() => {
      source.emit({ type: 'on_hold' });
      source.emit({ type: 'person_detected', confidence: 0.97 });
      source.emit({ type: 'call_ended', status: 'missed' });
    });
    const heading = screen.getByRole('heading', { level: 2, name: SUMMARY_TITLE });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText(missedText('Morgan', false))).toBeTruthy();
    expect(missedText('Morgan', true)).toBe('You missed Morgan. Call again — the saved menu goes straight to the queue.');
    // On a phone the summary comes before the map.
    const map = screen.getByRole('region', { name: 'Menu map' });
    expect(heading.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('a person answers on a phone', () => {
  it('shows the hold time as one line and leaves the status words to the Join panel', async () => {
    const { source } = await sample();
    act(() => {
      source.emit({ type: 'on_hold' });
      source.emit({ type: 'person_detected', confidence: 0.97 });
    });
    expect(screen.getByText(heldText(0))).toBeTruthy();
    expect(screen.getByTestId('status-text').className).toContain('sr-only');
    expect(within(screen.getByRole('region', { name: 'A person answered' })).getByRole('button', { name: 'Join' })).toBeTruthy();
  });
});

describe('pages', () => {
  it('give each page its own title and move focus to its heading when you go there', async () => {
    const user = userEvent.setup();
    renderApp();
    expect(document.title).toBe(titleFor('new-call'));
    await user.click(screen.getByRole('link', { name: 'Past calls' }));
    expect(document.title).toBe(titleFor('calls'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
});

describe('the map', () => {
  it('names each menu on one line of its box, keeping the full words for a tap', () => {
    const long =
      'Calls are recorded and transcribed by the company and its service providers to assist you and train our teams. What can I help you with today?';
    const view = {
      companyId: 'x',
      nodes: [
        { id: 's', parentId: null, kind: 'start', outcome: null, text: null, confidence: null, labels: [], depth: 0, active: true, here: false },
        { id: 'm', parentId: 's', kind: 'prompt', outcome: null, text: DEMO_MAIN_MENU.prompt, confidence: 0.9, labels: [], depth: 1, active: true, here: false },
        { id: 'v', parentId: 'm', kind: 'prompt', outcome: null, text: long, confidence: 0.9, labels: [], depth: 2, active: true, here: true },
      ],
      edges: [
        { parentId: 's', childId: 'm', action: { kind: 'wait' }, firstHeard: 1, lastConfirmed: 1, status: 'current', active: true },
        { parentId: 'm', childId: 'v', action: { kind: 'speech', phrase: 'billing' }, firstHeard: 1, lastConfirmed: 1, status: 'current', active: true },
      ],
    } as unknown as MapView;
    const names = nodeNames(view);
    for (const name of names.values()) expect(name.length).toBeLessThanOrEqual(NAME_CHARS);
    expect(names.get('v')).not.toMatch(/\b(and|to|the|of)$/);
  });

  it('shows what a menu said in full when its card is tapped', async () => {
    const { source } = await sample();
    act(() => void source.emit({ type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.9 }));
    const card = document.querySelector<HTMLElement>('.mnode[data-kind="prompt"][title]');
    expect(card?.getAttribute('title')).toBe(DEMO_MAIN_MENU.prompt);
    expect(card?.querySelector('.mnode__full')).toBeNull();
    fireEvent.click(card as HTMLElement);
    expect(card?.querySelector('.mnode__full')?.textContent).toBe(DEMO_MAIN_MENU.prompt);
  });
});

describe('a past call in the list', () => {
  it('says how it ended in a word or two; the details page keeps the full sentence', async () => {
    const { outcomeWord, outcomeText, YOU_ENDED_TEXT } = await import('../../src/routes/PastCallsScreen.tsx');
    const base = {
      id: 'c1',
      date: 0,
      companyId: 'apple-support',
      reason: 'A question',
      goalLabel: null,
      status: 'ended',
      holdSeconds: 0,
      summary: null,
      path: null,
    } as const;
    const call = { ...base, answered: false, joined: false, endedByYou: true } as unknown as Parameters<typeof outcomeWord>[0];
    expect(outcomeWord(call)).toBe('Ended by you');
    expect(outcomeText(call)).toBe(YOU_ENDED_TEXT);
    expect(outcomeWord({ ...call, joined: true, answered: true } as typeof call)).toBe('Talked to a person');
    expect(outcomeWord({ ...call, status: 'missed', answered: true } as typeof call)).toBe('Missed');
  });
});
