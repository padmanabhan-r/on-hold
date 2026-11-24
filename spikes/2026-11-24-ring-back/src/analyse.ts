// THROWAWAY: reads one or all local call records (data/calls, git-ignored) and prints the timeline
// and what the far end (the test menu) heard, in 500 ms bins on this server's clock.
//   node src/analyse.ts [file-substring]
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './env.ts';
import { PROBES } from './audio.ts';

const dir = path.join(dataDir, 'calls');
const want = process.argv[2] ?? '';
for (const f of fs.readdirSync(dir).filter((x) => x.includes(want)).sort()) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  console.log(`\n==== ${f}`);
  const ev = (re: RegExp) => r.events.find((e: any) => re.test(e.what))?.t as number | undefined;
  const marks: Record<string, number | undefined> = {
    handover: ev(/HAND-OVER started/),
    streamStopped: (r.st.streamEvents ?? []).find((e: any) => e.ev === 'stream-stopped')?.t,
    legInitiated: (r.st.legEvents ?? []).find((e: any) => e.status === 'initiated')?.t,
    legRinging: (r.st.legEvents ?? []).find((e: any) => e.status === 'ringing')?.t,
    legAnswered: (r.st.legEvents ?? []).find((e: any) => e.status === 'in-progress')?.t,
    joined: ev(/^JOINED/),
    apology: ev(/^APOLOGY/),
    dialEnded: ev(/^dial ended/),
  };
  const rel = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v != null && marks.handover != null ? v - marks.handover : null]));
  console.log('ms after hand-over:', JSON.stringify(rel));
  console.log('leg events (Twilio timestamps):', JSON.stringify((r.st.legEvents ?? []).map((e: any) => [e.status, e.twilioTs, e.duration])));
  console.log('stream events:', JSON.stringify(r.st.streamEvents ?? []), '| Streams API:', r.st.listenStreamApiStatus);
  console.log('children:', JSON.stringify(r.children), '| errors:', JSON.stringify(r.errors));
  if (r.st.browser?.length) for (const b of r.st.browser) console.log(`  browser ${b.t} ms (${marks.handover != null ? b.t - marks.handover : '?'} after hand-over): ${b.what} ${b.data ? JSON.stringify(b.data) : ''}`);
  // Far end: anchor its stream clock to ours, then 500 ms bins of energy and the strongest probe.
  const ff = r.farFrames ?? [];
  if (!ff.length) continue;
  let a = Infinity;
  for (const x of ff) a = Math.min(a, x.arr - x.ts);
  const bins = new Map<number, { e: number[]; s: number[][] }>();
  for (const x of ff) {
    const t = a + x.ts;
    const k = Math.floor(t / 500) * 500;
    if (!bins.has(k)) bins.set(k, { e: [], s: [] });
    bins.get(k)!.e.push(x.e);
    bins.get(k)!.s.push(x.s);
  }
  const lines: string[] = [];
  for (const [k, b] of [...bins].sort((p, q) => p[0] - q[0])) {
    const e = Math.round(b.e.reduce((s, v) => s + v, 0) / b.e.length);
    const avg = PROBES.map((_, i) => b.s.reduce((s, v) => s + v[i], 0) / b.s.length);
    const top = avg.indexOf(Math.max(...avg));
    const label = e < 60 ? 'silence' : avg[top] > 0.5 ? `tone ~${PROBES[top]} Hz` : 'speech/other';
    const at = marks.handover != null ? k - marks.handover : k;
    lines.push(`${String(at).padStart(6)} ${String(e).padStart(5)} ${label}`);
  }
  console.log('far end heard (ms after hand-over, mean RMS, kind):');
  // collapse runs of the same kind
  let prev = '';
  let runStart = '';
  for (const l of lines) {
    const kind = l.slice(13);
    if (kind !== prev) { if (prev) console.log(`  from ${runStart}: ${prev}`); prev = kind; runStart = l.slice(0, 6).trim(); }
  }
  if (prev) console.log(`  from ${runStart}: ${prev}`);
}
