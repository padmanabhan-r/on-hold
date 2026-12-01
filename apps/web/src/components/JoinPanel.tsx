// Shown when a person answers (Req 6.1, 6.2, 6.4): the screen's green moment.
// It replaces the footer, fills with green, and its Join button is by far the
// largest control on the screen. On a live call Join brings the call to this
// page (call-engine Req 8.8, 8.12): the note says it rings here, and asks for
// the microphone if the page doesn't have it yet. On a short phone only that
// line stays. Join is described by the countdown and the note.
import { useEffect, useId, useRef } from 'react';

export interface JoinPanelProps {
  // Seconds left in the server's Join_Window; null until the user's leg rings
  // (the Notice is still playing). Join works in both: before the ring it is
  // held and accepted the moment the leg rings (Costco call 4f9931c).
  readonly secondsLeft: number | null;
  readonly requested: boolean; // join was accepted; further taps do nothing
  readonly inBrowser: boolean; // a live call: Join brings it to this page
  readonly needsMic?: boolean; // live: the page has no microphone permission yet
  readonly byPhone?: boolean; // a real call that rings your verified phone instead
  readonly onJoin: () => void;
}

// What the person was told, the same words on a live call and in the sample:
// two lines at most on a phone.
export const JOIN_HOW_LIVE_TEXT = "They've been told an assistant is calling for you.";
export const JOIN_HOW_TEXT = JOIN_HOW_LIVE_TEXT;
// Said once to a screen reader when 10 seconds are left, not every second.
export const JOIN_TEN_SECONDS_TEXT = '10 seconds left to join.';
const ANNOUNCE_AT_SECONDS = 10;
export const JOIN_HERE_TEXT = 'It rings here: tap Join.';
export const JOIN_HOW_MIC_TEXT = 'It rings on this page.';
export const JOIN_MIC_TEXT = 'Tap Join, then allow the microphone.';
export const JOIN_PHONE_TEXT = 'Your phone is ringing. Answer it and press 1 to join.';
// Before the ring: the Notice is playing to the person.
export const JOIN_TELLING_TEXT = 'Telling them you’re joining…';
export const JOIN_PHONE_SOON_TEXT = 'Your phone rings in a moment. Answer it and press 1 to join.';
export const JOIN_NOW_TEXT = 'Join now';

// The line above Join: the seconds left, Join now at 0 (the server closes the
// window, not this count), or the Notice still playing.
// The one countdown announcement: its text appears when 10 seconds or fewer
// are left and stays the same after, so a polite live region says it once.
function tenSecondsText(secondsLeft: number | null, requested: boolean): string {
  if (requested || secondsLeft === null || secondsLeft <= 0 || secondsLeft > ANNOUNCE_AT_SECONDS) return '';
  return JOIN_TEN_SECONDS_TEXT;
}

function leftText(secondsLeft: number | null) {
  if (secondsLeft === null) return JOIN_TELLING_TEXT;
  if (secondsLeft <= 0) return JOIN_NOW_TEXT;
  return (
    <>
      Join within <span className="join-panel__count">{secondsLeft}</span> s
    </>
  );
}

// Asks the Join button, if one is showing, to take focus: a tap on the
// person-answered notification brings you here with Join ready.
const FOCUS_JOIN_EVENT = 'on-hold:focus-join';
export function focusJoin(): void {
  window.dispatchEvent(new Event(FOCUS_JOIN_EVENT));
}

export function JoinPanel({ secondsLeft, requested, inBrowser, needsMic = false, byPhone = false, onJoin }: JoinPanelProps) {
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  // The alert takes focus, so Enter or Space joins at once.
  useEffect(() => {
    const focus = () => button.current?.focus({ preventScroll: true });
    focus();
    window.addEventListener(FOCUS_JOIN_EVENT, focus);
    return () => window.removeEventListener(FOCUS_JOIN_EVENT, focus);
  }, []);
  const closed = requested;
  if (byPhone) {
    // The engine rings the verified phone; joining happens there, on the key 1.
    return (
      <section className="join-panel" aria-labelledby="join-title">
        <div className="join-panel__head">
          <h2 className="join-panel__title" id="join-title">
            A person answered
          </h2>
          <p className="join-panel__left" id={`${id}-left`}>
            {leftText(secondsLeft)}
          </p>
        </div>
        <p className="join-panel__note join-panel__note--plain">
          <span className="join-panel__how">{JOIN_HOW_LIVE_TEXT}</span>
        </p>
        <p className="join-phone" role="status" aria-describedby={`${id}-left`}>
          {secondsLeft === null ? JOIN_PHONE_SOON_TEXT : JOIN_PHONE_TEXT}
        </p>
        <p className="sr-only" aria-live="polite" data-testid="join-ten-seconds">
          {tenSecondsText(secondsLeft, false)}
        </p>
      </section>
    );
  }
  return (
    <section className="join-panel" aria-labelledby="join-title">
      <div className="join-panel__head">
        <h2 className="join-panel__title" id="join-title">
          A person answered
        </h2>
        <p className="join-panel__left" id={`${id}-left`}>
          {requested ? 'Joining…' : leftText(secondsLeft)}
        </p>
      </div>
      <p className={inBrowser ? 'join-panel__note' : 'join-panel__note join-panel__note--plain'}>
        <span className="join-panel__how">{inBrowser ? (needsMic ? JOIN_HOW_MIC_TEXT : JOIN_HOW_LIVE_TEXT) : JOIN_HOW_TEXT}</span>
        {inBrowser && (
          <span className="join-panel__here" id={`${id}-here`}>
            {' '}
            {needsMic ? JOIN_MIC_TEXT : JOIN_HERE_TEXT}
          </span>
        )}
      </p>
      <button
        ref={button}
        type="button"
        className="join-button"
        aria-disabled={closed}
        aria-describedby={inBrowser ? `${id}-left ${id}-here` : `${id}-left`}
        onClick={() => {
          if (!closed) onJoin();
        }}
      >
        Join
      </button>
      <p className="sr-only" aria-live="polite" data-testid="join-ten-seconds">
        {tenSecondsText(secondsLeft, requested)}
      </p>
    </section>
  );
}
