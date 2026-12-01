// Listen in, on a live call: from dialling until you join, the page plays the
// call as the assistant hears it, about half a second behind. Receive-only:
// the microphone is never opened for it, and nothing you say reaches the call.
// It stops by itself when you join or the call ends. Under it, who's talking
// (components/TalkingNow.tsx): both sides are heard, On Hold's voice too.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { createListenPlayer, type ListenPlayer } from '../calls/listen-player.ts';
import { TalkingNow } from './TalkingNow.tsx';

export const LISTEN_BUTTON = 'Listen in';
export const STOP_LISTENING_BUTTON = 'Stop listening';
export const LISTENING_NOTE = 'Listening only. No one on the call hears you.';
const LISTEN_HINT = 'Plays the call on this page, about half a second behind. No one on the call hears you.';
export const LISTEN_UNAVAILABLE_TEXT = 'This browser can’t play the call.';

function SpeakerMark({ on }: { readonly on: boolean }) {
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
      <path d="M3 8h3l4-3.5v11L6 12H3z" />
      <path d="M13 7.5a3.5 3.5 0 0 1 0 5" />
      {on && <path d="M15.5 5a7 7 0 0 1 0 10" />}
    </svg>
  );
}

// The call's note line, with the Listen in toggle at its end while it is offered.
export function ListenIn({
  active,
  note,
  companyName,
  onListening,
}: {
  readonly active: boolean;
  readonly note: string;
  readonly companyName: string;
  readonly onListening?: (on: boolean) => void; // the screen's hint beside Take over follows it
}) {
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

  useEffect(() => {
    onListening?.(on);
  }, [on, onListening]);
  // You joined, or the call ended: the server stops sending, and the page stops playing.
  useEffect(() => {
    if (!active && player.current !== null) stop(false);
  }, [active, stop]);
  // Leaving the call's page stops it too, and tells the server to stop sending.
  useEffect(() => () => stop(player.current !== null), [stop]);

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
    <>
      <div className="listen-in" data-on={on ? 'yes' : 'no'}>
        <p className="call-head__demo listen-in__note" aria-live="polite">
          {unavailable ? LISTEN_UNAVAILABLE_TEXT : on ? LISTENING_NOTE : note}
        </p>
        <span className="sr-only" id={hintId}>
          {LISTEN_HINT}
        </span>
        {!unavailable && (
          <button
            type="button"
            className="listen-in__button"
            data-on={on ? 'yes' : 'no'}
            aria-describedby={hintId}
            onClick={() => {
              if (on) stop(true);
              else start();
            }}
          >
            <SpeakerMark on={on} />
            {on ? STOP_LISTENING_BUTTON : LISTEN_BUTTON}
          </button>
        )}
      </div>
      <TalkingNow listening={on} companyName={companyName} />
    </>
  );
}
