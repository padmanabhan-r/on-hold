// Pieces the Past calls pages share: a company's name with its honest tag,
// a past call's own map, a way back, and forgetting what this device keeps.
import { buildMapView, emptyTree, merge, type CallPath, type MapView } from '@on-hold/menu-map';
import { useState } from 'react';
import { companyName, findCompany } from '../companies.ts';
import { followLink } from '../router.ts';
import type { LocalStore } from '../store/local-store.ts';
import { BackMark } from './NavIcons.tsx';

// The company's name; a company off this build's list shows the name kept with the call, else its id.
export function CompanyName({ id, fallback }: { readonly id: string; readonly fallback?: string | undefined }) {
  const known = findCompany(id) !== null;
  return (
    <>
      {known ? companyName(id) : (fallback ?? companyName(id))}
      {findCompany(id)?.fictional === true && (
        <>
          {' '}
          <span className="tag" aria-hidden="true">
            Fictional
          </span>
          <span className="sr-only"> (fictional)</span>
        </>
      )}
    </>
  );
}

// A past call's map: its own path merged into an empty tree for its company,
// with that path lit, so no other call ever appears on it. Null when the path
// can't be drawn.
export function callView(path: CallPath): MapView | null {
  const empty = emptyTree(path.companyId);
  if (!empty.ok) return null;
  const merged = merge(empty.value, path);
  if (!merged.ok) return null;
  const view = buildMapView(merged.value.tree, path);
  return view.ok ? view.value : null;
}

export function BackLink({ path, label }: { readonly path: string; readonly label: string }) {
  return (
    <a className="back-link" href={path} onClick={followLink(path)}>
      <BackMark />
      {label}
    </a>
  );
}

export interface ForgetPastCallsProps {
  readonly store: LocalStore;
  readonly onForgot: () => void;
}

// Forget every past call on this device, after asking.
export function ForgetPastCalls({ store, onForgot }: ForgetPastCallsProps) {
  const [forgetting, setForgetting] = useState(false);
  return (
    <section className="forget" aria-label="Forget past calls">
      {forgetting ? (
        <div className="end-confirm" role="group" aria-labelledby="forget-title">
          <p className="end-confirm__title" id="forget-title">
            Forget every past call on this device?
          </p>
          <div className="end-confirm__actions">
            <button
              type="button"
              className="button button--danger"
              onClick={() => {
                store.forgetAll();
                setForgetting(false);
                onForgot();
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
        <button type="button" className="text-button forget__button" onClick={() => setForgetting(true)}>
          Forget past calls
        </button>
      )}
    </section>
  );
}
