// Past calls (Req 8.2, 8.4, 8.12): every call this device kept, newest first,
// each opening its details at /app/calls/<id>: the summary, when it was, the
// hold time, how it ended, the reason, the path it took, and the company's
// saved map with that path lit.
import type { MenuTree } from '@on-hold/menu-map';
import { useEffect, useId, useMemo, useState } from 'react';
import { formatDuration } from '../calls/call-state.ts';
import { useCall } from '../calls/CallProvider.tsx';
import { STATUS_TEXT } from '../calls/status-text.ts';
import { companyName } from '../companies.ts';
import { Banner } from '../components/Banner.tsx';
import { LiveMap } from '../components/LiveMap.tsx';
import { MapList } from '../components/MapList.tsx';
import { CompanyName, ForgetSaved, viewOf } from '../components/SavedParts.tsx';
import { formatDateTime } from '../format.ts';
import { withFullWords } from '../map/focus.ts';
import { placeNew } from '../map/grid-layout.ts';
import { SampleCard } from '../components/SampleSticker.tsx';
import { followLink } from '../router.ts';
import type { PastCall } from '../store/past-calls.ts';
import { BackLink } from './SavedScreen.tsx';

export const PAST_CALLS_TITLE = 'Past calls';
export const NO_CALLS_TEXT = 'No past calls yet';
export const NO_SUCH_CALL_TEXT = 'This call isn’t kept on this device.';
export const CALL_UNREADABLE_TEXT = "A past call couldn't be read and was cleared";
export const NO_SUMMARY_TEXT = 'No summary was written for this call.';
export const NO_PATH_TEXT = 'The path wasn’t kept for this call.';
export const JOINED_TEXT = 'You talked to a person';
export const YOU_ENDED_TEXT = 'You ended the call before a person answered';
export const NO_PERSON_TEXT = 'Ended before a person answered';
// The recorded sample opens no line: a person "answered" in the recording, and nobody talked.
export const SAMPLE_TAG = 'Sample';
export const SAMPLE_REACHED_TEXT = 'Reached a person (sample). In a real call you’d have talked to them';
export const SAMPLE_REACHED_WORD = 'Reached a person (sample)';

// How the call really ended: whether a person picked up and you joined them.
// Calls kept before this was recorded show their final status alone.
export function outcomeText(call: PastCall): string {
  if (call.status !== 'ended') return STATUS_TEXT[call.status];
  if (call.joined === true) return call.sample === true ? SAMPLE_REACHED_TEXT : JOINED_TEXT;
  if (call.answered === false) return call.endedByYou === true ? YOU_ENDED_TEXT : NO_PERSON_TEXT;
  return STATUS_TEXT.ended;
}

// The same outcome as one word or two, for a row in the list: the details page says it in full.
export function outcomeWord(call: PastCall): string {
  if (call.joined === true) return call.sample === true ? SAMPLE_REACHED_WORD : 'Talked to a person';
  switch (call.status) {
    case 'missed':
      return 'Missed';
    case 'cut_off':
      return 'Cut off';
    case 'ended':
      return call.answered === false ? (call.endedByYou === true ? 'Ended by you' : 'No person') : 'Ended';
    default:
      return STATUS_TEXT[call.status];
  }
}

// The past calls, newest first, read once per page; entries that can't be read are removed (Req 8.4).
function usePastCalls(version: number): { readonly calls: readonly PastCall[] | null; readonly cleared: boolean } {
  const { store } = useCall();
  const [calls, setCalls] = useState<readonly PastCall[] | null>(null);
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    const past = store.readPastCalls();
    setCalls([...past.calls].reverse());
    setCleared((current) => current || past.cleared);
  }, [store, version]);
  return { calls, cleared };
}

function PastCallRow({ call }: { readonly call: PastCall }) {
  const path = `/app/calls/${call.id}`;
  return (
    <li className="past-call">
      <a className="past-call__link" href={path} onClick={followLink(path)}>
        <span className="past-call__top">
          <span className="past-call__company">
            <CompanyName id={call.companyId} fallback={call.companyName} />
            {call.sample === true && (
              <>
                {' '}
                <span className="tag">{SAMPLE_TAG}</span>
              </>
            )}
          </span>
          <span className="past-call__date">{formatDateTime(call.date)}</span>
        </span>
        <span className="past-call__reason">
          <q>{call.reason}</q>
        </span>
        <span className="past-call__result">
          <span className="past-call__outcome">{outcomeWord(call)}</span>
          {outcomeText(call) !== outcomeWord(call) && <span className="sr-only">: {outcomeText(call)}</span>}
          {call.lengthSeconds !== undefined && (
            <>
              {' · '}
              <span className="num">{formatDuration(call.lengthSeconds)}</span> call
            </>
          )}
          {call.holdSeconds > 0 && (
            <>
              {' · '}
              <span className="num">{formatDuration(call.holdSeconds)}</span> on hold
            </>
          )}
        </span>
        {call.summary !== null && <span className="past-call__summary">{call.summary}</span>}
        <svg className="past-call__open" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
          <path d="M7 4l5 5-5 5" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </li>
  );
}

export function PastCallsScreen() {
  const { store } = useCall();
  const [version, setVersion] = useState(0);
  const { calls, cleared } = usePastCalls(version);
  return (
    <main className="page past" id="main">
      <h1 className="page-title">{PAST_CALLS_TITLE}</h1>
      <p className="lede">Each call this device made, newest first. Open one for its summary and the path it took.</p>
      {cleared && <Banner tone="info">{CALL_UNREADABLE_TEXT}</Banner>}
      {calls !== null && (
        <>
          {calls.length === 0 ? (
            <div className="empty-state">
              <p className="empty">{NO_CALLS_TEXT}</p>
              <p className="empty-state__next">Each call you make is listed here.</p>
              <SampleCard />
            </div>
          ) : (
            <ol className="past-calls">
              {calls.map((call) => (
                <PastCallRow key={call.id} call={call} />
              ))}
            </ol>
          )}
          <ForgetSaved store={store} onForgot={() => setVersion((v) => v + 1)} />
        </>
      )}
    </main>
  );
}

function CallMap({ tree, call }: { readonly tree: MenuTree; readonly call: PastCall }) {
  const view = useMemo(
    () => withFullWords(viewOf(tree, call.path), (call.path?.steps ?? []).flatMap((step) => (step.heard.kind === 'prompt' ? [step.heard.text] : []))),
    [tree, call.path],
  );
  const layout = useMemo(() => placeNew(new Map(), view), [view]);
  return (
    <div className="call-map">
      <LiveMap
        view={view}
        layout={layout}
        ring={null}
        signal="still"
        label={`Saved menu map of ${companyName(call.companyId)}, with the path this call took lit`}
      />
    </div>
  );
}

export function CallDetailScreen({ callId }: { readonly callId: string }) {
  const { store } = useCall();
  const { calls, cleared } = usePastCalls(0);
  const call = calls?.find((past) => past.id === callId) ?? null;
  const tree = useMemo(() => {
    if (call === null) return null;
    const trees = store.savedTrees().trees;
    return trees.find((saved) => saved.companyId === call.companyId) ?? null;
  }, [store, call]);
  const ids = { summary: useId(), map: useId() };

  if (calls === null) return <main className="page call-detail" id="main" />;
  if (call === null) {
    return (
      <main className="page call-detail" id="main">
        <BackLink path="/app/calls" label={PAST_CALLS_TITLE} />
        <h1 className="page-title">Call not found</h1>
        {cleared && <Banner tone="info">{CALL_UNREADABLE_TEXT}</Banner>}
        <p className="empty">{NO_SUCH_CALL_TEXT}</p>
      </main>
    );
  }
  const savedPath = `/app/saved/${call.companyId}`;
  return (
    <main className="page call-detail" id="main">
      <BackLink path="/app/calls" label={PAST_CALLS_TITLE} />
      <h1 className="page-title">
        <CompanyName id={call.companyId} fallback={call.companyName} />
      </h1>
      <p className="call-detail__when">
        {formatDateTime(call.date)}
        {call.sample === true && (
          <>
            {' · '}
            <span className="tag">{SAMPLE_TAG}</span>
          </>
        )}
      </p>

      <dl className="call-detail__facts">
        <div className="call-detail__fact">
          <dt>How it ended</dt>
          <dd>{outcomeText(call)}</dd>
        </div>
        {call.lengthSeconds !== undefined && (
          <div className="call-detail__fact">
            <dt>Call length</dt>
            <dd className="call-detail__length">{formatDuration(call.lengthSeconds)}</dd>
          </div>
        )}
        {call.holdSeconds > 0 && (
          <div className="call-detail__fact">
            <dt>Time on hold</dt>
            <dd className="call-detail__hold">{formatDuration(call.holdSeconds)}</dd>
          </div>
        )}
        <div className="call-detail__fact call-detail__fact--wide">
          <dt>Why you called</dt>
          <dd>
            <q>{call.reason}</q>
          </dd>
        </div>
      </dl>

      <section className="call-detail__section" aria-labelledby={ids.summary}>
        <h2 className="section-title" id={ids.summary}>
          Summary
        </h2>
        <p className="call-detail__summary">{call.summary ?? NO_SUMMARY_TEXT}</p>
      </section>

      <div className="call-detail__section">
        <MapList path={call.path ?? null} title="The path it took" empty={NO_PATH_TEXT} />
      </div>

      <section className="call-detail__section" aria-labelledby={ids.map}>
        <h2 className="section-title" id={ids.map}>
          The company’s map
        </h2>
        {tree === null ? (
          <p className="empty">No saved menu for this company on this device.</p>
        ) : (
          <>
            <CallMap tree={tree} call={call} />
            <a className="text-link" href={savedPath} onClick={followLink(savedPath)}>
              Open the saved menu
            </a>
          </>
        )}
      </section>
    </main>
  );
}
