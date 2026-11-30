// What a live call needs from this page before a person answers (call-engine
// Req 8.8, 8.12): the microphone, asked for while the call waits on hold so
// the permission prompt never lands inside the Join_Window, and the screen
// kept awake so a phone left face up doesn't lock and stop the page ringing.
// Both degrade quietly where the browser has no such API.
import { useCallback, useEffect, useState } from 'react';

export type MicState = 'unsupported' | 'prompt' | 'granted' | 'denied';

export function useMicrophone(active: boolean): readonly [MicState, () => Promise<void>] {
  const supported = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
  const [state, setState] = useState<MicState>(supported ? 'prompt' : 'unsupported');

  useEffect(() => {
    if (!active || !supported || typeof navigator.permissions?.query !== 'function') return undefined;
    let status: PermissionStatus | null = null;
    let cancelled = false;
    const read = (s: PermissionState): void => setState(s === 'granted' ? 'granted' : s === 'denied' ? 'denied' : 'prompt');
    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((found) => {
        if (cancelled) return;
        status = found;
        read(found.state);
        found.onchange = () => read(found.state);
      })
      .catch(() => undefined); // not every browser can query the microphone; the button still works
    return () => {
      cancelled = true;
      if (status !== null) status.onchange = null;
    };
  }, [active, supported]);

  const request = useCallback(async () => {
    if (!supported) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Only the permission is wanted now; the call opens its own stream when it is joined.
      for (const track of stream.getTracks()) track.stop();
      setState('granted');
    } catch {
      setState('denied');
    }
  }, [supported]);

  return [state, request] as const;
}

// Keeps the screen on while `active`, taking the lock again when the page comes back into view.
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wakeLock = typeof navigator === 'undefined' ? undefined : navigator.wakeLock;
    if (!active || wakeLock === undefined) return undefined;
    let sentinel: WakeLockSentinel | null = null;
    let released = false;
    const take = (): void => {
      if (document.visibilityState !== 'visible' || released) return;
      wakeLock
        .request('screen')
        .then((s) => {
          if (released) void s.release();
          else sentinel = s;
        })
        .catch(() => undefined);
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', take);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
