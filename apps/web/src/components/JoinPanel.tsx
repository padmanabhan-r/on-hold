// Shown when a person answers (Req 6.1, 6.2, 6.4): it replaces the footer,
// and its Join button is the largest control on the screen. Join says
// nothing about how the user joins (tech.md, open decision 2).
import { useEffect, useRef } from 'react';

export interface JoinPanelProps {
  readonly secondsLeft: number;
  readonly requested: boolean; // join was accepted; further taps do nothing
  readonly onJoin: () => void;
}

export function JoinPanel({ secondsLeft, requested, onJoin }: JoinPanelProps) {
  const button = useRef<HTMLButtonElement>(null);
  // The alert takes focus, so Enter or Space joins at once.
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
  }, []);
  const closed = requested || secondsLeft <= 0;
  return (
    <section className="join-panel" aria-labelledby="join-title">
      <div className="join-panel__head">
        <h2 className="join-panel__title" id="join-title">
          A person answered
        </h2>
        <p className="join-panel__left">
          {requested ? 'Joining…' : <>Join within <span className="join-panel__count">{secondsLeft}</span> s</>}
        </p>
      </div>
      <button
        ref={button}
        type="button"
        className="join-button"
        aria-disabled={closed}
        onClick={() => {
          if (!closed) onJoin();
        }}
      >
        Join
      </button>
    </section>
  );
}
