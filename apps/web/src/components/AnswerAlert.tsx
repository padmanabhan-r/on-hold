// When a person answers, the alert reaches past the page (product.md): the tab
// title flips between "A person answered" and the seconds left to join, a
// short two-tone chime plays once (call-engine Req 8.10), and a phone that can
// vibrates once in the notification's pattern. If the browser blocks the
// sound, the page alert and the title still show (Req 8.11). The chime is synthesised here with Web Audio, so
// no one else's recording is used; the audio is unlocked by the user's own tap
// (browsers allow sound only after a gesture). Nothing is rendered.
import { APP_NAME, pageTitle } from '../page-title.ts';
import { useEffect, useRef } from 'react';
import { joinSecondsLeft } from '../calls/call-state.ts';
import { useCall } from '../calls/CallProvider.tsx';
import { PERSON_ANSWERED_VIBRATION } from '../pwa/notify.ts';

export const BASE_TITLE = APP_NAME;
export const ANSWERED_TITLE = '● A person answered · On Hold';
export const joinTitle = (seconds: number) => `Join within ${String(seconds)} s · On Hold`;

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | null {
  const w = window as Window & { webkitAudioContext?: AudioContextClass };
  return typeof window.AudioContext === 'function' ? window.AudioContext : (w.webkitAudioContext ?? null);
}

function chime(context: AudioContext): void {
  const start = context.currentTime + 0.02;
  for (const [i, frequency] of [880, 1320, 880, 1320].entries()) {
    const at = start + i * 0.18;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = 'sine';
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.18, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
    tone.connect(gain).connect(context.destination);
    tone.start(at);
    tone.stop(at + 0.17);
  }
}

// How often the ring repeats while the Join_Window is open.
export const RING_EVERY_MS = 3000;

// One ring: two short bursts of the two-tone ring heard on a phone line.
function ring(context: AudioContext): void {
  const start = context.currentTime + 0.02;
  for (const burst of [0, 0.5]) {
    const at = start + burst;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.12, at + 0.03);
    gain.gain.setValueAtTime(0.12, at + 0.37);
    gain.gain.linearRampToValueAtTime(0, at + 0.4);
    gain.connect(context.destination);
    for (const frequency of [440, 480]) {
      const tone = context.createOscillator();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      tone.connect(gain);
      tone.start(at);
      tone.stop(at + 0.41);
    }
  }
}

export function AnswerAlert() {
  const { call } = useCall();
  const audio = useRef<AudioContext | null>(null);
  const answered = call?.status === 'person_answered' && !call.joinRequested;
  const left = call === null ? null : joinSecondsLeft(call);

  // Unlock audio on the user's first tap or key press.
  useEffect(() => {
    const unlock = () => {
      const Context = audioContextClass();
      if (Context === null || audio.current !== null) return;
      try {
        audio.current = new Context();
        void audio.current.resume();
      } catch {
        audio.current = null;
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // The chime, once, when the person answers.
  useEffect(() => {
    if (!answered) return;
    const context = audio.current;
    if (context === null) return;
    try {
      chime(context);
    } catch {
      // A blocked or closed audio context leaves the page alert and title.
    }
  }, [answered]);

  // A buzz, once, on a phone that can (no vibration API elsewhere, so nothing happens).
  useEffect(() => {
    if (!answered || typeof navigator.vibrate !== 'function') return;
    // Browsers refuse a buzz before any tap on the page; don't ask then.
    if (navigator.userActivation !== undefined && !navigator.userActivation.hasBeenActive) return;
    try {
      navigator.vibrate([...PERSON_ANSWERED_VIBRATION]);
    } catch {
      // Blocked before any tap on the page: the chime, title and page alert still show.
    }
  }, [answered]);

  // The ring, while the server's window is open and Join hasn't been tapped.
  const ringing = answered && left !== null && left > 0;
  useEffect(() => {
    if (!ringing) return undefined;
    if (typeof navigator.vibrate === 'function' && (navigator.userActivation === undefined || navigator.userActivation.hasBeenActive)) {
      try {
        navigator.vibrate([...PERSON_ANSWERED_VIBRATION]);
      } catch {
        // Blocked: the ring, title and page alert still show.
      }
    }
    const context = audio.current;
    if (context === null) return undefined;
    const once = () => {
      try {
        ring(context);
      } catch {
        // A blocked or closed audio context leaves the page alert and title.
      }
    };
    once();
    const timer = window.setInterval(once, RING_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [ringing]);

  // The tab title, flipping each second, restored when the moment passes.
  useEffect(() => {
    if (!answered) {
      document.title = pageTitle();
      return undefined;
    }
    // Before the ring (the Notice is playing) and after the count, the news alone.
    document.title = left === null || left <= 0 || left % 2 === 0 ? ANSWERED_TITLE : joinTitle(left);
    return () => {
      document.title = pageTitle();
    };
  }, [answered, left]);

  return null;
}
