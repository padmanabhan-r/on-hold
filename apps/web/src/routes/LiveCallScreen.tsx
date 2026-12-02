// The Live call screen (Req 3.7, 4, 5, 6, 9). The menu map is the hero; the
// status, hold timer and transcript support it. On a laptop the map takes the
// main column and the rest sits in a side column (Req 9.7), beside the app's
// sidebar. On a phone it is the whole screen, with a way back to the app.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MapView } from '@on-hold/menu-map';
import { joinsByPhone, useAccount } from '../calls/AccountProvider.tsx';
import { hasEnded, useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY_ID } from '@on-hold/protocol';
import { holdSeconds, joinSecondsLeft, type CallStatus } from '../calls/call-state.ts';
import { companyName, findCompany } from '../companies.ts';
import type { LightTone } from '../components/AppShell.tsx';
import { WIDE_QUERY } from '../components/AppShell.tsx';
import { Banner } from '../components/Banner.tsx';
import { EndCallButton, EndCallConfirm } from '../components/EndCall.tsx';
import { JoinPanel } from '../components/JoinPanel.tsx';
import { ListenIn } from '../components/ListenIn.tsx';
import { LiveMap } from '../components/LiveMap.tsx';
import { MapList } from '../components/MapList.tsx';
import { BackMark } from '../components/NavIcons.tsx';
import { NotifyControl } from '../components/NotifyControl.tsx';
import { useMicrophone, useWakeLock, type MicState } from '../components/use-live-page.ts';
import { StatusPanel } from '../components/StatusPanel.tsx';
import { OnLinePanel, TakeOverControl } from '../components/TakeOver.tsx';
import { TranscriptLine } from '../components/TranscriptLine.tsx';
import { useStarter } from '../components/Starter.tsx';
import { sampleSummary } from '../calls/sample.ts';
import { useMedia } from '../components/use-media.ts';
import { thisCallOnly, withFullWords } from '../map/focus.ts';
import type { Layout } from '../map/grid-layout.ts';
import { nodeNames, stepLabels } from '../map/node-names.ts';
import { pendingKey, ringFor, signalFor } from '../map/signal.ts';
import { followLink, navigate } from '../router.ts';
import { LIVE_APP_URL } from './NewCallScreen.tsx';

export const MAP_ERROR_TEXT = "The map couldn't be updated";
export const CONNECTION_LOST_TEXT = 'Connection lost, reconnecting';
export const SAVE_FAILED_TEXT = "Couldn't save this call on this device";
export const TREE_CLEARED_TEXT = "A saved menu couldn't be read and was cleared";
export const DEMO_NOTE = 'A recorded sample. No phone call is placed.';
// One line, like the recorded demo's note: the Fictional tag beside the name says the rest.
export const liveNote = (demo: boolean) => (demo ? 'A real sample call to On Hold’s own line.' : 'A real call.');
// While a live call runs and the user hasn't joined, the page must stay open
// so the call can ring here (call-engine Req 8.12).
export const KEEP_OPEN_TEXT = 'Keep this page open.';
export const KEEP_OPEN_WHY = 'The call rings here.';
export const RING_FAILED_TEXT = "This page couldn't get ready to ring. It tries again when you tap Join.";
export const MIC_BLOCKED_TEXT = "The microphone is blocked, so you can't join here. Allow it for this site in the browser's settings.";
export const MIC_BUTTON = 'Allow the microphone';
export const GET_READY_LABEL = 'Get ready for the person';
// On the map, where the user took the line (take over, 1 Dec 2026).
export const TOOK_OVER_FLAG = 'You took over here';
// The recorded sample places no call: after Join, Morgan's one recorded line
// plays and the end card says what a real call would do next.
export const MORGAN_HELLO_SRC = '/audio/morgan-hello.mp3';
export const THROUGH_TITLE = 'You’re through';
export const THROUGH_TEXT = 'On a real call you’d be talking to Morgan now.';
export const SUMMARY_TITLE = 'Summary';
export const START_ANOTHER_BUTTON = 'Start another call';
// The recorded sample ends where it began: run it again, or call a real company.
export const SAMPLE_AGAIN_BUTTON = 'Run the sample again';
export const CALL_AGAIN_BUTTON = 'Call again';
export const REAL_CALL_LINK = 'Call a real company';
export const REAL_CALL_NOTE = 'Opens call.hammerlimbo.site, where real calls run.';
export const SAVED_LINK = 'See the saved menu';
// On a real call these sit under Listen in; the sample shows they exist without pretending.
export const SAMPLE_FEATURES_TEXT = 'On a real call you can also Listen in, and Take over to talk yourself.';
export const PATH_SO_FAR = 'The path so far';
export const PATH_TAKEN = 'The path it took';
export const missedText = (agent: string | null, saved: boolean) =>
  `You missed ${agent ?? 'them'}.${saved ? ' Call again — the saved menu goes straight to the queue.' : ' Call again when you’re ready.'}`;

function lightTone(status: CallStatus | null, ended: boolean): LightTone {
  if (ended) return 'idle';
  return status === 'person_answered' || status === 'joined' || status === 'taken_over' ? 'answered' : 'working';
}

// The head line (Req 4.5): the short name of each active node after the
// start, in path order, joined by "›".
export function headSegments(view: MapView, labels?: ReadonlyMap<string, string>): string[] {
  const names = nodeNames(view, labels);
  return view.nodes
    .filter((node) => node.active && node.kind !== 'start')
    .sort((a, b) => a.depth - b.depth)
    .map((node) => names.get(node.id) ?? '');
}
function HeadLine({ view, labels }: { readonly view: MapView; readonly labels?: ReadonlyMap<string, string> }) {
  const segments = headSegments(view, labels);
  if (segments.length === 0) return null;
  return (
    <p className="head-line" data-testid="head-line">
      {segments.map((segment, index) => (
        <span key={index} className="head-line__part">
          {index > 0 && <span className="head-line__sep"> › </span>}
          <span className="head-line__text">{segment}</span>
        </span>
      ))}
    </p>
  );
}

// The phone's bar over the live call: back to the app, with the call's light.
function LiveBar({ light, children }: { readonly light: LightTone; readonly children?: ReactNode }) {
  return (
    <header className="bar live-bar">
      <a className="brand brand--back" href="/app" onClick={followLink('/app')}>
        <BackMark />
        <span className="brand__light" data-tone={light} aria-hidden="true" />
        On Hold
      </a>
      {children}
    </header>
  );
}

export const CONNECTING_TITLE = 'Starting your call';

function NoCall({ phone, connecting }: { readonly phone: boolean; readonly connecting: boolean }) {
  if (connecting) {
    return (
      <div className="screen">
        {phone && <LiveBar light="working" />}
        <main className="page" id="main">
          <h1 className="page-title">{CONNECTING_TITLE}</h1>
          <p className="lede" role="status">
            On Hold is placing the call. Its menu map draws itself here in a moment.
          </p>
        </main>
      </div>
    );
  }
  return (
    <div className="screen">
      {phone && <LiveBar light="idle" />}
      <main className="page" id="main">
        <h1 className="page-title">No call right now</h1>
        <p className="lede">Start a call and its menu map draws itself here.</p>
        <p>
          <a className="button button--primary" href="/app" onClick={followLink('/app')}>
            Start a call
          </a>
        </p>
      </main>
    </div>
  );
}

interface EndedPanelProps {
  readonly summary: string | null;
  readonly companyId: string;
  readonly saved: boolean; // the menu worked through is kept on this device
  readonly missed: boolean;
  readonly through: boolean; // the recorded sample, joined: the green end card
  readonly sample: boolean; // the recorded sample: its next steps are to run it again or call for real
  readonly onAgain: () => void; // starts the sample again
}

// The end of a call leads with what happened and what to do next; the map gives way.
function EndedPanel({ summary, companyId, saved, missed, through, sample, onAgain }: EndedPanelProps) {
  const company = findCompany(companyId);
  const heading = useRef<HTMLHeadingElement>(null);
  // Whoever ended it, the summary takes focus, so a screen reader starts there.
  useEffect(() => {
    heading.current?.focus({ preventScroll: false });
  }, []);
  return (
    <section className="ended" data-through={through ? 'yes' : 'no'} aria-labelledby="ended-title">
      {through && (
        <div className="ended__through">
          <p className="ended__through-title">{THROUGH_TITLE}</p>
          <p className="ended__through-text">{THROUGH_TEXT}</p>
        </div>
      )}
      <h2 className="section-title" id="ended-title" ref={heading} tabIndex={-1}>
        {SUMMARY_TITLE}
      </h2>
      {missed && <p className="ended__missed">{missedText(company?.fictional === true ? 'Morgan' : null, saved)}</p>}
      <p className="ended__summary" data-testid="summary">
        {summary ?? 'The summary arrives in a moment.'}
      </p>
      {company?.fictional === true && (
        <p className="ended__note">
          {company.name} is a fictional company{company.agentSimulated ? ' and its agent is simulated' : ''}.
        </p>
      )}
      <div className="ended__actions">
        {sample ? (
          <>
            <button type="button" className="button button--primary" onClick={onAgain}>
              {missed ? CALL_AGAIN_BUTTON : SAMPLE_AGAIN_BUTTON}
            </button>
            <a className="button button--quiet" href={LIVE_APP_URL} aria-describedby="ended-real-note">
              {REAL_CALL_LINK}
            </a>
          </>
        ) : (
          <button type="button" className="button button--primary" onClick={() => navigate('/app')}>
            {START_ANOTHER_BUTTON}
          </button>
        )}
      </div>
      {sample && (
        <p className="ended__note" id="ended-real-note">
          {REAL_CALL_NOTE}
        </p>
      )}
      <p className="ended__links">
        {saved && (
          <>
            <span className="ended__saved-mark" aria-hidden="true" />
            <span>The menu this call worked through is saved on this device.</span>{' '}
            <a className="text-link" href={`/app/saved/${companyId}`} onClick={followLink(`/app/saved/${companyId}`)}>
              {SAVED_LINK}
            </a>
            {' · '}
          </>
        )}
        <a className="text-link" href="/app/calls" onClick={followLink('/app/calls')}>
          Past calls
        </a>
      </p>
    </section>
  );
}

// The recorded sample's one line from Morgan, played once after Join.
function useMorganHello(play: boolean) {
  const played = useRef(false);
  useEffect(() => {
    if (!play || played.current || typeof Audio === 'undefined') return;
    played.current = true;
    try {
      const audio = new Audio(MORGAN_HELLO_SRC);
      // A browser that refuses to play just shows the end card.
      void Promise.resolve(audio.play()).catch(() => undefined);
    } catch {
      // No audio here at all: the end card still says what happened.
    }
  }, [play]);
}

interface FooterProps {
  readonly status: CallStatus | null;
  readonly inBrowser: boolean;
  readonly byPhone?: boolean; // a real call that rings your phone
  readonly mic: MicState;
  readonly onMic: () => void;
}

export const PHONE_RINGS_TEXT = 'Your phone rings when a person answers. Press 1 to join.';

// The recorded sample plays by itself.
export const SAMPLE_FOOT_TEXT = 'The sample plays by itself. Join appears when Morgan answers.';

function Footer({ status, inBrowser, byPhone = false, mic, onMic }: FooterProps) {
  let text: string | null = inBrowser ? null : SAMPLE_FOOT_TEXT;
  if (byPhone) text = PHONE_RINGS_TEXT;
  // On a live call the microphone is asked for now, on hold, never under the
  // Join countdown; beside it, Notify me. Each asks only when tapped.
  const askMic = inBrowser && mic === 'prompt';
  return (
    <footer className="foot" data-ready={askMic ? 'two' : 'one'}>
      <p className="foot__text">
        {text ?? (
          <>
            {KEEP_OPEN_TEXT}
            {/* On a short phone the first sentence carries it, above the buttons. */}
            <span className="foot__why"> {KEEP_OPEN_WHY}</span>
          </>
        )}
      </p>
      {status !== 'joined' && (
        <div className="foot__ready" role="group" aria-label={GET_READY_LABEL}>
          <NotifyControl live={inBrowser} />
          {askMic && (
            <button type="button" className="bar-button" onClick={onMic}>
              {MIC_BUTTON}
            </button>
          )}
        </div>
      )}
    </footer>
  );
}

export function LiveCallScreen() {
  const { call, session, connection, connecting, treeCleared, saveFailed, joinsInBrowser, ringState, join, end, layoutFor } = useCall();
  const [confirming, setConfirming] = useState(false);
  const [listening, setListening] = useState(false);
  const onListening = useCallback((on: boolean) => setListening(on), []);
  const endButton = useRef<HTMLButtonElement>(null);
  const { run: again } = useStarter();
  const phone = !useMedia(WIDE_QUERY);
  // Every call draws its own map: only this call's path, never an earlier call's (map/focus.ts).
  const callView = call?.view ?? null;
  const callEvents = call?.events;
  const view = useMemo(
    () => (callView === null ? null : withFullWords(thisCallOnly(callView), (callEvents ?? []).flatMap((e) => (e.type === 'menu_heard' ? [e.text] : [])))),
    [callView, callEvents],
  );
  const labels = useMemo(() => stepLabels(callEvents ?? []), [callEvents]);
  // One layout per view: the 1 s tick re-renders the screen but never rebuilds the map.
  const layout = useMemo<Layout | null>(() => (view === null ? null : layoutFor(view)), [view, layoutFor]);
  const account = useAccount();
  // A real call rings your phone when you chose that; the page then needs no microphone.
  const byPhone = joinsByPhone(account.state, session !== null && session.companyId !== DEMO_COMPANY_ID);
  const ringsHere = joinsInBrowser && !byPhone;
  const waiting = ringsHere && call !== null && !hasEnded(call) && call.status !== 'joined';
  const [mic, askMic] = useMicrophone(waiting);
  // A phone left face up must not lock while the call can still ring here.
  useWakeLock(waiting);
  // The recorded sample places no call: Join plays Morgan's line instead.
  useMorganHello(!joinsInBrowser && call !== null && call.userJoined);

  if (call === null || session === null || layout === null) return <NoCall phone={phone} connecting={connecting} />;

  const ended = hasEnded(call);
  const status = call.status;
  const company = findCompany(session.companyId);
  const answered = status === 'person_answered';
  // You have the line yourself, after Take over, until it is handed back.
  const onLine = !ended && (call.takeOver === 'on_line' || call.takeOver === 'handing_back');
  const showHead = status === 'in_menu' || status === 'on_hold' || status === 'person_answered' || status === 'taken_over';
  const endCall = ended ? null : <EndCallButton ref={endButton} expanded={confirming} onClick={() => setConfirming(true)} />;
  const endedPanel = ended ? (
    <EndedPanel
      summary={joinsInBrowser ? call.summary : sampleSummary(call.summary, call.userJoined)}
      companyId={session.companyId}
      saved={call.path !== null && !saveFailed}
      missed={status === 'missed'}
      through={!joinsInBrowser && call.userJoined}
      sample={!joinsInBrowser}
      onAgain={() => void again(session.companyId, session.reason)}
    />
  ) : null;

  return (
    <div
      className={answered ? 'screen live live--compact' : 'screen live'}
      data-status={status ?? 'connecting'}
      data-signal={signalFor(status)}
    >
      {phone && <LiveBar light={lightTone(status, ended)}>{endCall}</LiveBar>}
      {confirming && !ended && (
        <EndCallConfirm
          onConfirm={() => {
            setConfirming(false);
            end();
          }}
          onCancel={() => {
            setConfirming(false);
            endButton.current?.focus();
          }}
        />
      )}
      <main className="live__main" id="main">
        <header className="call-head">
          {!phone && endCall !== null && <div className="call-head__end">{endCall}</div>}
          <h1 className="call-head__company">
            {companyName(session.companyId)}
            {company?.fictional === true && (
              <>
                {' '}
                <span className="tag" aria-hidden="true">
                  Fictional
                </span>
              </>
            )}
          </h1>
          {company?.fictional === true && <p className="sr-only">A fictional company.</p>}
          <p className="call-head__reason">
            <q>{session.reason}</q>
          </p>
          <ListenIn
            // Until you join: it stops at the Join tap, at Take over, and when your phone rings for a real call.
            active={!ended && status !== 'joined' && !call.joinRequested && call.takeOver === 'none' && status !== 'taken_over' && !(byPhone && answered)}
            note={joinsInBrowser ? liveNote(company?.fictional === true) : DEMO_NOTE}
            companyName={companyName(session.companyId)}
            onListening={onListening}
          />
          {!ended && <TakeOverControl byPhone={byPhone} listening={listening} />}
          {!ended && !joinsInBrowser && <p className="call-head__demo call-head__features">{SAMPLE_FEATURES_TEXT}</p>}
        </header>
        <div className="live__banners">
          {connection === 'lost' && <Banner tone="error">{CONNECTION_LOST_TEXT}</Banner>}
          {waiting && ringState === 'failed' && <Banner tone="error">{RING_FAILED_TEXT}</Banner>}
          {waiting && mic === 'denied' && <Banner tone="error">{MIC_BLOCKED_TEXT}</Banner>}
          {treeCleared && <Banner tone="info">{TREE_CLEARED_TEXT}</Banner>}
          {saveFailed && <Banner tone="error">{SAVE_FAILED_TEXT}</Banner>}
        </div>
        {ended && phone && endedPanel}
        <section className="map-pane" aria-label="Menu map">
          {showHead && <HeadLine view={call.view} labels={labels} />}
          {call.mapError && <Banner tone="error">{MAP_ERROR_TEXT}</Banner>}
          <LiveMap
            view={view ?? call.view}
            layout={layout}
            ring={ringFor(status)}
            signal={signalFor(status)}
            pendingKey={pendingKey(call.events)}
            hereFlag={call.tookOverAt === null ? null : TOOK_OVER_FLAG}
            labels={labels}
            focus={(answered || onLine) && phone ? 'here' : 'all'}
            label={`Menu map of ${companyName(session.companyId)}. The same path is listed under ${ended ? PATH_TAKEN : PATH_SO_FAR}.`}
          />
        </section>
        <div className="side">
          {ended && !phone && endedPanel}
          <StatusPanel
            status={status}
            holdSeconds={holdSeconds(call)}
            ended={ended}
            compact={answered && phone}
            held={ended || status === 'joined' || onLine}
            sample={!joinsInBrowser}
          />
          {/* On a laptop the keypad sits beside the map; on a phone it takes the footer's place. */}
          {onLine && !answered && !phone && <OnLinePanel byPhone={byPhone} />}
          <TranscriptLine line={call.transcript} stopped={call.userJoined || onLine} simulated={session.companyId === DEMO_COMPANY_ID} />
          <MapList path={call.path} title={ended ? PATH_TAKEN : PATH_SO_FAR} />
        </div>
      </main>
      {answered && (
        <JoinPanel
          secondsLeft={joinSecondsLeft(call)}
          requested={call.joinRequested}
          inBrowser={ringsHere}
          byPhone={byPhone}
          needsMic={mic === 'prompt'}
          onJoin={join}
        />
      )}
      {onLine && !answered && phone && <OnLinePanel byPhone={byPhone} />}
      {!answered && !ended && !onLine && status !== 'joined' && <Footer status={status} inBrowser={ringsHere} byPhone={byPhone} mic={mic} onMic={() => void askMic()} />}
    </div>
  );
}
