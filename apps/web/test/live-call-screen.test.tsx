// The Live call screen with a test Event_Source, and the same screen driven
// by the ReplaySource (Req 2.2, 2.5, 3.7, 4, 5, 6.1 to 6.4, 8.1, 8.2, 8.5, 9.3 to 9.5).
import { NOT_ON_HOLD_TEXT, SAMPLE_JOINED_TEXT, TIMER_LABEL } from '../src/components/StatusPanel.tsx';
import {
  DEMO_AGENT_GREETING,
  DEMO_APOLOGY,
  DEMO_BILLING_MENU,
  DEMO_COMPANY_ID,
  DEMO_COMPANY_NAME,
  JOIN_WINDOW_SECONDS,
  DEMO_MAIN_MENU,
  DEMO_NOTICE,
  FIRST_RECORDING,
  type CallEvent,
} from '@on-hold/protocol';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplaySource } from '../src/calls/replay-source.ts';
import { STATUS_TEXT } from '../src/calls/status-text.ts';
import { JOIN_HERE_TEXT } from '../src/components/JoinPanel.tsx';
import {
  CONNECTION_LOST_TEXT,
  DEMO_NOTE,
  KEEP_OPEN_TEXT,
  KEEP_OPEN_WHY,
  liveNote,
  GET_READY_LABEL,
  MIC_BUTTON,
  RING_FAILED_TEXT,
  SAMPLE_FOOT_TEXT,
  MAP_ERROR_TEXT,
  SAVE_FAILED_TEXT,
} from '../src/routes/LiveCallScreen.tsx';
import { LocalStore, PAST_CALLS_KEY, TREE_KEY_PREFIX } from '../src/store/local-store.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { FakeStorage } from './support/fake-storage.ts';
import { renderApp, type RenderAppOptions } from './support/render-app.tsx';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

beforeEach(() => {
  // Only the clock and the timers the app and the replay use; React's own
  // scheduling keeps running for real.
  vi.useFakeTimers({ now: T0, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(window, 'matchMedia');
});

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function emit(source: FakeEventSource, body: Parameters<FakeEventSource['emit']>[0]): CallEvent {
  let event: CallEvent | undefined;
  act(() => {
    event = source.emit(body);
  });
  if (event === undefined) throw new Error('not emitted');
  return event;
}

// Renders the app, taps Call Cobweb Lane and lands on the Live call screen.
// Testing Library's user-event waits on real timers, so these tests click
// with fireEvent under fake timers.
async function startCall(options: RenderAppOptions = {}) {
  const rendered = renderApp(options);
  await click(screen.getByRole('button', { name: 'Try a sample call' }));
  expect(window.location.pathname).toBe('/app/call');
  return rendered;
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(element);
    await Promise.resolve();
  });
  await advance(0);
}

const statusText = () => screen.getByTestId('status-text').textContent;
const holdTime = () => screen.getByTestId('hold-time').textContent;
const transcript = () => screen.getByTestId('transcript').textContent;
const polite = () => screen.getByTestId('polite-region').textContent;
const assertive = () => screen.getByTestId('assertive-region').textContent;
const mapSteps = () => [...document.querySelectorAll('.map-list__step')].map((step) => step.textContent);
const drawnNodes = () => document.querySelectorAll('.react-flow__node:not(.stub-node)').length;
const ringOf = () => document.querySelector('.pager-ring');

// Plays the First_Recording's main part through a FakeEventSource, one
// Call_Event at its offset.
async function playMain(source: FakeEventSource, until: CallEvent['type'] | null = null): Promise<void> {
  let at = 0;
  for (const entry of FIRST_RECORDING.main) {
    await advance(entry.offsetMs - at);
    at = entry.offsetMs;
    emit(source, entry.event);
    if (entry.event.type === until) return;
  }
}

describe('Live call screen', () => {
  it('labels the company fictional and the call a recorded demo, and says Connecting before any event', async () => {
    await startCall();
    expect(screen.getByRole('heading', { level: 1, name: DEMO_COMPANY_NAME })).toBeTruthy();
    expect(screen.getByText('A fictional company.')).toBeTruthy();
    expect(screen.getByText(DEMO_NOTE)).toBeTruthy();
    expect(statusText()).toBe('Connecting');
    // No hold yet: the timer says so in words, not a stalled 0:00.
    expect(holdTime()).toBe(NOT_ON_HOLD_TEXT);
  });

  it('draws the map step by step, with the head line, the Map_List and each status', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    emit(source, FIRST_RECORDING.main[0]!.event);
    expect(statusText()).toBe(STATUS_TEXT.dialling);
    expect(polite()).toBe(STATUS_TEXT.dialling);
    await advance(10);
    expect(drawnNodes()).toBe(1);
    expect(screen.queryByTestId('head-line')).toBeNull();

    await playMain(source, 'menu_heard');
    await advance(10);
    expect(statusText()).toBe(STATUS_TEXT.in_menu);
    expect(drawnNodes()).toBe(2);
    expect(screen.getByTestId('head-line').textContent).toBe('Main menu');
    expect(mapSteps()).toEqual([`Connected “${DEMO_MAIN_MENU.prompt}”`]);
    expect(transcript()).toBe(`Menu: ${DEMO_MAIN_MENU.prompt}`);

    emit(source, { type: 'key_pressed', keys: '2', reason: 'Billing and refunds' });
    emit(source, { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 0.91 });
    await advance(10);
    expect(drawnNodes()).toBe(3);
    expect(document.querySelectorAll('.react-flow__edge:not(.stub-edge-wrap)')).toHaveLength(2);
    expect([...document.querySelectorAll('.kedge__keys')].map((key) => key.textContent)).toEqual(['2']);
    expect(screen.getByTestId('head-line').textContent).toBe('Main menu › Billing and refunds');
    expect(mapSteps()).toEqual([`Connected “${DEMO_MAIN_MENU.prompt}”`, `Pressed 2 “${DEMO_BILLING_MENU.prompt}”`]);
    expect(ringOf()?.getAttribute('data-mode')).toBe('steady');
    expect(document.querySelectorAll('.pager-ring')).toHaveLength(1);

    emit(source, { type: 'key_pressed', keys: '1', reason: 'A refund' });
    await advance(2000);
    emit(source, { type: 'on_hold' });
    await advance(10);
    expect(statusText()).toBe(STATUS_TEXT.on_hold);
    expect(polite()).toBe(STATUS_TEXT.on_hold);
    expect(screen.getByText(TIMER_LABEL)).toBeTruthy();
    expect(screen.getByTestId('head-line').textContent).toBe('Main menu › Billing and refunds › Refund queue');
    // The nodes show the short names; each one's accessible name keeps the full prompt.
    expect([...document.querySelectorAll('.mnode:not([data-kind="start"])')].map((node) => node.textContent)).toEqual([
      'Main menu',
      'Billing and refunds',
      'Refund queue',
    ]);
    const named = (text: string) => document.querySelector(`.react-flow__node[aria-label*="${text}"]`);
    expect(named(DEMO_MAIN_MENU.prompt)?.getAttribute('aria-label')).toBe(`Main menu: ${DEMO_MAIN_MENU.prompt}`);
    expect(named(DEMO_BILLING_MENU.prompt)?.getAttribute('aria-label')).toBe(
      `Billing and refunds: ${DEMO_BILLING_MENU.prompt}`,
    );
    expect(mapSteps().at(-1)).toBe('Pressed 1 Reached the queue');
    expect(ringOf()?.getAttribute('data-mode')).toBe('chase');
    expect(ringOf()?.getAttribute('data-motion')).toBe('on');
    await advance(5300);
    expect(holdTime()).toBe('0:05');

    emit(source, { type: 'transcript_line', speaker: 'agent', text: DEMO_AGENT_GREETING });
    expect(transcript()).toBe(`Simulated agent: ${DEMO_AGENT_GREETING}`);
  });
});

describe('A live call (call-engine Req 8.8, 8.12)', () => {
  it('says to keep the page open until the user joins, and that Join brings the call here', async () => {
    const source = new FakeEventSource();
    source.joinsInBrowser = true;
    await startCall({ source });
    expect(screen.getByText(liveNote(true))).toBeTruthy();
    expect(screen.queryByText(DEMO_NOTE)).toBeNull();
    expect(document.querySelector('.foot__text')?.textContent).toBe(`${KEEP_OPEN_TEXT} ${KEEP_OPEN_WHY}`);
    await playMain(source, 'on_hold');
    expect(document.querySelector('.foot__text')?.textContent).toBe(`${KEEP_OPEN_TEXT} ${KEEP_OPEN_WHY}`);
    await playMain(source, 'person_detected');
    expect(document.querySelector('.join-panel__here')?.textContent?.trim()).toBe(JOIN_HERE_TEXT);
    // Join is described by the countdown and the note, for a screen reader that lands on it.
    const described = (screen.getByRole('button', { name: 'Join' }).getAttribute('aria-describedby') ?? '').split(' ');
    expect(described.map((id) => document.getElementById(id)?.className)).toEqual(['join-panel__left', 'join-panel__here']);
    await click(screen.getByRole('button', { name: 'Join' }));
    expect(source.joins).toBe(1);
    emit(source, { type: 'user_joined' });
    expect(document.querySelector('.foot__why')).toBeNull();
    expect(document.querySelector('.join-panel__here')).toBeNull();
  });

  it('says so when the page could not get ready to ring', async () => {
    const source = new FakeEventSource();
    source.joinsInBrowser = true;
    await startCall({ source });
    act(() => source.setRing('failed'));
    expect(screen.getByText(RING_FAILED_TEXT)).toBeTruthy();
    act(() => source.setRing('ready'));
    expect(screen.queryByText(RING_FAILED_TEXT)).toBeNull();
  });

  it('asks for the microphone while on hold, not under the Join countdown', async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    try {
      const source = new FakeEventSource();
      source.joinsInBrowser = true;
      await startCall({ source });
      await playMain(source, 'on_hold');
      // The get-ready strip: Notify me and the microphone, side by side; neither asks until tapped.
      const ready = screen.getByRole('group', { name: GET_READY_LABEL });
      expect(within(ready).getAllByRole('button').map((button) => button.textContent)).toEqual(['Notify me', MIC_BUTTON]);
      expect(getUserMedia).not.toHaveBeenCalled();
      await click(screen.getByRole('button', { name: MIC_BUTTON }));
      expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
      expect(stop).toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: MIC_BUTTON })).toBeNull();
      await playMain(source, 'person_detected');
      expect(document.querySelector('.join-panel__here')?.textContent?.trim()).toBe(JOIN_HERE_TEXT);
    } finally {
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  it('keeps the simulated wording on the recorded demo', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    expect(document.querySelector('.foot__text')?.textContent).toBe(SAMPLE_FOOT_TEXT);
    await playMain(source, 'person_detected');
    expect(document.querySelector('.join-panel__here')).toBeNull();
  });
});

describe('A person answers', () => {
  it('shows the alert, counts down, joins once, stops the transcript and saves the call when it ends', async () => {
    const source = new FakeEventSource();
    const { storage } = await startCall({ source });
    await playMain(source, 'person_detected');
    // The server rings the user once the Notice has played: the window opens.
    emit(source, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS });
    await advance(10);
    expect(statusText()).toBe(STATUS_TEXT.person_answered);
    expect(assertive()).toBe(STATUS_TEXT.person_answered);
    expect(polite()).toBe('');
    expect(screen.getByRole('heading', { name: 'A person answered' })).toBeTruthy();
    expect(screen.getByTestId('alert-frame')).toBeTruthy();
    // Status, hold time and Join are all in the DOM together, and the screen is in its compact-map state.
    const panel = document.querySelector('.join-panel');
    expect(panel?.contains(screen.getByRole('button', { name: 'Join' }))).toBe(true);
    expect(panel?.contains(screen.getByTestId('status-text'))).toBe(false);
    expect(screen.getByTestId('hold-time')).toBeTruthy();
    expect(document.querySelector('.screen.live')?.classList.contains('live--compact')).toBe(true);
    expect(document.querySelector('.foot')).toBeNull();
    expect(document.querySelector('.join-panel__left')?.textContent).toBe(`Join within ${String(JOIN_WINDOW_SECONDS)} s`);
    expect(ringOf()?.getAttribute('data-mode')).toBe('lit');
    expect(mapSteps().at(-1)).toBe('Pressed 1 A person answered');
    await advance(3300);
    expect(document.querySelector('.join-panel__left')?.textContent).toBe('Join within 27 s');

    const join = screen.getByRole('button', { name: 'Join' });
    expect(document.activeElement).toBe(join);
    await click(join);
    await click(join);
    expect(source.joins).toBe(1);
    expect(join.getAttribute('aria-disabled')).toBe('true');

    emit(source, { type: 'user_joined' });
    // The recorded sample opens no line: it says where you'd be, not that you are.
    expect(statusText()).toBe(SAMPLE_JOINED_TEXT);
    expect(transcript()).toBe('Transcription stopped');
    emit(source, { type: 'transcript_line', speaker: 'agent', text: 'Anything said after joining' });
    expect(transcript()).toBe('Transcription stopped');
    const holdBefore = holdTime();

    await advance(6000);
    emit(source, { type: 'call_ended', status: 'ended' });
    expect(statusText()).toBe(STATUS_TEXT.ended);
    expect(screen.getByText(TIMER_LABEL)).toBeTruthy();
    expect(holdTime()).toBe(holdBefore);
    expect(screen.queryByRole('button', { name: 'End call' })).toBeNull();
    emit(source, { type: 'summary', text: 'Reached Morgan in refunds.' });
    expect(screen.getByTestId('summary').textContent).toBe('Reached Morgan in refunds.');
    await advance(3000);
    expect(holdTime()).toBe(holdBefore);

    const store = new LocalStore(storage);
    // Only the past call is kept, with its own path; no menu is saved.
    expect(storage.getItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID)).toBeNull();
    const [saved] = store.readPastCalls().calls;
    expect(saved?.path?.steps).toHaveLength(3);
    expect(saved).toMatchObject({
      id: source.callId,
      companyId: DEMO_COMPANY_ID,
      status: 'ended',
      goalLabel: 'refunds',
      summary: 'Reached Morgan in refunds.',
    });
    expect(storage.getItem(PAST_CALLS_KEY)).not.toContain(DEMO_AGENT_GREETING);
  });

  it('never counts below 0, says Join now, and takes Join until the server ends the call', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    await playMain(source, 'person_detected');
    emit(source, { type: 'join_window_opened', seconds: JOIN_WINDOW_SECONDS });
    await advance(JOIN_WINDOW_SECONDS * 1000 + 5000);
    expect(document.querySelector('.join-panel__left')?.textContent).toBe('Join now');
    // The server's window, not the page's count, decides: once it ends the call, Join is gone.
    emit(source, { type: 'call_ended', status: 'missed' });
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    expect(source.joins).toBe(0);
  });
});

describe('End call', () => {
  it('asks first: Keep waiting changes nothing, End call ends the call', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    await playMain(source, 'on_hold');
    const before = [statusText(), mapSteps().join('|')];
    const endButton = screen.getByRole('button', { name: 'End call' });
    await click(endButton);
    expect(screen.getByRole('heading', { name: 'End the call?' })).toBeTruthy();
    const keep = screen.getByRole('button', { name: 'Keep waiting' });
    expect(document.activeElement).toBe(keep);
    await click(keep);
    expect(screen.queryByRole('heading', { name: 'End the call?' })).toBeNull();
    expect(document.activeElement).toBe(endButton);
    expect(source.ends).toBe(0);
    expect([statusText(), mapSteps().join('|')]).toEqual(before);

    await click(endButton);
    const confirm = screen.getAllByRole('button', { name: 'End call' }).find((button) => button !== endButton);
    if (confirm === undefined) throw new Error('no confirm button');
    await click(confirm);
    expect(source.ends).toBe(1);
  });

  it('keeps the call’s length and that you ended it on the past call', async () => {
    const source = new FakeEventSource();
    const storage = new FakeStorage();
    await startCall({ source, storage });
    await playMain(source, 'on_hold');
    const endButton = screen.getByRole('button', { name: 'End call' });
    await click(endButton);
    const confirm = screen.getAllByRole('button', { name: 'End call' }).find((button) => button !== endButton);
    if (confirm === undefined) throw new Error('no confirm button');
    await click(confirm);
    const started = new LocalStore(storage).readPastCalls().calls;
    expect(started).toHaveLength(0);
    act(() => {
      source.emit({ type: 'call_ended', status: 'ended' }, Date.now() + 120_000);
    });
    const [kept] = new LocalStore(storage).readPastCalls().calls;
    expect(kept?.endedByYou).toBe(true);
    expect(kept?.lengthSeconds).toBeGreaterThanOrEqual(120);
    expect(kept?.answered).toBe(false);
  });
});

describe('Errors and edge cases', () => {
  it('shows Connection lost while the source is lost, keeping the last state', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    await playMain(source, 'menu_heard');
    act(() => source.setConnection('lost'));
    expect(screen.getByText(CONNECTION_LOST_TEXT)).toBeTruthy();
    expect(statusText()).toBe(STATUS_TEXT.in_menu);
    expect(mapSteps()).toHaveLength(1);
    act(() => source.setConnection('connected'));
    expect(screen.queryByText(CONNECTION_LOST_TEXT)).toBeNull();
  });

  it('ignores a Call_Event whose sequence number was already received', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    const first = emit(source, { type: 'transcript_line', speaker: 'menu', text: 'First line' });
    emit(source, { type: 'transcript_line', speaker: 'menu', text: 'Second line' });
    act(() => source.deliver({ ...first, text: 'A repeat' } as CallEvent));
    expect(transcript()).toBe('Menu: Second line');
  });

  it('keeps the last map and says so when a step cannot be merged, while the status goes on', async () => {
    const source = new FakeEventSource();
    await startCall({ source });
    await playMain(source, 'menu_heard');
    emit(source, { type: 'key_pressed', keys: '2', reason: 'Billing' });
    emit(source, { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 2 });
    expect(screen.getByText(MAP_ERROR_TEXT)).toBeTruthy();
    expect(mapSteps()).toEqual([`Connected “${DEMO_MAIN_MENU.prompt}”`]);
    emit(source, { type: 'on_hold' });
    expect(statusText()).toBe(STATUS_TEXT.on_hold);
    emit(source, { type: 'transcript_line', speaker: 'menu', text: 'Please hold' });
    expect(transcript()).toBe('Menu: Please hold');
  });

  it('says the call could not be saved and keeps the final status, hold time and summary', async () => {
    const source = new FakeEventSource();
    const storage = new FakeStorage();
    await startCall({ source, storage });
    await playMain(source, 'on_hold');
    await advance(4300);
    storage.failWrites = true;
    emit(source, { type: 'call_ended', status: 'cut_off' });
    emit(source, { type: 'summary', text: 'The line dropped on hold.' });
    expect(screen.getByRole('alert').textContent).toContain(SAVE_FAILED_TEXT);
    expect(statusText()).toBe(STATUS_TEXT.cut_off);
    expect(holdTime()).toBe('0:04');
    expect(screen.getByTestId('summary').textContent).toBe('The line dropped on hold.');
  });

  it('never reads a menu an older version saved, readable or not, and starts the map empty', async () => {
    const storage = new FakeStorage();
    storage.setItem(TREE_KEY_PREFIX + DEMO_COMPANY_ID, '{"version":1');
    storage.setItem(TREE_KEY_PREFIX + 'another-company', '{"version":1');
    await startCall({ storage });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(drawnNodes()).toBeLessThanOrEqual(1);
  });

  it('moves nothing under reduced motion: the chase is a still pattern and nodes appear in one step', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });
    const source = new FakeEventSource();
    await startCall({ source });
    await playMain(source, 'on_hold');
    await advance(10);
    expect(ringOf()?.getAttribute('data-mode')).toBe('chase');
    expect(ringOf()?.getAttribute('data-motion')).toBe('off');
    const opacities = [...document.querySelectorAll<SVGCircleElement>('.pager-ring__dot')].map((dot) => dot.style.opacity);
    expect(new Set(opacities).size).toBeGreaterThan(1);
    expect(document.querySelectorAll('[data-motion="on"]')).toHaveLength(0);
  });
});

function newReplay(): ReplaySource {
  return new ReplaySource({
    first: FIRST_RECORDING,
    returnCall: FIRST_RECORDING,
    clock: () => Date.now(),
    timers: {
      setTimeout: (callback, ms) => setTimeout(callback, ms),
      clearTimeout: (handle) => {
        clearTimeout(handle as ReturnType<typeof setTimeout>);
      },
    },
  });
}

// What the Live call screen shows, as text.
function snapshot() {
  return {
    status: statusText(),
    hold: holdTime(),
    transcript: transcript(),
    head: screen.queryByTestId('head-line')?.textContent ?? null,
    steps: mapSteps(),
    nodes: drawnNodes(),
    join: document.querySelector('.join-panel__left')?.textContent ?? null,
  };
}

describe('The same screen from the ReplaySource', () => {
  it('shows the same Call_State as a test source that delivers the same Call_Events', async () => {
    const replay = newReplay();
    const delivered: CallEvent[] = [];
    replay.onEvent((event) => delivered.push(event));
    const first = await startCall({ source: replay });
    const personAt = FIRST_RECORDING.main.find((entry) => entry.event.type === 'person_detected')?.offsetMs ?? 0;
    await advance(personAt + 2000);
    const end = Date.now();
    const fromReplay = snapshot();
    const replayed = [...delivered];
    first.unmount();
    replay.end(); // stops its timers before the second run
    expect(fromReplay.status).toBe(STATUS_TEXT.person_answered);
    expect(fromReplay.transcript).toBe(`Assistant: ${DEMO_NOTICE}`);

    vi.setSystemTime(T0);
    const fake = new FakeEventSource();
    fake.callId = replayed[0]?.callId ?? '';
    await startCall({ source: fake });
    for (const event of replayed) {
      await advance(Math.max(0, event.at - Date.now()));
      act(() => fake.deliver(event));
    }
    await advance(end - Date.now());
    expect(snapshot()).toEqual(fromReplay);
  });

  it('plays the missed ending when nobody joins: the apology, then Missed', async () => {
    await startCall({ source: newReplay() });
    const personAt = FIRST_RECORDING.main.find((entry) => entry.event.type === 'person_detected')?.offsetMs ?? 0;
    await advance(personAt + JOIN_WINDOW_SECONDS * 1000 + 500);
    expect(transcript()).toBe(`Assistant: ${DEMO_APOLOGY}`);
    await advance(5000);
    expect(statusText()).toBe(STATUS_TEXT.missed);
    expect(screen.getByTestId('summary').textContent).toContain('didn');
  });
});
