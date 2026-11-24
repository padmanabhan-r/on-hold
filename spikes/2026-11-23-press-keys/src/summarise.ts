// THROWAWAY: reads the local call timelines (data/calls, git-ignored) and prints the per-candidate
// numbers used in RESULTS.md. Everything is in ms on our own clock (arrival time at this server).
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './env.ts';
import { SPEECH } from './analyse.ts';

const dir = path.join(dataDir, 'calls');
const byCandidate = new Map<string, any[]>();
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const cand = c.cap.candidate;
  const ev = (re: RegExp) => c.events.find((e: any) => re.test(e.what))?.t as number | undefined;
  const menuAnswered = ev(/^test menu answered/);
  const callerAnswered = ev(/^caller call answered/);
  const firstAudio = ev(/first audio/);
  const keyAt = c.cap.menuKeys.find((k: any) => k.digits !== '')?.t;
  // The menu's own speech, on our clock (anchor = smallest arrival - timestamp).
  const out = c.cap.menuFrames.filter((f: any) => f.track === 'outbound');
  let anchor = Infinity;
  for (const f of out) anchor = Math.min(anchor, f.arr - f.ts);
  const speech = out.filter((f: any) => f.e > SPEECH).map((f: any) => anchor + f.ts);
  const menuSpeechBeforeOurAudio = firstAudio != null ? speech.filter((t: number) => t < firstAudio).length * 20 : null;
  const row = {
    file: f,
    key: c.cap.key,
    keys: c.cap.menuKeys.filter((k: any) => k.digits !== '').map((k: any) => k.digits),
    menuAnsweredToKeyMs: keyAt != null && menuAnswered != null ? keyAt - menuAnswered : null,
    keyBeforeCallerTwiml: keyAt != null && callerAnswered != null ? keyAt < callerAnswered : null,
    menuAnsweredToOurFirstAudioMs: firstAudio != null && menuAnswered != null ? firstAudio - menuAnswered : null,
    menuSpeechBeforeOurAudioMs: menuSpeechBeforeOurAudio,
    menuSpeechTotalMs: speech.length * 20,
  };
  if (!byCandidate.has(cand)) byCandidate.set(cand, []);
  byCandidate.get(cand)!.push(row);
}
for (const [cand, rows] of byCandidate) {
  console.log(`== ${cand}`);
  for (const r of rows) console.log(JSON.stringify(r));
}
