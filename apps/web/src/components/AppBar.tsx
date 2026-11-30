// The bar at the top of every screen: the On Hold name with its pager light,
// the screen's one bar action, and on the browsing screens the links to
// Saved menus and Plans.
import type { ReactNode } from 'react';
import { followLink, useRoute } from '../router.ts';

export type LightTone = 'idle' | 'working' | 'answered';

export interface AppBarProps {
  readonly light: LightTone;
  readonly homeLink: boolean; // false on the Start screen, which is home
  readonly nav?: boolean; // the Saved menus and Plans links
  readonly children?: ReactNode;
}

const LINKS = [
  { path: '/saved', label: 'Saved menus', route: ['saved', 'saved-company'] },
  { path: '/plans', label: 'Plans', route: ['plans'] },
] as const;

export function AppBar({ light, homeLink, nav = false, children }: AppBarProps) {
  const route = useRoute();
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
      {nav && (
        <nav className="bar__nav" aria-label="Main">
          {LINKS.map((link) => (
            <a
              key={link.path}
              className="bar__link"
              href={link.path}
              aria-current={(link.route as readonly string[]).includes(route.name) ? 'page' : undefined}
              onClick={followLink(link.path)}
            >
              {link.label}
            </a>
          ))}
        </nav>
      )}
      {children}
    </header>
  );
}
