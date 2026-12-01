// Pieces the Saved menus and Past calls pages share: a company's name with its
// honest tag, a saved tree's map view, and forgetting what this device keeps.
import { buildMapView, type CallPath, type MapView, type MenuTree } from '@on-hold/menu-map';
import { useState } from 'react';
import { companyName, findCompany } from '../companies.ts';
import type { LocalStore } from '../store/local-store.ts';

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

// The view of a saved tree; with a call's path, that path is lit. A path the
// tree no longer holds (the menu changed, or was forgotten) draws the tree alone.
export function viewOf(tree: MenuTree, path?: CallPath | null): MapView {
  if (path != null) {
    const lit = buildMapView(tree, path);
    if (lit.ok) return lit.value;
  }
  const view = buildMapView(tree);
  // With no Active_Path the builder has nothing to reject.
  if (!view.ok) throw new Error(`buildMapView failed: ${view.error.code}`);
  return view.value;
}

export interface ForgetSavedProps {
  readonly store: LocalStore;
  readonly onForgot: () => void;
}

// Forget every saved menu and past call on this device, after asking.
export function ForgetSaved({ store, onForgot }: ForgetSavedProps) {
  const [forgetting, setForgetting] = useState(false);
  return (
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
          Forget saved data
        </button>
      )}
    </section>
  );
}
