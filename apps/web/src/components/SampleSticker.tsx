// The sample call, as a sticker slapped on the app's frame: on a phone in the
// corner of the top bar, on a laptop at the foot of the sidebar's list. It is
// on every app page, says what it is for, and one tap starts the Cobweb Lane
// sample (no sign-in). It steps aside while a call runs. New call itself is
// only the real-call flow, so a visitor never has to choose between tabs.
import { useId } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { DEMO_COMPANY } from '../companies.ts';
import { CallArrow, OutcomeBanners, useStarter } from './Starter.tsx';

export const STICKER_LEAD = 'See how it works';
export const SAMPLE_BUTTON = 'Try a sample call';
export const STICKER_FACTS = 'For judges and first-timers · no sign-in · about 2 minutes';

export function SampleSticker({ placement }: { readonly placement: 'bar' | 'sidebar' }) {
  const { live } = useCall();
  const { starting, outcome, run } = useStarter();
  const factsId = useId();
  if (live) return null;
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
          <CallArrow className="sticker__arrow" size={18} />
        </span>
      </button>
      <p className={placement === 'sidebar' ? 'sticker__facts' : 'sr-only'} id={factsId}>
        {STICKER_FACTS}
      </p>
      <div className="sticker__outcome">
        <OutcomeBanners outcome={outcome} />
      </div>
    </div>
  );
}

// The same start, as a plain button where an empty page offers the sample.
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
