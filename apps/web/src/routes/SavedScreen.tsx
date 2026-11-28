// The Saved menus and past calls screen (Req 8.4, 8.6, 8.7, 8.12). A saved
// menu opens read-only, drawn from the Map_View_Builder with no Active_Path,
// each Branch showing when it was last confirmed. `companyId` is set on
// /saved/<companyId>.
import { buildMapView, type MapView, type MenuTree } from '@on-hold/menu-map';
import { useEffect, useId, useMemo, useState } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { formatDuration } from '../calls/call-state.ts';
import { STATUS_TEXT } from '../calls/status-text.ts';
import { companyName, findCompany } from '../companies.ts';
import { AppBar } from '../components/AppBar.tsx';
import { Banner } from '../components/Banner.tsx';
import { LiveMap } from '../components/LiveMap.tsx';
import { formatDate, formatDateTime } from '../format.ts';
import { placeNew } from '../map/grid-layout.ts';
import { actionWords, OUTCOME_WORDS } from '../map/words.ts';
import { followLink, navigate } from '../router.ts';
import type { PastCall } from '../store/past-calls.ts';

export const NO_MENUS_TEXT = 'No saved menus yet';
export const NO_CALLS_TEXT = 'No past calls yet';
export const TREE_UNREADABLE_TEXT = "A saved menu couldn't be read and was cleared";
export const CALL_UNREADABLE_TEXT = "A past call couldn't be read and was cleared";

interface Loaded {
  readonly trees: readonly MenuTree[];
  readonly calls: readonly PastCall[]; // newest first
}

export interface SavedScreenProps {
  readonly companyId: string | null;
}

function CompanyName({ id }: { readonly id: string }) {
  return (
    <>
      {companyName(id)}
      {findCompany(id)?.fictional === true && (
        <>
          {' '}
          <span className="tag">Fictional</span>
        </>
      )}
    </>
  );
}

function viewOf(tree: MenuTree): MapView {
  const view = buildMapView(tree);
  // With no Active_Path the builder has nothing to reject.
  if (!view.ok) throw new Error(`buildMapView failed: ${view.error.code}`);
  return view.value;
}

// The saved map's text equivalent: each Branch, what led to it, and when it
// was last confirmed.
function BranchList({ view }: { readonly view: MapView }) {
  const headingId = useId();
  const nodes = new Map(view.nodes.map((node) => [node.id, node]));
  return (
    <section className="map-list" aria-labelledby={headingId}>
      <h3 className="section-title" id={headingId}>
        Branches
      </h3>
      <ol className="map-list__steps" tabIndex={0} aria-labelledby={headingId}>
        {view.edges.map((edge) => {
          const node = nodes.get(edge.childId);
          let heard = '';
          if (node?.kind === 'prompt') heard = `“${node.text ?? ''}”`;
          else if (node?.outcome != null) heard = OUTCOME_WORDS[node.outcome];
          return (
            <li key={edge.childId} className="map-list__step">
              <span className="map-list__action">{actionWords(edge.action)}</span>{' '}
              <span className="map-list__heard">{heard}</span>{' '}
              <span className="map-list__date">
                Last confirmed {formatDate(edge.lastConfirmed)}
                {edge.status === 'superseded' ? ', replaced since' : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function SavedMap({ tree }: { readonly tree: MenuTree }) {
  const view = useMemo(() => viewOf(tree), [tree]);
  const layout = useMemo(() => placeNew(new Map(), view), [view]);
  return (
    <section className="saved-map" aria-labelledby="saved-map-title">
      <h2 className="saved-map__title" id="saved-map-title">
        <CompanyName id={tree.companyId} />
      </h2>
      <p className="saved-map__note">The saved menu, read-only. Each branch shows when a call last confirmed it.</p>
      <div className="saved-map__canvas">
        <LiveMap view={view} layout={layout} ring={null} showConfirmed label={`Saved menu map of ${companyName(tree.companyId)}`} />
      </div>
      <BranchList view={view} />
    </section>
  );
}

function PastCallItem({ call }: { readonly call: PastCall }) {
  return (
    <li className="past-call">
      <p className="past-call__top">
        <span className="past-call__date">{formatDateTime(call.date)}</span>
        <span className="past-call__company">
          <CompanyName id={call.companyId} />
        </span>
      </p>
      <p className="past-call__reason">
        <q>{call.reason}</q>
      </p>
      <p className="past-call__result">
        {STATUS_TEXT[call.status]} · Hold <span className="num">{formatDuration(call.holdSeconds)}</span>
      </p>
      {call.summary !== null && <p className="past-call__summary">{call.summary}</p>}
    </li>
  );
}

export function SavedScreen({ companyId }: SavedScreenProps) {
  const { store } = useCall();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [cleared, setCleared] = useState({ tree: false, call: false });
  const [forgetting, setForgetting] = useState(false);
  const [version, setVersion] = useState(0);
  const ids = { menus: useId(), calls: useId() };

  // Reading removes entries that can't be read, so it runs in an effect and
  // the notices accumulate (Req 8.4).
  useEffect(() => {
    const saved = store.savedTrees();
    const past = store.readPastCalls();
    setLoaded({ trees: saved.trees, calls: [...past.calls].reverse() });
    setCleared((current) => ({ tree: current.tree || saved.cleared, call: current.call || past.cleared }));
  }, [store, version]);

  const selected = companyId === null ? null : (loaded?.trees.find((tree) => tree.companyId === companyId) ?? null);

  return (
    <div className="screen saved">
      <AppBar light="idle" homeLink />
      <main className="page saved__main" id="main">
        <h1 className="page-title">Saved menus and past calls</h1>
        {cleared.tree && <Banner tone="info">{TREE_UNREADABLE_TEXT}</Banner>}
        {cleared.call && <Banner tone="info">{CALL_UNREADABLE_TEXT}</Banner>}
        {loaded !== null && (
          <>
            <section className="saved__menus" aria-labelledby={ids.menus}>
              <h2 className="section-title" id={ids.menus}>
                Saved menus
              </h2>
              {loaded.trees.length === 0 ? (
                <p className="empty">{NO_MENUS_TEXT}</p>
              ) : (
                <ul className="saved__companies">
                  {loaded.trees.map((tree) => (
                    <li key={tree.companyId}>
                      <a
                        className="saved__company"
                        href={`/saved/${tree.companyId}`}
                        aria-current={tree.companyId === companyId ? 'page' : undefined}
                        onClick={followLink(`/saved/${tree.companyId}`)}
                      >
                        <CompanyName id={tree.companyId} />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {companyId !== null && selected === null && <p className="empty">No saved menu for this company.</p>}
            {selected !== null && <SavedMap tree={selected} />}
            <section className="saved__calls" aria-labelledby={ids.calls}>
              <h2 className="section-title" id={ids.calls}>
                Past calls
              </h2>
              {loaded.calls.length === 0 ? (
                <p className="empty">{NO_CALLS_TEXT}</p>
              ) : (
                <ol className="past-calls">
                  {loaded.calls.map((call) => (
                    <PastCallItem key={call.id} call={call} />
                  ))}
                </ol>
              )}
            </section>
            <section className="forget" aria-label="Forget saved data">
              {forgetting ? (
                <div className="end-confirm" role="group" aria-labelledby="forget-title">
                  <p className="end-confirm__title" id="forget-title">
                    Forget every saved menu and past call on this device?
                  </p>
                  <div className="end-confirm__actions">
                    <button
                      type="button"
                      className="button button--danger"
                      onClick={() => {
                        store.forgetAll();
                        setForgetting(false);
                        setVersion((v) => v + 1);
                        if (companyId !== null) navigate('/saved');
                      }}
                    >
                      Forget
                    </button>
                    <button type="button" className="button button--quiet" autoFocus onClick={() => setForgetting(false)}>
                      Keep
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="button button--quiet" onClick={() => setForgetting(true)}>
                  Forget saved data
                </button>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
