// The Real_Call_Run's spend gate on the Call_Engine's own create-call
// requests (call-engine Req 12.6 to 12.8). Before each call it adds what
// Twilio has priced for the run's calls so far, the Worst_Case_Cost for each
// one not priced yet and for this one, and places the call only if the total
// is at most $1.00 and the run has placed fewer than 10 calls. Each call goes
// into the run ledger first, then gets its SID, so the next check prices it.
// A refusal reaches the engine as a refused create-call: the call ends
// cut_off, and nothing is retried.
import { randomUUID } from 'node:crypto';
import type { Logger } from '../log.ts';
import type { CallControl, CreateCallRequest, CreateCallResult } from '../providers/ports.ts';
import type { CallApi } from '../providers/twilio.ts';
import { LEDGER_FILE, INBOUND_LEGS_FILE, readLedger, writeLedger } from './ledger.ts';
import { runFacts } from './run-facts.ts';
import { RUN_MAX_CALLS, spendGate, usd } from './spend-gate.ts';

export const ENGINE_SCRIPT = 'engine';

export interface GateFiles {
  readonly ledger: string;
  readonly inbound: string;
}

export function gatedCallControl(
  inner: CallControl,
  opts: { api: CallApi; log: Logger; now: () => number; files?: GateFiles; demoNumber?: string },
): CallControl {
  const files = opts.files ?? { ledger: LEDGER_FILE, inbound: INBOUND_LEGS_FILE };
  let placing = false;
  const createCall = async (request: CreateCallRequest): Promise<CreateCallResult> => {
    // One call at a time: the gate's sum is only right if no other call is in flight.
    if (placing) {
      opts.log.warn('spend gate: another run call is being placed; this one is not');
      return { ok: false, code: null };
    }
    placing = true;
    try {
      const ledger = readLedger(files.ledger);
      const facts = await runFacts(opts.api, ledger.calls, files.inbound);
      const engineCalls = ledger.calls.filter((c) => c.script === ENGINE_SCRIPT && !c.refused).length;
      const gate = spendGate(facts, { scriptCalls: engineCalls, scriptLimit: RUN_MAX_CALLS });
      for (const part of gate.parts) opts.log.info('spend gate: run call', { id: part.id, usd: usd(part.usd), priced: part.priced });
      if (!gate.allowed) {
        opts.log.warn(`spend gate: no call placed, ${gate.reason}`, { totalUsd: usd(gate.totalUsd) });
        return { ok: false, code: null };
      }
      opts.log.info(`spend gate: placing, ${gate.reason}`, { totalUsd: usd(gate.totalUsd) });
      const entry = { id: randomUUID(), script: ENGINE_SCRIPT, placedAtMs: opts.now(), sid: null as string | null, refused: false, toDemo: request.to === opts.demoNumber };
      writeLedger({ calls: [...ledger.calls, entry] }, files.ledger);
      const result = await inner.createCall(request);
      const after = readLedger(files.ledger);
      const mine = after.calls.find((c) => c.id === entry.id);
      if (mine !== undefined) {
        if (result.ok) mine.sid = result.sid;
        else mine.refused = true;
        writeLedger(after, files.ledger);
      }
      return result;
    } finally {
      placing = false;
    }
  };
  return {
    createCall,
    pressKeys: (callId, keys) => inner.pressKeys(callId, keys),
    playClip: (callId, clipId, clip, then) => inner.playClip(callId, clipId, clip, then),
    stopStream: (callId) => inner.stopStream(callId),
    dialBrowser: (callId, identity, dialId) => inner.dialBrowser(callId, identity, dialId),
    dialPhone: (callId, to, dialId) => inner.dialPhone(callId, to, dialId),
    dropUserLeg: (callId, dialId) => inner.dropUserLeg(callId, dialId),
    listenAgain: (callId) => inner.listenAgain(callId),
    waitAgain: (callId) => inner.waitAgain(callId),
    hangUp: (callId) => inner.hangUp(callId),
    // The voice agent's hand-off is a call update like any other: only placing a call is gated.
    ...(inner.connectAgent === undefined ? {} : { connectAgent: (callId: string, twiml: string) => inner.connectAgent!(callId, twiml) }),
  };
}
