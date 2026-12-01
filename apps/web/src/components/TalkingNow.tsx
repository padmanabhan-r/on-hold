// Who's talking, beside Listen in (1 Dec 2026): a light for On Hold and one
// for the company, lit by the sound you hear (calls/talking.ts). Each light
// says it in words too, never by colour alone, and a screen reader hears who
// started talking. With reduced motion the lights change without pulsing.
import { useEffect, useRef, useState } from 'react';
import { useCall } from '../calls/CallProvider.tsx';
import { heardAudio, QUIET, saidPhrase, talkingText, whoIsTalking, type Talking, type WhoIsTalking } from '../calls/talking.ts';
import { useReducedMotion } from './use-reduced-motion.ts';

const TICK_MS = 100;
// A screen reader hears who started talking, not every flicker: the same speaker again is said at most this often.
export const ANNOUNCE_GAP_MS = 4000;
export const ASSISTANT_NAME = 'On Hold';
export const SPEAKING_WORD = 'speaking';

function sameWho(a: WhoIsTalking, b: WhoIsTalking): boolean {
  return a.assistant === b.assistant && a.company === b.company;
}

export function TalkingNow({ companyName, listening }: { readonly companyName: string; readonly listening: boolean }) {
  const { call, onListenAudio, clock } = useCall();
  const reduced = useReducedMotion();
  const talking = useRef<Talking>(QUIET);
  const [who, setWho] = useState<WhoIsTalking>({ assistant: false, company: false });
  const lastLine = useRef(call?.transcript ?? null);

  // The audio you hear names who made sound in it.
  useEffect(() => {
    if (!listening) return undefined;
    return onListenAudio((audio) => {
      if (audio.speakers !== undefined) talking.current = heardAudio(talking.current, audio.speakers, clock());
    });
  }, [listening, onListenAudio, clock]);

  // A phrase On Hold said to the company, for when no audio says so.
  const line = call?.transcript ?? null;
  useEffect(() => {
    if (line === lastLine.current) return;
    lastLine.current = line;
    if (line?.speaker === 'assistant') talking.current = saidPhrase(talking.current, line.text, clock());
  }, [line, clock]);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = whoIsTalking(talking.current, clock());
      setWho((prev) => (sameWho(prev, next) ? prev : next));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [clock]);

  // Announced when someone new starts talking; the same speaker after a pause only once ANNOUNCE_GAP_MS has passed.
  const [announced, setAnnounced] = useState('');
  const lastAnnounce = useRef<{ text: string; at: number }>({ text: '', at: -Infinity });
  useEffect(() => {
    if (!who.assistant && !who.company) return;
    const text = talkingText(who, companyName);
    const now = clock();
    if (text === lastAnnounce.current.text && now - lastAnnounce.current.at < ANNOUNCE_GAP_MS) return;
    lastAnnounce.current = { text, at: now };
    setAnnounced(text);
  }, [who, companyName, clock]);

  // Shown while you listen in, or for as long as On Hold is heard saying something.
  if (!listening && !who.assistant) return null;
  return (
    <div className="talking" role="group" aria-label="Who's talking" data-motion={reduced ? 'reduced' : 'full'}>
      <span className="talking__who" data-who="assistant" data-on={who.assistant ? 'yes' : 'no'}>
        <span className="talking__light" aria-hidden="true" />
        {ASSISTANT_NAME}
        {who.assistant && <span className="talking__word"> {SPEAKING_WORD}</span>}
      </span>
      {listening && (
        <span className="talking__who" data-who="company" data-on={who.company ? 'yes' : 'no'}>
          <span className="talking__light" aria-hidden="true" />
          {companyName}
          {who.company && <span className="talking__word"> {SPEAKING_WORD}</span>}
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {announced}
      </span>
    </div>
  );
}
