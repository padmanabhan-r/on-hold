// The landing page's hero: the recorded demo call, muted and sped up,
// drawing its phone menu as a map, on a calm loop. The same map, the same
// arrows, key ripples and pager ring as a live call, with its status and the
// hold time along the bottom of the frame; the hold time is the recording's
// own, sped up like the map. It can be paused (WCAG 2.2.2), stops while
// scrolled out of view, and under reduced motion or when paused shows the
// finished call, still.
import { NOT_ON_HOLD_TEXT } from './StatusPanel.tsx';
import { emptyTree, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createCallState, reduceCall, type CallState } from '../calls/call-state.ts';
import { formatDuration, type CallStatus } from '../calls/call-state.ts';
import { STATUS_TEXT } from '../calls/status-text.ts';
import { placeNew, type Layout } from '../map/grid-layout.ts';
import { pendingKey, ringFor, signalFor } from '../map/signal.ts';
import { LiveMap } from './LiveMap.tsx';
import { useReducedMotion } from './use-reduced-motion.ts';

// When each step of the recording plays in the preview, in ms from its start.
const BEATS: readonly { readonly type: CallEventBody['type']; readonly at: number }[] = [
  { type: 'call_started', at: 0 },
  { type: 'menu_heard', at: 1400 },
  { type: 'key_pressed', at: 3000 },
  { type: 'menu_heard', at: 4600 },
  { type: 'key_pressed', at: 6200 },
  { type: 'on_hold', at: 7800 },
  { type: 'person_detected', at: 14800 },
];
const LOOP_MS = 20000;
function beatAt(type: CallEventBody['type']): number {
  return BEATS.find((beat) => beat.type === type)?.at ?? 0;
}
function recordedAt(type: CallEventBody['type']): number {
  return FIRST_RECORDING.main.find((entry) => entry.event.type === type)?.offsetMs ?? 0;
}
// The preview's hold, and the recording's: the timer counts the recording's seconds.
const HOLD_FROM = beatAt('on_hold');
const HOLD_SPAN = beatAt('person_detected') - HOLD_FROM;
const RECORDED_HOLD_MS = recordedAt('person_detected') - recordedAt('on_hold');
export const PAUSE_LABEL = 'Pause the preview';
export const PLAY_LABEL = 'Play the preview';
export const PREVIEW_NOTE = 'The recorded sample call to Cobweb Lane (fictional), muted and sped up.';
const PREVIEW_NOTE_SHORT = 'Recorded sample call, muted and sped up';
const T0 = 0; // the preview's own clock; only differences matter

// The recording's own events, in its order, at the preview's beats.
function previewEvents(): CallEvent[] {
  const used = new Set<number>();
  const events: CallEvent[] = [];
  for (const [seq, beat] of BEATS.entries()) {
    const index = FIRST_RECORDING.main.findIndex((entry, i) => !used.has(i) && entry.event.type === beat.type);
    const entry = FIRST_RECORDING.main[index];
    if (entry === undefined) continue;
    used.add(index);
    events.push({ ...entry.event, callId: 'preview', seq, at: T0 + beat.at } as CallEvent);
  }
  return events;
}

const EVENTS = previewEvents();

function startState(tree: MenuTree): CallState {
  return createCallState({ callId: 'preview', startTree: tree, now: T0 });
}

function finished(tree: MenuTree): CallState {
  return EVENTS.reduce((state, event) => reduceCall(state, { kind: 'event', event }), startState(tree));
}

function caption(state: CallState): string {
  const key = pendingKey(state.events);
  if (key !== null) return `Pressed ${key}`;
  if (state.status === null) return 'Connecting';
  return STATUS_TEXT[state.status];
}

// True while the element is at least partly on screen.
function useOnScreen(element: { readonly current: HTMLElement | null }): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const target = element.current;
    if (target === null || typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver((entries) => {
      setVisible(entries.some((entry) => entry.isIntersecting));
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return visible;
}

function PauseMark({ paused }: { readonly paused: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
      {paused ? <path d="M3.5 2v10l8-5z" fill="currentColor" /> : <path d="M3 2h3v10H3zM8 2h3v10H8z" fill="currentColor" />}
    </svg>
  );
}

// The hold time to show at a moment of the preview, in the recording's seconds.
export function previewHoldSeconds(status: CallStatus | null, previewMs: number): number {
  if (status === 'person_answered') return Math.floor(RECORDED_HOLD_MS / 1000);
  if (status !== 'on_hold' || HOLD_SPAN <= 0) return 0;
  const share = Math.min(1, Math.max(0, (previewMs - HOLD_FROM) / HOLD_SPAN));
  return Math.floor((share * RECORDED_HOLD_MS) / 1000);
}

export interface MapPreviewProps {
  readonly onStatus?: (status: CallStatus | null) => void; // the preview's call status, as it changes
}

export function MapPreview({ onStatus }: MapPreviewProps = {}) {
  const reducedMotion = useReducedMotion();
  const figure = useRef<HTMLElement>(null);
  const onScreen = useOnScreen(figure);
  const [paused, setPaused] = useState(false);
  const still = reducedMotion || paused;
  const running = !still && onScreen;
  const tree = useMemo(() => {
    const result = emptyTree(DEMO_COMPANY_ID);
    if (!result.ok) throw new Error(`emptyTree failed: ${result.error.code}`);
    return result.value;
  }, []);
  const [loop, setLoop] = useState(0);
  const [state, setState] = useState<CallState>(() => (still ? finished(tree) : startState(tree)));
  const layouts = useRef<{ loop: number; layout: Layout }>({ loop: -1, layout: new Map() });
  const loopStart = useRef(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (still) {
      setState(finished(tree));
      return undefined;
    }
    if (!running) return undefined;
    // The first loop opens on the main menu already heard, so the first
    // viewport never shows an empty map; later loops dial from the start.
    const skip = loop === 0 ? (EVENTS[1]?.at ?? 0) - T0 : 0;
    loopStart.current = performance.now() - skip;
    const opening = EVENTS.filter((event) => event.at - T0 <= skip);
    setState(opening.reduce((current, event) => reduceCall(current, { kind: 'event', event }), startState(tree)));
    const timers = EVENTS.filter((event) => event.at - T0 > skip).map((event) =>
      window.setTimeout(() => {
        setState((current) => reduceCall(current, { kind: 'event', event }));
      }, event.at - T0 - skip),
    );
    timers.push(
      window.setTimeout(() => {
        setLoop((n) => n + 1);
      }, LOOP_MS - skip),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [loop, still, running, tree]);

  // A drawn node never moves within a loop; a new loop starts a new map.
  const layout = useMemo(() => {
    const previous = layouts.current.loop === loop ? layouts.current.layout : new Map();
    const next = placeNew(previous, state.view);
    layouts.current = { loop, layout: next };
    return next;
  }, [state.view, loop]);

  const status = state.status;
  useEffect(() => {
    onStatus?.(status);
  }, [status, onStatus]);

  // The hold timer counts while the preview is on hold.
  const holding = running && status === 'on_hold';
  useEffect(() => {
    if (!holding) return undefined;
    const tick = () => setNow(performance.now() - loopStart.current);
    tick();
    const timer = window.setInterval(tick, 250);
    return () => {
      window.clearInterval(timer);
    };
  }, [holding]);
  const seconds = previewHoldSeconds(status, now);

  return (
    <figure className="preview" data-status={status ?? 'connecting'} data-still={still ? 'yes' : 'no'} ref={figure}>
      <div className="preview__frame">
        <div className="preview__map" aria-hidden="true">
          <LiveMap
            key={still ? 'still' : loop}
            view={state.view}
            layout={layout}
            ring={ringFor(status)}
            signal={still ? 'still' : signalFor(status)}
            pendingKey={pendingKey(state.events)}
            interactive={false}
            label="Preview of a menu map"
          />
        </div>
        {!reducedMotion && (
          <button
            type="button"
            className="preview__pause"
            aria-label={paused ? PLAY_LABEL : PAUSE_LABEL}
            title={paused ? PLAY_LABEL : PAUSE_LABEL}
            onClick={() => {
              setPaused((value) => !value);
              setLoop((n) => n + 1);
            }}
          >
            <PauseMark paused={paused} />
          </button>
        )}
        <div className="preview__strip" aria-hidden="true">
          <span className="preview__status" data-status={status ?? 'connecting'}>
            <span className="preview__light" />
            <span className="preview__words">
              <span className="preview__caption-text">{caption(state)}</span>
              <span className="preview__note">{PREVIEW_NOTE_SHORT}</span>
            </span>
          </span>
          <span
            className="preview__time"
            data-holding={status === 'on_hold' || status === 'person_answered' ? 'yes' : 'no'}
            data-idle={seconds === 0 && status !== 'on_hold' ? 'yes' : 'no'}
          >
            {seconds === 0 && status !== 'on_hold' ? NOT_ON_HOLD_TEXT : formatDuration(seconds)}
          </span>
        </div>
      </div>
      <figcaption className="sr-only">{PREVIEW_NOTE}</figcaption>
    </figure>
  );
}
