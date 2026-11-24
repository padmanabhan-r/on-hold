// THROWAWAY spike code. 8 kHz μ-law helpers: energy, tone power, generated tones, WAV.

const DECODE = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  const magnitude = (((mantissa << 3) + 0x84) << exponent) - 0x84;
  DECODE[i] = u & 0x80 ? -magnitude : magnitude;
}
export const ulawToLinear = (u: number) => DECODE[u & 0xff];

export function linearToUlaw(sample: number): number {
  let s = Math.max(-32768, Math.min(32767, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  if (s > 32635) s = 32635;
  s += 0x84;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; exponent--, mask >>= 1) {}
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** RMS level of μ-law bytes on the 16-bit linear scale. */
export function energy(bytes: Buffer): number {
  if (bytes.length === 0) return 0;
  let sum = 0;
  for (const b of bytes) sum += DECODE[b] * DECODE[b];
  return Math.round(Math.sqrt(sum / bytes.length));
}

/** Share of a frame's power at each probe frequency (Goertzel), to tell tones from speech. */
export const PROBES = [400, 425, 440, 450, 480] as const;
export function toneShares(bytes: Buffer): number[] {
  const x = [...bytes].map((b) => DECODE[b]);
  const total = x.reduce((s, v) => s + v * v, 0) || 1;
  return PROBES.map((f) => {
    const k = 2 * Math.cos((2 * Math.PI * f) / 8000);
    let s1 = 0, s2 = 0;
    for (const v of x) { const s = v + k * s1 - s2; s2 = s1; s1 = s; }
    const p = s1 * s1 + s2 * s2 - k * s1 * s2;
    return Math.round((1000 * (2 * p)) / (x.length * total)) / 1000;
  });
}

/** The "hold" tone: a soft 425 Hz beep of 400 ms every 2 s, for the given length. */
export function holdTone(ms: number): Buffer {
  const n = Math.round(8 * ms);
  const out = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    const inBeep = i % 16000 < 3200;
    const t = (i % 16000) / 8000;
    const ramp = Math.min(1, (i % 16000) / 80, Math.max(0, 3200 - (i % 16000)) / 80);
    out[i] = linearToUlaw(inBeep ? 5000 * ramp * Math.sin(2 * Math.PI * 425 * t) : 0);
  }
  return out;
}

/** 16-bit PCM WAV (8 kHz mono) from μ-law bytes. */
export function ulawToWav(ulaw: Buffer): Buffer {
  const dataLength = ulaw.length * 2;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + dataLength, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(dataLength, 40);
  for (let i = 0; i < ulaw.length; i++) wav.writeInt16LE(DECODE[ulaw[i]], 44 + i * 2);
  return wav;
}
