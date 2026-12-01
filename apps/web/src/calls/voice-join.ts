// The Browser_Leg through Twilio's Voice JavaScript SDK (call-engine Req 8.6
// to 8.8; tech.md step 7). The page asks the server for an Access_Token that
// only lets this browser receive a call to its own identity, registers, and
// answers the Browser_Leg when the user taps Join. It rings only while an On
// Hold page is open. The SDK is loaded only when a live call starts.
// https://www.twilio.com/docs/voice/sdks/javascript/twiliodevice
import type { VoiceJoin } from './live-source.ts';

interface SdkCall {
  accept(): void;
  disconnect(): void;
  sendDigits(digits: string): void;
  on(event: 'cancel' | 'disconnect' | 'reject', listener: () => void): void;
}

interface SdkDevice {
  // The SDK's own incoming ringtone; the page rings itself (AnswerAlert), on
  // the server's Join_Window, so the two never ring over each other.
  readonly audio?: { incoming(enable: boolean): void } | null;
  register(): Promise<void>;
  updateToken(token: string): void;
  on(event: 'incoming', listener: (call: SdkCall) => void): void;
  on(event: 'tokenWillExpire', listener: () => void): void;
}

type DeviceConstructor = new (token: string, options: { closeProtection: boolean }) => SdkDevice;

export function twilioVoiceJoin(baseUrl: string, fetcher: (url: string, init: RequestInit) => Promise<Response>): VoiceJoin {
  let device: SdkDevice | null = null;
  let preparing: Promise<void> | null = null;
  // The token identify() got, kept for prepare() to register with.
  let identified: Promise<string> | null = null;
  let ringing: SdkCall | null = null;
  let joined: SdkCall | null = null;
  const listeners: (() => void)[] = [];

  const token = async (): Promise<string> => {
    const res = await fetcher(`${baseUrl}/api/token`, { credentials: 'include' });
    if (!res.ok) throw new Error(`No Access_Token (HTTP ${res.status}).`);
    const body = (await res.json()) as { token?: unknown };
    if (typeof body.token !== 'string') throw new Error('No Access_Token in the reply.');
    return body.token;
  };

  return {
    identify() {
      // Registered already: the cookie exists, since that token's request carried or gave it.
      if (device !== null) return Promise.resolve();
      identified ??= token().catch((error: unknown) => {
        identified = null;
        throw error;
      });
      return identified.then(() => undefined);
    },
    prepare() {
      preparing ??= (async () => {
        const { Device } = (await import('@twilio/voice-sdk')) as unknown as { Device: DeviceConstructor };
        const kept = identified;
        identified = null;
        const made = new Device(await (kept ?? token()), { closeProtection: true });
        made.audio?.incoming(false);
        made.on('tokenWillExpire', () => {
          token()
            .then((t) => made.updateToken(t))
            .catch(() => undefined);
        });
        made.on('incoming', (call) => {
          ringing = call;
          const gone = (): void => {
            if (ringing === call) ringing = null;
            if (joined === call) joined = null;
          };
          call.on('cancel', gone);
          call.on('disconnect', gone);
          call.on('reject', gone);
          for (const listener of listeners) listener();
        });
        await made.register();
        device = made;
      })().catch((error: unknown) => {
        preparing = null;
        throw error;
      });
      return preparing;
    },
    onRinging(listener) {
      listeners.push(listener);
    },
    accept() {
      const call = ringing;
      if (call === null || device === null) return false;
      ringing = null;
      joined = call;
      call.accept();
      return true;
    },
    leave() {
      joined?.disconnect();
      joined = null;
    },
    sendDigits(digits) {
      joined?.sendDigits(digits);
    },
  };
}
