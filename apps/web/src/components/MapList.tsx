// The Map_List: the Active_Path as an ordered list of what the assistant did
// and what it heard, the menu map's text equivalent (Req 4.7). It can take
// focus, so a keyboard user reaches it with Tab (Req 9.5).
import type { CallPath } from '@on-hold/menu-map';
import { useId } from 'react';
import { actionWords, heardWords } from '../map/words.ts';

export interface MapListProps {
  readonly path: CallPath | null;
  readonly title?: string;
  readonly empty?: string; // said when there is no path
}

export function MapList({ path, title = 'The path so far', empty = 'Nothing heard yet.' }: MapListProps) {
  const headingId = useId();
  return (
    <section className="map-list" aria-labelledby={headingId}>
      <h2 className="section-title" id={headingId}>
        {title}
      </h2>
      {path === null ? (
        <p className="map-list__empty" tabIndex={0}>
          {empty}
        </p>
      ) : (
        <ol className="map-list__steps" tabIndex={0} aria-labelledby={headingId}>
          {path.steps.map((step, index) => (
            <li key={index} className="map-list__step">
              <span className="map-list__action">{actionWords(step.action)}</span>{' '}
              <span className="map-list__heard">{heardWords(step.heard)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
