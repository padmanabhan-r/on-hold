// Hand-run, never in CI: places ONE recorded call from the Assistant_Line to
// the demo helpline, for task 3's proof calls and fixtures.
//
//   node apps/server/scripts/call-demo.ts            # check the spend gate and show the plan; places nothing
//   node apps/server/scripts/call-demo.ts --place    # check the gate again, then place one call
//
// The server must be running and reachable at PUBLIC_BASE_URL, and the demo
// number pointed at it (point-voice-url.ts point). The call has TimeLimit 240
// and is never retried. Its own leg's TwiML first starts a one-way
// <Start><Stream> of the inbound audio to the server's recording route, then
// presses 2 and then 1 with <Play digits>, each just after its menu prompt
// ends by the stored clips' lengths, then waits while the hold and the agent
// play. It sends no SendDigits: Twilio would play those before running the
// TwiML, so the stream would miss the menus. Afterwards the saved μ-law is transcribed with ElevenLabs batch
// speech-to-text (https://elevenlabs.io/docs/api-reference/speech-to-text/convert)
// into a timestamped transcript in apps/server/.recordings/.
//
// Spend gate (Req 12.7, 12.8, tasks.md Notes): before placing, the
// Twilio-priced cost of the run's calls so far, plus Worst_Case_Cost for each
// placed call not priced yet, plus Worst_Case_Cost for this one, must be at
// most $1.00. The run's calls are read from Twilio one by one by the SIDs in
// the git-ignored run ledger, never by listing numbers or calls.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RECORDER_PATH } from '../src/app.ts';
import { ConfigError, loadCallScriptConfig, loadEnvFile } from '../src/config.ts';
import { readManifest } from '../src/demo-helpline/clips.ts';
import { maskPhoneNumbers } from '../src/log.ts';
import { transcribe } from '../src/providers/elevenlabs.ts';
import { twilioApis, type CallApi } from '../src/providers/twilio.ts';
import {
  CLIP_GAP_S,
  demoKeyPlan,
  formatTimestamp,
  key1ToAgentSeconds,
  PROOF1_HOLD_S,
  PROOF1_HOLD_TO_AGENT_S,
  PROOF1_KEY1_TO_AGENT_S,
  recorderCallParams,
  transcriptLines,
  ulawToWav,
  type RecorderPlan,
} from '../src/real-call-run/demo-call.ts';
import {
  pairInboundLegs,
  readInboundLegs,
  readLedger,
  writeLedger,
  type LedgerCall,
} from '../src/real-call-run/ledger.ts';
import { spendGate, usd, type LegFacts, type RunCallFacts } from '../src/real-call-run/spend-gate.ts';
import { RECORDINGS_DIR, type RecordingMeta } from '../src/recorder/stream-recorder.ts';

const SCRIPT = 'call-demo';
const SCRIPT_CALL_LIMIT = 3; // task 3: at most 3 real calls
const TIME_LIMIT_S = 240;
const AGENT_DEADLINE_S = 75; // Req 3.4: the agent within 75 s of answer
const FINAL = new Set(['completed', 'busy', 'failed', 'no-answer', 'canceled']);
const STT_MODEL_ID = 'scribe_v3';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function leg(api: CallApi, sid: string): Promise<LegFacts | null> {
  try {
    const call = await api.fetchCall(sid);
    return { status: call.status, priceUsd: call.priceUsd, durationSeconds: call.durationSeconds };
  } catch {
    return null;
  }
}

async function runFacts(api: CallApi, calls: readonly LedgerCall[]): Promise<RunCallFacts[]> {
  const inbound = pairInboundLegs(calls, readInboundLegs());
  const facts: RunCallFacts[] = [];
  for (const call of calls) {
    const legs: LegFacts[] = [];
    for (const sid of inbound.get(call.id) ?? []) {
      const found = await leg(api, sid);
      if (found !== null) legs.push(found);
    }
    facts.push({
      id: call.id,
      refused: call.refused,
      outbound: call.sid === null ? null : await leg(api, call.sid),
      inbound: legs,
    });
  }
  return facts;
}

// The recorder's timeline, seconds from its TwiML starting (about when the
// helpline answers).
function planLines(plan: RecorderPlan, holdSeconds: number): string[] {
  return [
    '0.0 s: <Start><Stream> of the inbound audio',
    ...plan.keys.map(
      (k) => `${k.atSeconds.toFixed(1)} s: <Play digits> ${k.key} (its prompt ends at about ${k.promptEndsAtSeconds.toFixed(1)} s)`,
    ),
    `${plan.endsAtSeconds.toFixed(1)} s: the last <Pause> ends, if the helpline hasn't hung up`,
    `agent greeting expected at about ${plan.expectedAgentAtSeconds.toFixed(1)} s, ` +
      `${(AGENT_DEADLINE_S - plan.expectedAgentAtSeconds).toFixed(1)} s inside the ${AGENT_DEADLINE_S} s limit ` +
      `(an estimate: key 1 + ${key1ToAgentSeconds(holdSeconds).toFixed(1)} s, from proof call 1's ${PROOF1_KEY1_TO_AGENT_S} s ` +
      `less ${(PROOF1_HOLD_S - holdSeconds).toFixed(2)} s cut from the hold and ${(PROOF1_HOLD_TO_AGENT_S - CLIP_GAP_S).toFixed(2)} s for the Redirect no longer made)`,
  ];
}

async function main(place: boolean): Promise<number> {
  loadEnvFile();
  const config = loadCallScriptConfig();
  const api = twilioApis(config.twilioAccountSid, config.twilioAuthToken);

  // 1. The recorder's TwiML: the keys, timed from the stored clips.
  const manifest = readManifest();
  if (manifest === null) {
    console.error('No clips manifest; run generate-clips.ts first. No call was placed.');
    return 1;
  }
  const s = (name: string): number => {
    const seconds = manifest.clips[name]?.seconds;
    if (seconds === undefined) throw new Error(`the clips manifest has no length for ${name}; no call was placed`);
    return seconds;
  };
  const plan = demoKeyPlan(
    {
      fictional: s('fictional'),
      greeting: s('greeting'),
      menuMain: s('menu-main'),
      menuBilling: s('menu-billing'),
      hold: manifest.hold.seconds,
    },
    TIME_LIMIT_S,
  );
  const streamUrl = `${config.publicBaseUrl.replace(/^https:/, 'wss:')}${RECORDER_PATH}`;
  console.log(`Plan: one call, assistant line to demo helpline, TimeLimit ${TIME_LIMIT_S} s, no SendDigits, stream to ${streamUrl}.`);
  console.log(`Hold track: ${manifest.hold.seconds} s (clips manifest).`);
  for (const line of planLines(plan, manifest.hold.seconds)) console.log(`  ${line}`);

  // 2. The server must answer through the tunnel before anything is dialled.
  const health = await fetch(`${config.publicBaseUrl}/health`).catch(() => null);
  if (health === null || !health.ok || (await health.text()) !== 'ok') {
    console.error(`The server does not answer at ${config.publicBaseUrl}/health; no call was placed.`);
    return 1;
  }

  // 3. The spend gate.
  const ledger = readLedger();
  const gate = spendGate(await runFacts(api, ledger.calls), {
    scriptCalls: ledger.calls.filter((c) => c.script === SCRIPT && !c.refused).length,
    scriptLimit: SCRIPT_CALL_LIMIT,
  });
  console.log('Spend gate:');
  for (const part of gate.parts) console.log(`  run call ${part.id.slice(0, 8)}: ${usd(part.usd)} (${part.note})`);
  console.log(`  this call at its worst case, total ${usd(gate.totalUsd)}: ${gate.reason}`);
  if (!gate.allowed) {
    console.error('Stopped by the spend gate; no call was placed.');
    return 1;
  }
  if (!place) {
    console.log('Dry run: add --place to place the call.');
    return 0;
  }

  // 4. Note the call in the ledger before placing it, then place it once.
  const entry: LedgerCall = { id: randomUUID(), script: SCRIPT, placedAtMs: Date.now(), sid: null, refused: false };
  ledger.calls.push(entry);
  writeLedger(ledger);
  try {
    entry.sid = await api.createCall(
      recorderCallParams({
        to: config.demoNumber,
        from: config.assistantNumber,
        streamUrl,
        plan,
        timeLimitS: TIME_LIMIT_S,
      }),
    );
  } catch (error) {
    entry.refused = true;
    writeLedger(ledger);
    const code = (error as { code?: unknown }).code;
    console.error(maskPhoneNumbers(`Twilio refused the call (code ${String(code)}); not retried.`));
    return 1;
  }
  writeLedger(ledger);
  const sid = entry.sid;
  console.log(`Placed ${sid}.`);

  // 5. Wait for the call to end.
  let status = '';
  const deadline = Date.now() + (TIME_LIMIT_S + 60) * 1000;
  while (Date.now() < deadline) {
    const now = await leg(api, sid);
    if (now !== null && now.status !== status) {
      status = now.status;
      console.log(`  ${new Date().toISOString()} ${status}`);
    }
    if (FINAL.has(status)) break;
    await sleep(3000);
  }

  // 6. The recording, then its transcript.
  const metaPath = join(RECORDINGS_DIR, `${sid}.json`);
  for (let i = 0; i < 20 && !existsSync(metaPath); i++) await sleep(1000);
  if (!existsSync(metaPath)) {
    console.error('The server saved no recording for this call.');
    return 1;
  }
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as RecordingMeta;
  const ulaw = readFileSync(join(RECORDINGS_DIR, `${sid}.ulaw`));
  console.log(`Recording: ${meta.seconds.toFixed(1)} s, ${meta.gapFilledMs} ms of gaps filled.`);
  const transcript = await transcribe({
    apiKey: config.elevenLabsApiKey,
    audio: ulawToWav(ulaw),
    fileName: `${sid}.wav`,
    mimeType: 'audio/wav',
    modelId: STT_MODEL_ID,
  });
  writeFileSync(join(RECORDINGS_DIR, `${sid}.stt.json`), `${JSON.stringify(transcript, null, 2)}\n`);
  const lines = transcriptLines(transcript.words).map((l) => `[${formatTimestamp(l.atSeconds)}] ${l.text}`);
  writeFileSync(join(RECORDINGS_DIR, `${sid}.transcript.txt`), `${lines.join('\n')}\n`);
  console.log(`\nTranscript (${STT_MODEL_ID}), apps/server/.recordings/${sid}.transcript.txt:`);
  console.log(maskPhoneNumbers(lines.join('\n')));

  const priced = await leg(api, sid);
  console.log(`\nOutbound leg: ${status}, ${priced?.durationSeconds ?? '?'} s, price ${priced?.priceUsd === null || priced === null ? 'not priced yet' : usd(priced.priceUsd)}.`);
  console.log('Log this call and its cost in docs/runs.md (no phone numbers).');
  return 0;
}

try {
  process.exitCode = await main(process.argv.includes('--place'));
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : maskPhoneNumbers(`call-demo failed: ${String(error)}`));
  process.exitCode = 1;
}
