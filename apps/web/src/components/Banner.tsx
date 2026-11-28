// A one-line message across the screen: connection lost, a map that couldn't
// be updated, a save that failed, a saved route being followed.
import type { ReactNode } from 'react';

export interface BannerProps {
  readonly tone: 'info' | 'error';
  readonly children: ReactNode;
}

export function Banner({ tone, children }: BannerProps) {
  return (
    <p className="banner" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="banner__mark" aria-hidden="true" />
      {children}
    </p>
  );
}
