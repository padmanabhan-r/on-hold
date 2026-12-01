// Saved menus (Req 8.4, 8.6, 8.12): a card per company with its map in
// miniature, and at /app/saved/<companyId> that company's full map,
// read-only, drawn from the Map_View_Builder with no Active_Path, each Branch
// showing when it was last confirmed.
import type { MapView, MenuTree } from '@on-hold/menu-map';
import { useEffect, useId, useMemo, useState } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { companyName } from '../companies.ts';
import { Banner } from '../components/Banner.tsx';
import { LiveMap } from '../components/LiveMap.tsx';
import { MapMiniature } from '../components/MapMiniature.tsx';
import { BackMark, RouteArrow } from '../components/NavIcons.tsx';
import { CompanyName, ForgetSaved, viewOf } from '../components/SavedParts.tsx';
import { formatDate } from '../format.ts';
import { placeNew } from '../map/grid-layout.ts';
import { nodeNames } from '../map/node-names.ts';
import { actionWords, OUTCOME_WORDS } from '../map/words.ts';
import { followLink } from '../router.ts';

export const SAVED_TITLE = 'Saved menus';
export const NO_MENUS_TEXT = 'No saved menus yet';
export const NO_MENU_TEXT = 'No saved menu for this company on this device.';
export const TREE_UNREADABLE_TEXT = "A saved menu couldn't be read and was cleared";

export interface SavedScreenProps {
  readonly companyId: string | null;
}

// The saved map's text equivalent: each Branch, what led to it, and when it
// was last confirmed.
export function BranchList({ view }: { readonly view: MapView }) {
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
    <section className="saved-map" aria-label={`Saved menu of ${companyName(tree.companyId)}`}>
      <p className="saved-map__note">The saved menu, read-only. Each branch shows when a call last confirmed it.</p>
      <div className="saved-map__canvas">
        <LiveMap view={view} layout={layout} ring={null} showConfirmed label={`Saved menu map of ${companyName(tree.companyId)}`} />
      </div>
      <BranchList view={view} />
    </section>
  );
}

// A card per company: its saved map in miniature and when each branch was
// last confirmed. The company's name is the link; the card around it is
// clickable too.
function CompanyCard({ tree }: { readonly tree: MenuTree }) {
  const view = useMemo(() => viewOf(tree), [tree]);
  const names = useMemo(() => nodeNames(view), [view]);
  const path = `/app/saved/${tree.companyId}`;
  return (
    <li className="company-card">
      <h2 className="company-card__name">
        <a className="saved__company" href={path} onClick={followLink(path)}>
          <CompanyName id={tree.companyId} />
        </a>
      </h2>
      <div className="company-card__map">
        <MapMiniature view={view} />
      </div>
      <ul className="company-card__branches">
        {view.edges
          .filter((edge) => edge.action.kind !== 'connect')
          .map((edge) => (
            <li key={edge.childId} className="company-card__branch">
              <span className="company-card__route">
                {actionWords(edge.action)} <RouteArrow />
                <span className="sr-only">to</span> {names.get(edge.childId) ?? ''}
              </span>
              <span className="company-card__date">
                {edge.status === 'superseded' ? 'Replaced; last confirmed ' : 'Confirmed '}
                {formatDate(edge.lastConfirmed)}
              </span>
            </li>
          ))}
      </ul>
    </li>
  );
}

// Back to a list, above a details page's title.
export function BackLink({ path, label }: { readonly path: string; readonly label: string }) {
  return (
    <a className="back-link" href={path} onClick={followLink(path)}>
      <BackMark />
      {label}
    </a>
  );
}

export function SavedScreen({ companyId }: SavedScreenProps) {
  const { store } = useCall();
  const [trees, setTrees] = useState<readonly MenuTree[] | null>(null);
  const [cleared, setCleared] = useState(false);
  const [version, setVersion] = useState(0);

  // Reading removes entries that can't be read, so it runs in an effect and
  // the notice stays (Req 8.4).
  useEffect(() => {
    const saved = store.savedTrees();
    setTrees(saved.trees);
    setCleared((current) => current || saved.cleared);
  }, [store, version]);

  const notice = cleared && <Banner tone="info">{TREE_UNREADABLE_TEXT}</Banner>;

  if (companyId !== null) {
    const selected = trees?.find((tree) => tree.companyId === companyId) ?? null;
    return (
      <main className="page saved saved--one" id="main">
        <BackLink path="/app/saved" label={SAVED_TITLE} />
        <h1 className="page-title">
          <CompanyName id={companyId} />
        </h1>
        {notice}
        {trees !== null && selected === null && <p className="empty">{NO_MENU_TEXT}</p>}
        {selected !== null && <SavedMap tree={selected} />}
      </main>
    );
  }

  return (
    <main className="page saved" id="main">
      <h1 className="page-title">{SAVED_TITLE}</h1>
      <p className="lede">
        Every menu On Hold works through is kept on this device, so the next call to that company goes straight to the
        right department.
      </p>
      {notice}
      {trees !== null && (
        <>
          {trees.length === 0 ? (
            <div className="empty-state">
              <p className="empty">{NO_MENUS_TEXT}</p>
              <p className="empty-state__next">
                Each menu a call works through is saved here.{' '}
                <a className="text-link" href="/app#sample" onClick={followLink('/app#sample')}>
                  Try a sample call
                </a>
              </p>
            </div>
          ) : (
            <ul className="saved__companies">
              {trees.map((tree) => (
                <CompanyCard key={tree.companyId} tree={tree} />
              ))}
            </ul>
          )}
          <ForgetSaved store={store} onForgot={() => setVersion((v) => v + 1)} />
        </>
      )}
    </main>
  );
}
