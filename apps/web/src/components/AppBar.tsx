// The graphite bar at the top of every screen: the On Hold name with its
// pager light, and the screen's one bar action.
import type { ReactNode } from 'react';
import { followLink } from '../router.ts';

export type LightTone = 'idle' | 'working' | 'answered';

export interface AppBarProps {
  readonly light: LightTone;
  readonly homeLink: boolean; // false on the Start screen, which is home
  readonly children?: ReactNode;
}

export function AppBar({ light, homeLink, children }: AppBarProps) {
  const brand = (
    <>
      <span className="brand__light" data-tone={light} aria-hidden="true" />
      On Hold
    </>
  );
  return (
    <header className="bar">
      {homeLink ? (
        <a className="brand" href="/" onClick={followLink('/')}>
          {brand}
        </a>
      ) : (
        <span className="brand">{brand}</span>
      )}
      {children}
    </header>
  );
}
