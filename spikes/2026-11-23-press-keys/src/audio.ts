// THROWAWAY spike code. 8 kHz μ-law helpers: energy, key tones, WAV.

const DECODE = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  const magnitude = (((mantissa << 3) + 0x84) << exponent) - 0x84;
  DECODE[i] = u & 0x80 ? -magnitude : magnitude;
}

export function ulawToLinear(u: number): number {
  return DECODE[u & 0xff];
}

export function linearToUlaw(sample: number): number {
  const BIAS = 0x84;
  const CLIP = 32635;
  let s = Math.max(-32768, Math.min(32767, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; exponent--, mask >>= 1) {}
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** RMS level of a base64 μ-law payload, on the 16-bit linear scale. */
export function frameEnergy(payloadB64: string): number {
  const bytes = Buffer.from(payloadB64, 'base64');
  if (bytes.length === 0) return 0;
  let sum = 0;
  for (const b of bytes) sum += DECODE[b] * DECODE[b];
  return Math.round(Math.sqrt(sum / bytes.length));
}

const ROW: Record<string, number> = { '1': 697, '2': 697, '3': 697, '4': 770, '5': 770, '6': 770, '7': 852, '8': 852, '9': 852, '*': 941, '0': 941, '#': 941 };
const COL: Record<string, number> = { '1': 1209, '2': 1336, '3': 1477, '4': 1209, '5': 1336, '6': 1477, '7': 1209, '8': 1336, '9': 1477, '*': 1209, '0': 1336, '#': 1477 };

/** The two-frequency key tone for one digit, as μ-law bytes, with 5 ms ramps. */
export function keyTone(digit: string, ms = 200, amplitude = 7000): Buffer {
  const f1 = ROW[digit];
  const f2 = COL[digit];
  if (!f1 || !f2) throw new Error(`no tone for ${digit}`);
  const n = Math.round(8 * ms);
  const ramp = 40;
  const out = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    const t = i / 8000;
    const gain = Math.min(1, i / ramp, (n - 1 - i) / ramp);
    out[i] = linearToUlaw(gain * amplitude * (Math.sin(2 * Math.PI * f1 * t) + Math.sin(2 * Math.PI * f2 * t)));
  }
  return out;
}

/** 16-bit PCM WAV (8 kHz mono) from μ-law bytes, for Twilio to fetch and play. */
export function ulawToWav(ulaw: Buffer): Buffer {
  const dataLength = ulaw.length * 2;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataLength, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataLength, 40);
  for (let i = 0; i < ulaw.length; i++) wav.writeInt16LE(DECODE[ulaw[i]], 44 + i * 2);
  return wav;
}
