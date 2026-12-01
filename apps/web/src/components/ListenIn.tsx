// Listen in, on a live call: from dialling until you join, the page plays the
// call as the assistant hears it, about half a second behind. Receive-only:
// the microphone is never opened for it, and nothing you say reaches the call.
// It stops by itself when you join or the call ends.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { createListenPlayer, type ListenPlayer } from '../calls/listen-player.ts';

export const LISTEN_BUTTON = 'Listen in';
export const STOP_LISTENING_BUTTON = 'Stop listening';
export const LISTENING_NOTE = 'Listening, half a second behind. Your microphone stays off.';
const LISTEN_HINT = 'Plays the call on this page. Your microphone stays off.';
export const LISTEN_UNAVAILABLE_TEXT = 'This browser can’t play the call.';

function SpeakerMark({ on }: { readonly on: boolean }) {
  return (
    <svg className="listen-in__mark" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor" />
      {on ? (
        <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      ) : (
        <path d="M13.5 7.5l4 5M17.5 7.5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

// The call's note line, with the Listen in toggle at its end while it is offered.
export function ListenIn({ active, note }: { readonly active: boolean; readonly note: string }) {
  const { canListen, listen, onListenAudio, newPlayerContext } = useCall();
  const [on, setOn] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const player = useRef<ListenPlayer | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  const hintId = useId();

  const stop = useCallback(
    (tellServer: boolean) => {
      unsubscribe.current?.();
      unsubscribe.current = null;
      player.current?.stop();
      player.current = null;
      if (tellServer) listen(false);
      setOn(false);
    },
    [listen],
  );

  // You joined, or the call ended: the server stops sending, and the page stops playing.
  useEffect(() => {
    if (!active && player.current !== null) stop(false);
  }, [active, stop]);
  useEffect(() => () => stop(false), [stop]);

  if (!canListen || !active) return <p className="call-head__demo">{note}</p>;

  function start() {
    // Made inside the tap, so the browser lets it play.
    const context = newPlayerContext();
    if (context === null) {
      setUnavailable(true);
      return;
    }
    const next = createListenPlayer(context);
    player.current = next;
    unsubscribe.current = onListenAudio((audio) => next.play(audio));
    listen(true);
    setOn(true);
  }

  return (
    <div className="listen-in">
      <p className="call-head__demo listen-in__note" aria-live="polite">
        {unavailable ? LISTEN_UNAVAILABLE_TEXT : on ? LISTENING_NOTE : note}
      </p>
      <span className="sr-only" id={hintId}>
        {LISTEN_HINT}
      </span>
      <button
        type="button"
        className="listen-in__button"
        aria-pressed={on}
        aria-describedby={hintId}
        onClick={() => {
          if (on) stop(true);
          else start();
        }}
      >
        <SpeakerMark on={on} />
        {on ? STOP_LISTENING_BUTTON : LISTEN_BUTTON}
      </button>
    </div>
  );
}
