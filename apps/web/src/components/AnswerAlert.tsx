// When a person answers, the alert reaches past the page (product.md): the tab
// title flips between "A person answered" and the seconds left to join, and a
// short two-tone chime plays once (call-engine Req 8.10). If the browser blocks
// the sound, the page alert and the title still show (Req 8.11). The chime is synthesised here with Web Audio, so
// no one else's recording is used; the audio is unlocked by the user's own tap
// (browsers allow sound only after a gesture). Nothing is rendered.
import { useEffect, useRef } from 'react';
import { joinSecondsLeft } from '../calls/call-state.ts';
import { useCall } from '../calls/CallProvider.tsx';

export const BASE_TITLE = 'On Hold';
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

  // The tab title, flipping each second, restored when the moment passes.
  useEffect(() => {
    if (!answered || left === null || left <= 0) {
      document.title = BASE_TITLE;
      return undefined;
    }
    document.title = left % 2 === 0 ? ANSWERED_TITLE : joinTitle(left);
    return () => {
      document.title = BASE_TITLE;
    };
  }, [answered, left]);

  return null;
}
