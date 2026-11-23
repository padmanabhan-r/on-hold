// THROWAWAY: offline checks of the audio helpers and the clip, no calls placed.
import { keyTone, ulawToLinear, linearToUlaw, frameEnergy } from './audio.ts';
import { loadClip } from './clip.ts';

function goertzel(samples: number[], f: number): number {
  const k = (2 * Math.cos((2 * Math.PI * f) / 8000));
  let s1 = 0, s2 = 0;
  for (const x of samples) { const s = x + k * s1 - s2; s2 = s1; s1 = s; }
  return s1 * s1 + s2 * s2 - k * s1 * s2;
}
const freqs = [697, 770, 852, 941, 1209, 1336, 1477, 1633];
for (const d of ['1', '2', '3']) {
  const pcm = [...keyTone(d)].map(ulawToLinear);
  const p = freqs.map((f) => goertzel(pcm, f));
  const top = freqs.filter((_, i) => p[i] > Math.max(...p) / 10);
  console.log(`tone ${d}: strongest frequencies ${top.join(' + ')} Hz, rms ${frameEnergy(keyTone(d).toString('base64'))}`);
}
let worst = 0;
for (let s = -32000; s <= 32000; s += 97) if (Math.abs(s) > 1000) worst = Math.max(worst, Math.abs(ulawToLinear(linearToUlaw(s)) - s) / Math.max(1, Math.abs(s)));
console.log(`μ-law round trip worst relative error above 1k: ${(worst * 100).toFixed(1)}% (expected under ~7% near zero)`);
const clip = await loadClip();
console.log(`clip: ${clip.source}, ${clip.ulaw.length} bytes, ${Math.round(clip.ulaw.length / 8)} ms, rms ${frameEnergy(clip.ulaw.toString('base64'))}`);
