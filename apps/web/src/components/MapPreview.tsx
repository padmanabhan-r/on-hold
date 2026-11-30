// The start screen's hero: the recorded demo call, muted and sped up,
// drawing its phone menu as a map in miniature, on a calm loop. The same map,
// the same arrows, key ripples and pager ring as a live call. Under reduced
// motion it shows the finished call, still.
import { emptyTree, type MenuTree } from '@on-hold/menu-map';
import { DEMO_COMPANY_ID, FIRST_RECORDING, type CallEvent, type CallEventBody } from '@on-hold/protocol';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createCallState, reduceCall, type CallState } from '../calls/call-state.ts';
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

export function MapPreview() {
  const reducedMotion = useReducedMotion();
  const tree = useMemo(() => {
    const result = emptyTree(DEMO_COMPANY_ID);
    if (!result.ok) throw new Error(`emptyTree failed: ${result.error.code}`);
    return result.value;
  }, []);
  const [loop, setLoop] = useState(0);
  const [state, setState] = useState<CallState>(() => (reducedMotion ? finished(tree) : startState(tree)));
  const layouts = useRef<{ loop: number; layout: Layout }>({ loop: -1, layout: new Map() });

  useEffect(() => {
    if (reducedMotion) {
      setState(finished(tree));
      return undefined;
    }
    setState(startState(tree));
    const timers = EVENTS.map((event) =>
      window.setTimeout(() => {
        setState((current) => reduceCall(current, { kind: 'event', event }));
      }, event.at - T0),
    );
    timers.push(
      window.setTimeout(() => {
        setLoop((n) => n + 1);
      }, LOOP_MS),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [loop, reducedMotion, tree]);

  // A drawn node never moves within a loop; a new loop starts a new map.
  const layout = useMemo(() => {
    const previous = layouts.current.loop === loop ? layouts.current.layout : new Map();
    const next = placeNew(previous, state.view);
    layouts.current = { loop, layout: next };
    return next;
  }, [state.view, loop]);

  const status = state.status;
  return (
    <figure className="preview" data-status={status ?? 'connecting'}>
      <div className="preview__map" aria-hidden="true">
        <LiveMap
          key={loop}
          view={state.view}
          layout={layout}
          ring={ringFor(status)}
          signal={signalFor(status)}
          pendingKey={pendingKey(state.events)}
          interactive={false}
          label="Preview of a menu map"
        />
      </div>
      <figcaption className="preview__caption">
        <span className="preview__status" data-status={status ?? 'connecting'}>
          <span className="preview__light" aria-hidden="true" />
          <span aria-hidden="true">{caption(state)}</span>
        </span>
        <span className="preview__note">
          The recorded demo call to Cobweb Lane (fictional), muted and sped up.
        </span>
      </figcaption>
    </figure>
  );
}
