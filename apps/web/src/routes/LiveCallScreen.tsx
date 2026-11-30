// The Live call screen (Req 3.7, 4, 5, 6, 9). The menu map is the hero; the
// status, hold timer and transcript support it. On a laptop the map takes the
// main column and the rest sits in a side column (Req 9.7).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapView } from '@on-hold/menu-map';
import { hasEnded, useCall } from '../calls/CallProvider.tsx';
import { holdSeconds, joinSecondsLeft, type CallStatus } from '../calls/call-state.ts';
import { companyName, findCompany } from '../companies.ts';
import { AppBar, type LightTone } from '../components/AppBar.tsx';
import { Banner } from '../components/Banner.tsx';
import { EndCallButton, EndCallConfirm } from '../components/EndCall.tsx';
import { JoinPanel } from '../components/JoinPanel.tsx';
import { LiveMap } from '../components/LiveMap.tsx';
import { MapList } from '../components/MapList.tsx';
import { NotifyControl } from '../components/NotifyControl.tsx';
import { useMicrophone, useWakeLock, type MicState } from '../components/use-live-page.ts';
import { StatusPanel } from '../components/StatusPanel.tsx';
import { TranscriptLine } from '../components/TranscriptLine.tsx';
import { useMedia } from '../components/use-media.ts';
import type { Layout } from '../map/grid-layout.ts';
import { nodeNames } from '../map/node-names.ts';
import { pendingKey, ringFor, signalFor } from '../map/signal.ts';
import { followLink, navigate } from '../router.ts';

export const MAP_ERROR_TEXT = "The map couldn't be updated";
export const CONNECTION_LOST_TEXT = 'Connection lost, reconnecting';
export const SAVE_FAILED_TEXT = "Couldn't save this call on this device";
export const TREE_CLEARED_TEXT = "A saved menu couldn't be read and was cleared";
export const DEMO_NOTE = 'Recorded demo. No phone call is placed.';
// One line, like the recorded demo's note: the Fictional tag beside the name says the rest.
export const liveNote = (demo: boolean) => (demo ? "A real call to On Hold's own demo line." : 'A real call.');
// While a live call runs and the user hasn't joined, the page must stay open
// so the call can ring here (call-engine Req 8.12).
export const KEEP_OPEN_TEXT = 'Keep this page open.';
export const KEEP_OPEN_WHY = 'The call rings here.';
export const RING_FAILED_TEXT = "This page couldn't get ready to ring. It tries again when you tap Join.";
export const MIC_BLOCKED_TEXT = "The microphone is blocked, so you can't join here. Allow it for this site in the browser's settings.";
export const MIC_BUTTON = 'Allow the microphone';

function lightTone(status: CallStatus | null, ended: boolean): LightTone {
  if (ended) return 'idle';
  return status === 'person_answered' || status === 'joined' ? 'answered' : 'working';
}

// The head line (Req 4.5): the short name of each active node after the
// start, in path order, joined by "›".
export function headSegments(view: MapView): string[] {
  const names = nodeNames(view);
  return view.nodes
    .filter((node) => node.active && node.kind !== 'start')
    .sort((a, b) => a.depth - b.depth)
    .map((node) => names.get(node.id) ?? '');
}
function HeadLine({ view }: { readonly view: MapView }) {
  const segments = headSegments(view);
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

function NoCall() {
  return (
    <div className="screen">
      <AppBar light="idle" homeLink />
      <main className="page" id="main">
        <h1 className="page-title">No call right now</h1>
        <p className="lede">Start a call and its menu map draws itself here.</p>
        <p>
          <a className="button button--primary" href="/" onClick={followLink('/')}>
            Start a call
          </a>
        </p>
      </main>
    </div>
  );
}

interface EndedPanelProps {
  readonly summary: string | null;
  readonly takeFocus: boolean;
  readonly companyId: string;
  readonly saved: boolean; // the menu worked through is kept on this device
}

function EndedPanel({ summary, takeFocus, companyId, saved }: EndedPanelProps) {
  const company = findCompany(companyId);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takeFocus) heading.current?.focus();
  }, [takeFocus]);
  return (
    <section className="ended" aria-labelledby="ended-title">
      <h2 className="section-title" id="ended-title" ref={heading} tabIndex={-1}>
        Summary
      </h2>
      <p className="ended__summary" data-testid="summary">
        {summary ?? 'The summary arrives in a moment.'}
      </p>
      {company?.fictional === true && (
        <p className="ended__note">
          {company.name} is a fictional company{company.agentSimulated ? ' and its agent is simulated' : ''}.
        </p>
      )}
      {saved && (
        <p className="ended__saved">
          <span className="ended__saved-mark" aria-hidden="true" />
          <span>
            The menu this call worked through is saved on this device.{' '}
            <a className="text-link" href={`/saved/${companyId}`} onClick={followLink(`/saved/${companyId}`)}>
              See the saved menu
            </a>
          </span>
        </p>
      )}
      <div className="ended__actions">
        <button type="button" className="button button--primary" onClick={() => navigate('/')}>
          Start another call
        </button>
        <a className="text-link" href="/saved" onClick={followLink('/saved')}>
          Saved menus and past calls
        </a>
      </div>
    </section>
  );
}

interface FooterProps {
  readonly status: CallStatus | null;
  readonly inBrowser: boolean;
  readonly mic: MicState;
  readonly onMic: () => void;
}

function Footer({ status, inBrowser, mic, onMic }: FooterProps) {
  const text =
    status === 'joined'
      ? 'You joined. The assistant handed the call over to you.'
      : inBrowser
        ? null
        : 'You can put your phone down.';
  // On a live call the microphone comes first: asked for now, on hold, not under the Join countdown.
  const askMic = inBrowser && mic === 'prompt';
  return (
    <footer className="foot">
      <p className="foot__text">
        {text ?? (
          <>
            {KEEP_OPEN_TEXT}
            {/* On a short phone the first sentence carries it, beside the microphone button. */}
            <span className="foot__why"> {KEEP_OPEN_WHY}</span>
          </>
        )}
      </p>
      {status !== 'joined' &&
        (askMic ? (
          <button type="button" className="bar-button" onClick={onMic}>
            {MIC_BUTTON}
          </button>
        ) : (
          <NotifyControl live={inBrowser} />
        ))}
    </footer>
  );
}

export function LiveCallScreen() {
  const { call, session, connection, treeCleared, saveFailed, joinsInBrowser, ringState, join, end, layoutFor } = useCall();
  const [confirming, setConfirming] = useState(false);
  const [endedByUser, setEndedByUser] = useState(false);
  const endButton = useRef<HTMLButtonElement>(null);
  const phone = !useMedia('(min-width: 960px)');
  const view = call?.view ?? null;
  // One layout per view: the 1 s tick re-renders the screen but never rebuilds the map.
  const layout = useMemo<Layout | null>(() => (view === null ? null : layoutFor(view)), [view, layoutFor]);
  const waiting = joinsInBrowser && call !== null && !hasEnded(call) && call.status !== 'joined';
  const [mic, askMic] = useMicrophone(waiting);
  // A phone left face up must not lock while the call can still ring here.
  useWakeLock(waiting);

  if (call === null || session === null || layout === null) return <NoCall />;

  const ended = hasEnded(call);
  const status = call.status;
  const company = findCompany(session.companyId);
  const answered = status === 'person_answered';
  const showHead = status === 'in_menu' || status === 'on_hold' || status === 'person_answered';

  return (
    <div
      className={answered ? 'screen live live--compact' : 'screen live'}
      data-status={status ?? 'connecting'}
      data-signal={signalFor(status)}
    >
      <AppBar light={lightTone(status, ended)} homeLink>
        {!ended && <EndCallButton ref={endButton} expanded={confirming} onClick={() => setConfirming(true)} />}
      </AppBar>
      {confirming && !ended && (
        <EndCallConfirm
          onConfirm={() => {
            setConfirming(false);
            setEndedByUser(true);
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
          <h1 className="call-head__company">
            {companyName(session.companyId)}
            {company?.fictional === true && (
              <>
                {' '}
                <span className="tag">Fictional</span>
              </>
            )}
          </h1>
          <p className="call-head__reason">
            <q>{session.reason}</q>
          </p>
          <p className="call-head__demo">{joinsInBrowser ? liveNote(company?.fictional === true) : DEMO_NOTE}</p>
        </header>
        <div className="live__banners">
          {connection === 'lost' && <Banner tone="error">{CONNECTION_LOST_TEXT}</Banner>}
          {waiting && ringState === 'failed' && <Banner tone="error">{RING_FAILED_TEXT}</Banner>}
          {waiting && mic === 'denied' && <Banner tone="error">{MIC_BLOCKED_TEXT}</Banner>}
          {treeCleared && <Banner tone="info">{TREE_CLEARED_TEXT}</Banner>}
          {saveFailed && <Banner tone="error">{SAVE_FAILED_TEXT}</Banner>}
        </div>
        <section className="map-pane" aria-label="Menu map">
          {showHead && <HeadLine view={call.view} />}
          {call.mapError && <Banner tone="error">{MAP_ERROR_TEXT}</Banner>}
          <LiveMap
            view={call.view}
            layout={layout}
            ring={ringFor(status)}
            signal={signalFor(status)}
            pendingKey={pendingKey(call.events)}
            focus={answered && phone ? 'here' : 'all'}
            label={`Menu map of ${companyName(session.companyId)}. The same path is listed under The path so far.`}
          />
        </section>
        <div className="side">
          <StatusPanel status={status} holdSeconds={holdSeconds(call)} ended={ended} />
          <TranscriptLine line={call.transcript} stopped={call.userJoined} />
          {ended && (
            <EndedPanel
              summary={call.summary}
              takeFocus={endedByUser}
              companyId={session.companyId}
              saved={call.path !== null && !saveFailed}
            />
          )}
          <MapList path={call.path} />
        </div>
      </main>
      {answered && (
        <JoinPanel
          secondsLeft={joinSecondsLeft(call) ?? 0}
          requested={call.joinRequested}
          inBrowser={joinsInBrowser}
          needsMic={mic === 'prompt'}
          onJoin={join}
        />
      )}
      {!answered && !ended && <Footer status={status} inBrowser={joinsInBrowser} mic={mic} onMic={() => void askMic()} />}
      {answered && <div className="alert-frame" aria-hidden="true" data-testid="alert-frame" />}
    </div>
  );
}
