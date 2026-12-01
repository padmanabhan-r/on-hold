// Take over and hand back, on a live call (1 Dec 2026). During the menu or
// the hold, before a person answers, you can put yourself on the line: On
// Hold stops listening and pressing keys first, then rings you the way a
// join does. On the line you press the menu's keys yourself on this page's
// keypad; the tones go straight down your leg and On Hold never hears or
// keeps them. Hand back gives the line to On Hold again: it keeps waiting and
// rings you when a person answers, as before. No confirm step: Hand back
// undoes Take over.
import { useEffect, useId, useRef } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { canTakeOver } from '../calls/call-state.ts';

export const TAKE_OVER_BUTTON = 'Take over';
export const TAKE_OVER_NOTE = 'Rather talk to it yourself?';
export const TAKE_OVER_HINT = 'You’re put on the line now. On Hold stops listening and pressing keys.';
export const TAKE_OVER_PHONE_HINT = 'Your phone rings now. Answer it and press 1.';
export const TAKING_OVER_TEXT = 'Putting you on the line…';
export const ON_LINE_TITLE = 'You’re on the line';
export const ON_LINE_NOTE = 'Press the menu’s keys here. On Hold doesn’t hear or keep them.';
export const ON_LINE_PHONE_NOTE = 'Talk and press keys on your phone.';
export const KEYPAD_LABEL = 'Keypad';
export const HAND_BACK_BUTTON = 'Hand back';
export const HAND_BACK_HINT = 'On Hold keeps waiting and rings you when a person answers.';
export const HANDING_BACK_TEXT = 'Handing back…';
// While you listen in and no person has been detected: a person On Hold missed can still be taken.
export const HEAR_A_PERSON_HINT = 'Hear a person? Tap Take over to talk now.';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

// The row under Listen in, while Take over is offered or under way.
export function TakeOverControl({ byPhone, listening = false }: { readonly byPhone: boolean; readonly listening?: boolean }) {
  const { call, offersTakeOver, takeOver } = useCall();
  const hintId = useId();
  if (!offersTakeOver || call === null) return null;
  if (call.takeOver === 'requested') {
    return (
      <div className="take-over" data-state="requested">
        <p className="call-head__demo take-over__note" role="status">
          {byPhone ? TAKE_OVER_PHONE_HINT : TAKING_OVER_TEXT}
        </p>
      </div>
    );
  }
  if (!canTakeOver(call)) return null;
  return (
    <div className="take-over">
      {listening ? (
        <p className="take-over__hint" role="status" data-testid="hear-a-person">
          {HEAR_A_PERSON_HINT}
        </p>
      ) : (
        <p className="call-head__demo take-over__note">{TAKE_OVER_NOTE}</p>
      )}
      <span className="sr-only" id={hintId}>
        {byPhone ? TAKE_OVER_PHONE_HINT : TAKE_OVER_HINT}
      </span>
      <button type="button" className="listen-in__button take-over__button" aria-describedby={hintId} onClick={takeOver}>
        <HandsetMark />
        {TAKE_OVER_BUTTON}
      </button>
    </div>
  );
}

// The bottom panel while you have the line: the keypad and Hand back.
export function OnLinePanel({ byPhone }: { readonly byPhone: boolean }) {
  const { call, handBack, sendDigits } = useCall();
  const titleId = useId();
  const hintId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  // The moment you're on the line, the panel says so first.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  if (call === null) return null;
  const handing = call.takeOver === 'handing_back';
  return (
    <section className="line-panel" aria-labelledby={titleId}>
      <div className="line-panel__head">
        <h2 className="line-panel__title" id={titleId} ref={heading} tabIndex={-1}>
          {ON_LINE_TITLE}
        </h2>
        <p className="line-panel__note">{byPhone ? ON_LINE_PHONE_NOTE : ON_LINE_NOTE}</p>
      </div>
      {!byPhone && (
        <div className="keypad" role="group" aria-label={KEYPAD_LABEL}>
          {KEYS.map((key) => (
            <button key={key} type="button" className="keypad__key" disabled={handing} onClick={() => sendDigits(key)}>
              {key}
            </button>
          ))}
        </div>
      )}
      <div className="line-panel__back">
        <button
          type="button"
          className="bar-button line-panel__hand-back"
          aria-describedby={hintId}
          aria-disabled={handing}
          onClick={() => {
            if (!handing) handBack();
          }}
        >
          {handing ? HANDING_BACK_TEXT : HAND_BACK_BUTTON}
        </button>
        <p className="line-panel__hint" id={hintId}>
          {HAND_BACK_HINT}
        </p>
      </div>
    </section>
  );
}

function HandsetMark() {
  return (
    <svg
      className="listen-in__mark"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5.5 3.5h2.2l1.1 3-1.6 1.1a8.5 8.5 0 0 0 5.2 5.2l1.1-1.6 3 1.1v2.2a1.5 1.5 0 0 1-1.6 1.5A12.5 12.5 0 0 1 4 5.1a1.5 1.5 0 0 1 1.5-1.6z" />
    </svg>
  );
}
