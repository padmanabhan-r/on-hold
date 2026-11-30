// The Silence_Gate (call-engine Req 7.1, 7.2): each 20 ms Frame of 8 kHz
// μ-law is decoded to 16-bit PCM and marked silent when its RMS level is
// below Silence_Level, −45 dBFS. Level alone decides: no voice-activity
// detector and no music detector. Free and local, so a held minute of
// silence costs nothing but the stream.
//
// μ-law decoding is ITU-T G.711's, as Twilio's Media Streams send it
// (https://www.twilio.com/docs/voice/media-streams/websocket-messages: the
// media payload is audio/x-mulaw, 8000 Hz, one channel, base64).

export const SILENCE_LEVEL_DBFS = -45;
export const FRAME_BYTES = 160; // 20 ms at 8000 samples a second

const BIAS = 0x84;

// G.711 μ-law byte to a linear 16-bit sample (−32124 to 32124).
export function ulawToPcm(byte: number): number {
  const u = ~byte & 0xff;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  const magnitude = (((mantissa << 3) + BIAS) << exponent) - BIAS;
  return u & 0x80 && magnitude !== 0 ? -magnitude : magnitude;
}

const PCM_TABLE = Int16Array.from({ length: 256 }, (_, byte) => ulawToPcm(byte));

export function decodeUlaw(bytes: Uint8Array): Int16Array {
  const out = new Int16Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) out[i] = PCM_TABLE[bytes[i] ?? 0xff] ?? 0;
  return out;
}

// RMS level of PCM16 samples in dBFS; −Infinity for digital silence.
export function levelDbfs(pcm: Int16Array): number {
  if (pcm.length === 0) return -Infinity;
  let sum = 0;
  for (const s of pcm) sum += s * s;
  const rms = Math.sqrt(sum / pcm.length);
  return rms === 0 ? -Infinity : 20 * Math.log10(rms / 32768);
}

export function isSilentFrame(ulaw: Uint8Array): boolean {
  return levelDbfs(decodeUlaw(ulaw)) < SILENCE_LEVEL_DBFS;
}
