// Runs one call at a time for the screens. It feeds the Event_Source's
// Call_Events and connection state through reduceCall, ticks the clock once a second, saves
// the tree and a Past_Call when the call ends, shows the notification when a
// person answers, and lets join reach the source at most once per call.
// Screens see only useCall(); they never touch the source (Req 2.2).
import { sampleSummary } from './sample.ts';
import type { MapView, TimeValue } from '@on-hold/menu-map';
import type { CallEvent, ListenAudio, StartByNumberRequest, StartRefusal, StartRequest } from '@on-hold/protocol';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COMPANIES, companyName, findCompany, fromListed, knownCompanies, rememberCompanies, type Company } from '../companies.ts';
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
import { canTakeOver, createCallState, holdSeconds, reduceCall, type CallInput, type CallState, type CallStatus } from './call-state.ts';
import type { ConnectionState, EventSource, RingState, StartProblem } from './event-source.ts';
import { browserPlayerContext, type PlayerContext } from './listen-player.ts';

// What the screens know about the call besides its Call_Events.
export interface CallSession {
  readonly companyId: string;
  readonly reason: string;
  readonly goalLabel: string;
  readonly requestedAt: TimeValue;
}

export type StartOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly refusal: StartRefusal; readonly problem?: undefined } // a cap is reached (Req 2.6)
  // A live refusal (a real-call cap, a dial rule, sign-in), or with no problem: the source failed, or a call is already live
  | { readonly ok: false; readonly refusal: null; readonly problem?: StartProblem };

export interface CallContextValue {
  readonly call: CallState | null; // the current call, or the last one once it ended
  readonly session: CallSession | null;
  readonly live: boolean; // a call is under way and hasn't ended
  readonly connecting: boolean; // a call to a typed number started; its company isn't known yet
  readonly companies: readonly Company[]; // the companies this page can call
  readonly dialsNumbers: boolean; // a typed number can be sent to the server (live calls)
  readonly connection: ConnectionState;
  readonly treeCleared: boolean; // the stored tree couldn't be read at call start
  readonly saveFailed: boolean; // a Local_Store write failed when the call ended
  readonly notify: NotifyState | 'checking';
  readonly joinsInBrowser: boolean; // a live call: Join brings it to this page
  readonly ringState: RingState | null; // live calls: whether this page can ring
  // Listen in (live calls): ask for the call's audio, and hear it. Receive-only.
  readonly canListen: boolean;
  listen(on: boolean): void;
  onListenAudio(listener: (audio: ListenAudio) => void): () => void;
  newPlayerContext(): PlayerContext | null;
  start(request: StartRequest | StartByNumberRequest): Promise<StartOutcome>;
  join(): void;
  end(): void;
  // Take over and hand back (live calls): put yourself on the line before a
  // person answers, press the menu's keys yourself, and give it back.
  readonly offersTakeOver: boolean;
  takeOver(): void;
  handBack(): void;
  sendDigits(digits: string): void;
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
  readonly playerContext?: (() => PlayerContext | null) | undefined; // tests pass their own
  readonly children: ReactNode;
}

// The goal the call worked toward: the company's, or the one its first event named.
function goalOf(state: CallState, session: CallSession): string {
  if (session.goalLabel !== '') return session.goalLabel;
  for (const event of state.events) if (event.type === 'call_started' && event.goalLabel !== '') return event.goalLabel;
  return 'call';
}

// The call's length, start to end, from the server's own times for both.
function lengthOf(state: CallState): number | null {
  const started = state.events.find((event) => event.type === 'call_started');
  const ended = state.events.find((event) => event.type === 'call_ended');
  if (started === undefined || ended === undefined || ended.at < started.at) return null;
  return Math.round((ended.at - started.at) / 1000);
}

function pastCallOf(state: CallState, session: CallSession, endedByYou: boolean, sample: boolean): PastCall | null {
  if (state.status !== 'ended' && state.status !== 'missed' && state.status !== 'cut_off') return null;
  const length = lengthOf(state);
  const name = companyName(session.companyId);
  return {
    id: state.callId,
    date: Math.floor(session.requestedAt),
    companyId: session.companyId,
    reason: session.reason,
    goalLabel: goalOf(state, session),
    status: state.status,
    holdSeconds: holdSeconds(state),
    summary: sample ? sampleSummary(state.summary, state.userJoined) : state.summary,
    ...(state.path === null ? {} : { path: state.path }),
    answered: state.personAt !== null,
    joined: state.userJoined,
    ...(length === null ? {} : { lengthSeconds: length }),
    ...(endedByYou ? { endedByYou: true } : {}),
    ...(name !== session.companyId ? { companyName: name.slice(0, 80) } : {}),
    ...(sample ? { sample: true } : {}),
  };
}

export function CallProvider({ source, store, notifyEnv, clock = Date.now, playerContext = browserPlayerContext, children }: CallProviderProps) {
  const [call, setCall] = useState<CallState | null>(null);
  const [session, setSession] = useState<CallSession | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connected');
  const [treeCleared, setTreeCleared] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [notify, setNotify] = useState<NotifyState | 'checking'>('checking');
  const [ringState, setRingState] = useState<RingState | null>(null);
  const [companies, setCompanies] = useState<readonly Company[]>(COMPANIES);
  const [connecting, setConnecting] = useState(false);

  // The reducer runs outside React's updaters, so join can tell at once
  // whether it was accepted, and each side effect runs once per transition.
  const callRef = useRef<CallState | null>(null);
  const sessionRef = useRef<CallSession | null>(null);
  const pendingRef = useRef<CallEvent[]>([]); // Call_Events that came before start resolved
  // A call to a typed number: its company is named by its first event, so
  // its events wait here until then.
  const awaitingRef = useRef<{ readonly callId: string; readonly reason: string; readonly requestedAt: number; readonly events: CallEvent[] } | null>(null);
  const startingRef = useRef(false);
  const notifiedRef = useRef(false);
  const savedRef = useRef(false);
  const endedByYouRef = useRef(false); // End call was tapped on this call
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
      const pastCall = pastCallOf(next, current, endedByYouRef.current, !source.joinsInBrowser);
      let ok = pastCall === null || store.savePastCall(pastCall);
      if (firstEnd) {
        savedRef.current = true;
        // The tree from the last merge with no Path_Error, or the start tree (Req 8.1).
        ok = store.saveTree(next.tree) && ok;
      }
      if (!ok) setSaveFailed(true);
    },
    [notifyEnv, store, source],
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

  // Sets up the call on screen once its company is known, then plays the events that came first.
  const begin = useCallback(
    (callId: string, companyId: string, reason: string, requestedAt: number, events: readonly CallEvent[]) => {
      const loaded = store.loadTree(companyId);
      const nextSession: CallSession = {
        companyId,
        reason,
        goalLabel: findCompany(companyId)?.goalLabel ?? '',
        requestedAt,
      };
      const state = createCallState({ callId, startTree: loaded.tree, now: requestedAt });
      sessionRef.current = nextSession;
      callRef.current = state;
      notifiedRef.current = false;
      savedRef.current = false;
      endedByYouRef.current = false;
      setSession(nextSession);
      setCall(state);
      setTreeCleared(loaded.cleared);
      setSaveFailed(false);
      for (const event of events) apply({ kind: 'event', event });
    },
    [store, apply],
  );

  // An event for a call to a typed number, before its company is known.
  const awaitCompany = useCallback(
    (event: CallEvent) => {
      const awaiting = awaitingRef.current;
      if (awaiting === null || event.callId !== awaiting.callId) return;
      awaiting.events.push(event);
      if (event.type !== 'call_started') return;
      awaitingRef.current = null;
      setConnecting(false);
      begin(awaiting.callId, event.companyId, awaiting.reason, awaiting.requestedAt, awaiting.events);
    },
    [begin],
  );

  useEffect(() => {
    const offEvent = source.onEvent((event) => {
      if (startingRef.current) {
        pendingRef.current.push(event);
        return;
      }
      if (awaitingRef.current !== null) {
        awaitCompany(event);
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
  }, [source, apply, awaitCompany, clock]);

  // A live build reads the server's company list once: names and ids only.
  useEffect(() => {
    if (source.companies === undefined) return undefined;
    let cancelled = false;
    source
      .companies()
      .then((listed) => {
        if (cancelled) return;
        rememberCompanies(listed.map(fromListed));
        setCompanies(knownCompanies());
      })
      .catch(() => undefined); // the demo stays on offer without the list
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    let cancelled = false;
    void checkNotifications(notifyEnv).then((state) => {
      if (!cancelled) setNotify((current) => (current === 'checking' ? state : current));
    });
    return () => {
      cancelled = true;
    };
  }, [notifyEnv]);

  const live = connecting || (call !== null && !hasEnded(call));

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
    async (request: StartRequest | StartByNumberRequest): Promise<StartOutcome> => {
      if (startingRef.current || awaitingRef.current !== null || (callRef.current !== null && !hasEnded(callRef.current))) {
        return { ok: false, refusal: null };
      }
      const byNumber = 'number' in request;
      const startByNumber = source.startByNumber?.bind(source);
      if (byNumber && startByNumber === undefined) return { ok: false, refusal: null };
      startingRef.current = true;
      pendingRef.current = [];
      let result;
      try {
        if ('number' in request) result = await (startByNumber ?? source.start.bind(source))(request as StartByNumberRequest & StartRequest);
        else result = await source.start(request);
      } catch {
        startingRef.current = false;
        return { ok: false, refusal: null };
      }
      startingRef.current = false;
      const pending = pendingRef.current;
      pendingRef.current = [];
      if (!result.ok) return 'refusal' in result ? { ok: false, refusal: result.refusal } : { ok: false, refusal: null, problem: result.problem };
      const now = Math.floor(clock());
      if (byNumber) {
        // The server named no company; the call's first event will.
        awaitingRef.current = { callId: result.callId, reason: request.reason, requestedAt: now, events: [] };
        setConnecting(true);
        for (const event of pending) awaitCompany(event);
        return { ok: true };
      }
      begin(result.callId, request.companyId, request.reason, now, pending);
      return { ok: true };
    },
    [source, clock, begin, awaitCompany],
  );

  const join = useCallback(() => {
    // The reducer accepts one join, while a person waits and time is left (Req 6.2).
    if (apply({ kind: 'join_requested' })) source.join();
  }, [apply, source]);

  const end = useCallback(() => {
    if (callRef.current === null || hasEnded(callRef.current)) return;
    endedByYouRef.current = true;
    source.end();
  }, [source]);

  const takeOver = useCallback(() => {
    const current = callRef.current;
    // Asked for once, during the menu or the hold; the state moves only if the server was asked.
    if (current === null || source.takeOver === undefined || !canTakeOver(current)) return;
    if (source.takeOver()) apply({ kind: 'take_over_requested' });
  }, [apply, source]);

  const handBack = useCallback(() => {
    if (apply({ kind: 'hand_back_requested' })) source.handBack?.();
  }, [apply, source]);

  const sendDigits = useCallback(
    (digits: string) => {
      if (callRef.current?.takeOver === 'on_line') source.sendDigits?.(digits);
    },
    [source],
  );

  const requestNotify = useCallback(async () => {
    setNotify(await requestNotifications(notifyEnv));
  }, [notifyEnv]);

  const listen = useCallback(
    (on: boolean) => {
      source.listen?.(on);
    },
    [source],
  );
  const onListenAudio = useCallback(
    (listener: (audio: ListenAudio) => void) => source.onListenAudio?.(listener) ?? (() => undefined),
    [source],
  );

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
      connecting,
      companies,
      dialsNumbers: source.startByNumber !== undefined,
      connection,
      treeCleared,
      saveFailed,
      notify,
      joinsInBrowser: source.joinsInBrowser,
      ringState,
      canListen: source.listen !== undefined && source.onListenAudio !== undefined,
      listen,
      onListenAudio,
      newPlayerContext: playerContext,
      start,
      join,
      end,
      offersTakeOver: source.takeOver !== undefined && source.handBack !== undefined,
      takeOver,
      handBack,
      sendDigits,
      requestNotify,
      layoutFor,
      store,
      clock,
    }),
    [call, session, live, connecting, companies, connection, treeCleared, saveFailed, notify, source, ringState, listen, onListenAudio, playerContext, start, join, end, takeOver, handBack, sendDigits, requestNotify, layoutFor, store, clock],
  );

  return <CallContext value={value}>{children}</CallContext>;
}
