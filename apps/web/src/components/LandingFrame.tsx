// The frame of the public pages (the landing page and Privacy): the bench's
// top edge with the wordmark, How it works, Plans, Privacy and Open the app,
// and a footer with the contact address, Privacy and Plans.
import type { ReactNode } from 'react';
import { followLink, useRoute } from '../router.ts';
import type { LightTone } from './AppShell.tsx';
import { CONTACT_EMAIL, useBrandLight } from './AppShell.tsx';

export interface LandingFrameProps {
  readonly light?: LightTone; // the wordmark's light when no real call is running
  readonly children: ReactNode;
}

const LINKS = [
  { path: '/#how', label: 'How it works' },
  { path: '/#plans', label: 'Plans' },
  { path: '/privacy', label: 'Privacy' },
] as const;

export function LandingFrame({ light = 'idle', children }: LandingFrameProps) {
  const route = useRoute();
  const callLight = useBrandLight();
  return (
    <div className="screen site">
      <header className="bar site-bar">
        <a className="brand" href="/" onClick={followLink('/')}>
          <span className="brand__light" data-tone={callLight === 'idle' ? light : callLight} aria-hidden="true" />
          On Hold
        </a>
        <nav className="site-bar__nav" aria-label="Site">
          {LINKS.map((link) => (
            <a
              key={link.path}
              className="bar__link site-bar__link"
              href={link.path}
              aria-current={link.path === '/privacy' && route.name === 'privacy' ? 'page' : undefined}
              onClick={followLink(link.path)}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <a className="site-bar__app" href="/app" onClick={followLink('/app')}>
          Open the app
        </a>
      </header>
      {children}
      <footer className="site-foot">
        <div className="site-foot__inner">
          <p className="site-foot__name">
            <span className="brand__light" aria-hidden="true" />
            On Hold
          </p>
          <p className="site-foot__line">It waits on hold for you, and hands you the person.</p>
          <ul className="site-foot__links">
            <li>
              <a className="site-foot__link" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
            </li>
            <li>
              <a className="site-foot__link" href="/privacy" onClick={followLink('/privacy')}>
                Privacy
              </a>
            </li>
            <li>
              <a className="site-foot__link" href="/#plans" onClick={followLink('/#plans')}>
                Plans
              </a>
            </li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
