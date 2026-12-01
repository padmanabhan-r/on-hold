// The sample call, two ways. The sticker is on every app page: a paper
// sticker, a little crooked, at the head of the page on a phone and at the
// foot of the sidebar's list on a laptop. It says what it is and one tap
// starts the Cobweb Lane sample (no sign-in). It steps aside while a call
// runs. Where a page has nothing else to start (an empty list, the sign-in
// step, the recorded build's New call), the sample card offers it in the
// page itself, as the big green call button.
import { useEffect, useId, useSyncExternalStore } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY } from '../companies.ts';
import { CallArrow, OutcomeBanners, useStarter } from './Starter.tsx';

export const STICKER_LEAD = 'See how it works';
export const SAMPLE_BUTTON = 'Try a sample call';
// How long the sample takes: the recording plays in about a minute; on the
// live build it is a real call to On Hold's own line, about two.
export const sampleFacts = (live: boolean) => `No sign-in · about ${live ? '2 minutes' : 'a minute'}`;
export const SAMPLE_CARD_TITLE = 'See how On Hold works';
export const sampleCardText = (live: boolean) =>
  `A sample call to Cobweb Lane, a made-up company: watch its menu map draw itself, then join when Morgan answers. ${sampleFacts(live)}.`;

// While a page shows the sample card, the sticker steps aside: one offer of the sample per screen.
let cardsShown = 0;
const cardListeners = new Set<() => void>();
function subscribeCards(listener: () => void): () => void {
  cardListeners.add(listener);
  return () => cardListeners.delete(listener);
}
function setCards(delta: number): void {
  cardsShown += delta;
  for (const listener of [...cardListeners]) listener();
}
const cardShown = () => cardsShown > 0;

export function SampleSticker({ placement }: { readonly placement: 'page' | 'sidebar' }) {
  const { live, joinsInBrowser } = useCall();
  const { starting, outcome, run } = useStarter();
  const factsId = useId();
  const cardOnPage = useSyncExternalStore(subscribeCards, cardShown, cardShown);
  if (live || cardOnPage) return null;
  return (
    <div className={`sticker sticker--${placement}`}>
      <button
        type="button"
        className="sticker__button"
        aria-label={SAMPLE_BUTTON}
        aria-busy={starting}
        aria-describedby={factsId}
        onClick={() => void run(DEMO_COMPANY.id, DEMO_COMPANY.defaultReason)}
      >
        <span className="sticker__lead">{STICKER_LEAD}</span>
        <span className="sticker__action">
          {SAMPLE_BUTTON}
          <CallArrow className="sticker__arrow" size={20} />
        </span>
        <span className="sticker__facts" id={factsId}>
          {sampleFacts(joinsInBrowser)}
        </span>
      </button>
      <div className="sticker__outcome">
        <OutcomeBanners outcome={outcome} />
      </div>
    </div>
  );
}

// The sample in the page itself, where the page has nothing else to start.
export function SampleCard() {
  const { live, joinsInBrowser } = useCall();
  const { starting, outcome, run } = useStarter();
  const titleId = useId();
  useEffect(() => {
    if (live) return undefined;
    setCards(1);
    return () => setCards(-1);
  }, [live]);
  if (live) return null;
  return (
    <section className="sample-card" aria-labelledby={titleId}>
      <h2 className="sample-card__title" id={titleId}>
        {SAMPLE_CARD_TITLE}
      </h2>
      <p className="sample-card__text">{sampleCardText(joinsInBrowser)}</p>
      <button
        type="button"
        className="demo-card__call sample-card__call"
        aria-busy={starting}
        onClick={() => void run(DEMO_COMPANY.id, DEMO_COMPANY.defaultReason)}
      >
        <span className="demo-card__light" aria-hidden="true" />
        {SAMPLE_BUTTON}
        <CallArrow />
      </button>
      <OutcomeBanners outcome={outcome} />
    </section>
  );
}

// The same start as a quiet button, for a line of text that offers it.
export function SampleStartButton() {
  const { starting, outcome, run } = useStarter();
  return (
    <>
      <button type="button" className="button button--quiet" aria-busy={starting} onClick={() => void run(DEMO_COMPANY.id, DEMO_COMPANY.defaultReason)}>
        {SAMPLE_BUTTON}
      </button>
      <OutcomeBanners outcome={outcome} />
    </>
  );
}
