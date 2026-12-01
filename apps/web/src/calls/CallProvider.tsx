// Runs one call at a time for the screens. It feeds the Event_Source's
// Call_Events and connection state through reduceCall, ticks the clock once a second, saves
// the tree and a Past_Call when the call ends, shows the notification when a
// person answers, and lets join reach the source at most once per call.
// Screens see only useCall(); they never touch the source (Req 2.2).
import type { MapView, TimeValue } from '@on-hold/menu-map';
import type { CallEvent, StartRefusal, StartRequest } from '@on-hold/protocol';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { companyName, findCompany } from '../companies.ts';
import { placeNew, type Layout } from '../map/grid-layout.ts';
import {
  checkNotifications,
  requestNotifications,
  showPersonAnswered,
  type NotifyEnv,
  type NotifyState,
} from '../pwa/notify.ts';
import type { LocalStore } from '../store/local-store.ts';
import type { PastCall } from '../store/past-calls.ts';
import { createCallState, holdSeconds, reduceCall, type CallInput, type CallState, type CallStatus } from './call-state.ts';
import type { ConnectionState, EventSource, RingState } from './event-source.ts';

// What the screens know about the call besides its Call_Events.
export interface CallSession {
  readonly companyId: string;
  readonly reason: string;
  readonly goalLabel: string;
  readonly requestedAt: TimeValue;
}

export type StartOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly refusal: StartRefusal } // a cap is reached (Req 2.6)
  | { readonly ok: false; readonly refusal: null }; // the source failed, or a call is already live

export interface CallContextValue {
  readonly call: CallState | null; // the current call, or the last one once it ended
  readonly session: CallSession | null;
  readonly live: boolean; // a call is under way and hasn't ended
  readonly connection: ConnectionState;
  readonly treeCleared: boolean; // the stored tree couldn't be read at call start
  readonly saveFailed: boolean; // a Local_Store write failed when the call ended
  readonly notify: NotifyState | 'checking';
  readonly joinsInBrowser: boolean; // a live call: Join brings it to this page
  readonly ringState: RingState | null; // live calls: whether this page can ring
  start(request: StartRequest): Promise<StartOutcome>;
  join(): void;
  end(): void;
  requestNotify(): Promise<void>;
  // The grid for a company's map, kept for the whole session (Req 4.3).
  layoutFor(view: MapView): Layout;
  readonly store: LocalStore;
  readonly clock: () => number;
}

const CallContext = createContext<CallContextValue | null>(null);

export function useCall(): CallContextValue {
  const value = use(CallContext);
  if (value === null) throw new Error('useCall() needs a <CallProvider> above it');
  return value;
}

const TICK_MS = 250;

const FINAL: ReadonlySet<CallStatus> = new Set<CallStatus>(['ended', 'missed', 'cut_off']);

export function hasEnded(state: CallState | null): boolean {
  return state?.status != null && FINAL.has(state.status);
}

export interface CallProviderProps {
  readonly source: EventSource;
  readonly store: LocalStore;
  readonly notifyEnv: NotifyEnv;
  readonly clock?: (() => number) | undefined;
  readonly children: ReactNode;
}

function pastCallOf(state: CallState, session: CallSession): PastCall | null {
  if (state.status !== 'ended' && state.status !== 'missed' && state.status !== 'cut_off') return null;
  return {
    id: state.callId,
    date: Math.floor(session.requestedAt),
    companyId: session.companyId,
    reason: session.reason,
    goalLabel: session.goalLabel,
    status: state.status,
    holdSeconds: holdSeconds(state),
    summary: state.summary,
    ...(state.path === null ? {} : { path: state.path }),
    answered: state.personAt !== null,
    joined: state.userJoined,
  };
}

export function CallProvider({ source, store, notifyEnv, clock = Date.now, children }: CallProviderProps) {
  const [call, setCall] = useState<CallState | null>(null);
  const [session, setSession] = useState<CallSession | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connected');
  const [treeCleared, setTreeCleared] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [notify, setNotify] = useState<NotifyState | 'checking'>('checking');
  const [ringState, setRingState] = useState<RingState | null>(null);

  // The reducer runs outside React's updaters, so join can tell at once
  // whether it was accepted, and each side effect runs once per transition.
  const callRef = useRef<CallState | null>(null);
  const sessionRef = useRef<CallSession | null>(null);
  const pendingRef = useRef<CallEvent[]>([]); // Call_Events that came before start resolved
  const startingRef = useRef(false);
  const notifiedRef = useRef(false);
  const savedRef = useRef(false);
  const layoutsRef = useRef(new Map<string, Layout>());
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const afterChange = useCallback(
    (previous: CallState, next: CallState) => {
      const current = sessionRef.current;
      if (current === null) return;
      if (next.status === 'person_answered' && previous.status !== 'person_answered' && !notifiedRef.current) {
        notifiedRef.current = true;
        if (notifyRef.current === 'on') {
          const company = findCompany(current.companyId);
          void showPersonAnswered(notifyEnv, companyName(current.companyId), company?.fictional ?? false).then((shown) => {
            if (!shown) setNotify('off');
          });
        }
      }
      const ended = hasEnded(next);
      const firstEnd = ended && !savedRef.current;
      const summaryLater = ended && savedRef.current && next.summary !== previous.summary;
      if (!firstEnd && !summaryLater) return;
      const pastCall = pastCallOf(next, current);
      let ok = pastCall === null || store.savePastCall(pastCall);
      if (firstEnd) {
        savedRef.current = true;
        // The tree from the last merge with no Path_Error, or the start tree (Req 8.1).
        ok = store.saveTree(next.tree) && ok;
      }
      if (!ok) setSaveFailed(true);
    },
    [notifyEnv, store],
  );

  const apply = useCallback(
    (input: CallInput): boolean => {
      const previous = callRef.current;
      if (previous === null) return false;
      const next = reduceCall(previous, input);
      if (next === previous) return false;
      callRef.current = next;
      setCall(next);
      afterChange(previous, next);
      return true;
    },
    [afterChange],
  );

  useEffect(() => {
    const offEvent = source.onEvent((event) => {
      if (startingRef.current) {
        pendingRef.current.push(event);
        return;
      }
      if (apply({ kind: 'event', event })) apply({ kind: 'tick', now: Math.floor(clock()) });
    });
    const offConnection = source.onConnection((state) => {
      setConnection(state);
      apply({ kind: 'connection', state });
    });
    const offRing = source.onRingState?.((state) => setRingState(state));
    return () => {
      offEvent();
      offConnection();
      offRing?.();
    };
  }, [source, apply, clock]);

  useEffect(() => {
    let cancelled = false;
    void checkNotifications(notifyEnv).then((state) => {
      if (!cancelled) setNotify((current) => (current === 'checking' ? state : current));
    });
    return () => {
      cancelled = true;
    };
  }, [notifyEnv]);

  const live = call !== null && !hasEnded(call);

  // The clock for the hold timer and the Join_Window while the call is live
  // (Req 5.3, 6.1). Their shown seconds change once a second; reading the
  // clock four times a second keeps each change within 250 ms of when it is due.
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => {
      apply({ kind: 'tick', now: Math.floor(clock()) });
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [live, apply, clock]);

  const start = useCallback(
    async (request: StartRequest): Promise<StartOutcome> => {
      if (startingRef.current || (callRef.current !== null && !hasEnded(callRef.current))) {
        return { ok: false, refusal: null };
      }
      const loaded = store.loadTree(request.companyId);
      startingRef.current = true;
      pendingRef.current = [];
      let result;
      try {
        result = await source.start(request);
      } catch {
        startingRef.current = false;
        return { ok: false, refusal: null };
      }
      startingRef.current = false;
      const pending = pendingRef.current;
      pendingRef.current = [];
      if (!result.ok) return { ok: false, refusal: result.refusal };
      const now = Math.floor(clock());
      const nextSession: CallSession = {
        companyId: request.companyId,
        reason: request.reason,
        goalLabel: findCompany(request.companyId)?.goalLabel ?? '',
        requestedAt: now,
      };
      const state = createCallState({ callId: result.callId, startTree: loaded.tree, now });
      sessionRef.current = nextSession;
      callRef.current = state;
      notifiedRef.current = false;
      savedRef.current = false;
      setSession(nextSession);
      setCall(state);
      setTreeCleared(loaded.cleared);
      setSaveFailed(false);
      for (const event of pending) apply({ kind: 'event', event });
      return { ok: true };
    },
    [source, store, clock, apply],
  );

  const join = useCallback(() => {
    // The reducer accepts one join, while a person waits and time is left (Req 6.2).
    if (apply({ kind: 'join_requested' })) source.join();
  }, [apply, source]);

  const end = useCallback(() => {
    if (callRef.current !== null && !hasEnded(callRef.current)) source.end();
  }, [source]);

  const requestNotify = useCallback(async () => {
    setNotify(await requestNotifications(notifyEnv));
  }, [notifyEnv]);

  const layoutFor = useCallback((view: MapView): Layout => {
    const layouts = layoutsRef.current;
    const next = placeNew(layouts.get(view.companyId) ?? new Map(), view);
    layouts.set(view.companyId, next);
    return next;
  }, []);

  const value = useMemo<CallContextValue>(
    () => ({
      call,
      session,
      live,
      connection,
      treeCleared,
      saveFailed,
      notify,
      joinsInBrowser: source.joinsInBrowser,
      ringState,
      start,
      join,
      end,
      requestNotify,
      layoutFor,
      store,
      clock,
    }),
    [call, session, live, connection, treeCleared, saveFailed, notify, source, ringState, start, join, end, requestNotify, layoutFor, store, clock],
  );

  return <CallContext value={value}>{children}</CallContext>;
}
