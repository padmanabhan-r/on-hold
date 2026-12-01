// Listen in (call-engine task 16): the page hears the call as the assistant
// hears it, from dialling until the user joins. The server passes on the
// call audio it already receives from Twilio, over the App_Socket; the page
// decodes it and plays it about half a second behind. Receive-only: nothing
// the page sends ever reaches the call, and the microphone is never opened.

// From the page, on the App_Socket.
export interface ListenRequest {
  readonly type: 'listen';
  readonly callId: string;
  readonly on: boolean;
}

// To the page: 100 ms of the call's audio, 8 kHz μ-law, base64. Both sides
// (1 Dec 2026): the company, and On Hold's own clips mixed in, with who was
// talking in those 100 ms, for the page's "who's talking" light.
export interface ListenAudio {
  readonly type: 'listen_audio';
  readonly callId: string;
  readonly seq: number; // from 0, one per message, for the page to spot a gap
  readonly format: 'mulaw_8000';
  readonly payload: string;
  readonly speakers?: ListenSpeakers;
}

export interface ListenSpeakers {
  readonly assistant: boolean; // On Hold was speaking to the company
  readonly company: boolean; // the company's side made sound: its menu, a recording or a person
}

export const LISTEN_SAMPLE_RATE = 8000;
export const LISTEN_FRAMES_PER_MESSAGE = 5; // 5 × 20 ms

// One G.711 μ-law byte to a 16-bit linear PCM sample (ITU-T G.711).
export function mulawToPcm16(byte: number): number {
  const u = ~byte & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  const magnitude = (((mantissa << 3) + 0x84) << exponent) - 0x84;
  return sign !== 0 ? -magnitude : magnitude;
}

export function decodeMulaw(bytes: Uint8Array): Int16Array {
  const out = new Int16Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) out[i] = mulawToPcm16(bytes[i] ?? 0xff);
  return out;
}
