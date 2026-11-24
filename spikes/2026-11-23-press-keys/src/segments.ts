// THROWAWAY: for each local call timeline, lists the test menu's speech segments (from its own
// stream) and how many ms of each we did not receive. Both sides are on this server's clock.
// Used for "what we missed" in RESULTS.md, because analyse.ts aligns clocks on the first speech we
// heard, which is wrong for senddigits (we never hear the prompt there).
import fs from 'node:fs';
const dir = 'data/calls';
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
  const c = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  const out = c.cap.menuFrames.filter((x: any) => x.track === 'outbound');
  let a = Infinity; for (const x of out) a = Math.min(a, x.arr - x.ts);
  const sp = out.filter((x: any) => x.e > 200).map((x: any) => a + x.ts).sort((p: number, q: number) => p - q);
  const segs: number[][] = [];
  for (const t of sp) { const l = segs[segs.length - 1]; if (l && t - l[1] <= 500) l[1] = t + 20; else segs.push([t, t + 20]); }
  // our coverage: per segment anchor
  const fr = c.cap.frames; const anchors = new Map<number, number>();
  for (const x of fr) anchors.set(x.seg, Math.min(anchors.get(x.seg) ?? Infinity, x.arr - x.ts));
  const cov = new Set<number>(); for (const x of fr) cov.add(Math.round((anchors.get(x.seg)! + x.ts) / 20));
  const missed = (s: number[]) => { let m = 0; for (let t = s[0]; t < s[1]; t += 20) { const k = Math.round(t / 20); if (!cov.has(k) && !cov.has(k - 1) && !cov.has(k + 1)) m += 20; } return m; };
  const key = c.cap.menuKeys.find((k: any) => k.digits)?.t;
  const after = key != null ? segs.filter(s => s[0] >= key - 300) : [];
  console.log(f.replace(/^\d+-/, ''), 'segs', segs.filter(s => s[1]-s[0] >= 200).map(s => `${s[0]}-${s[1]}(miss ${missed(s)})`).join(' '), '| key', key, '| sentence', after[1] ? `${after[1][1]-after[1][0]}ms miss ${missed(after[1])}` : 'none');
}
