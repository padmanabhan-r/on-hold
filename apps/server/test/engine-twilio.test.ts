// The Twilio side of a Live_Call (call-engine Req 5.6, 6.1, 6.5, 12.7): the
// TwiML of the call's own leg, the goal label's parsing, and the spend gate
// on create-call. No keys, no network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { engineUrls } from '../src/calls/http.ts';
import { clipTwiml, dialTwiml, keysTwiml, listenTwiml } from '../src/calls/twiml.ts';
import { createLogger } from '../src/log.ts';
import { parseGoal } from '../src/providers/anthropic.ts';
import type { CallControl } from '../src/providers/ports.ts';
import type { CallApi } from '../src/providers/twilio.ts';
import { gatedCallControl } from '../src/real-call-run/gated-control.ts';
import { readLedger } from '../src/real-call-run/ledger.ts';
import { RUN_CAP_USD, WORST_CASE_COST_USD } from '../src/real-call-run/spend-gate.ts';
import { ASSISTANT, DEMO_NUMBER } from './support/engine-driver.ts';

const urls = engineUrls('https://engine.example.test');

describe("the Live_Call's TwiML", () => {
  it('opens a one-way stream of the inbound track named listen, with the call id, then waits', () => {
    const twiml = listenTwiml(urls, 'call-1');
    expect(twiml).toContain('<Start><Stream name="listen" url="wss://engine.example.test/twilio/media" track="both_tracks"');
    expect(twiml).toContain('<Parameter name="callId" value="call-1"/>');
    // The wait outlasts a real call's 45-minute Call_Length_Cap; TimeLimit ends each call at its own cap.
    expect(twiml).toContain('<Pause length="2700"/>');
    expect(twiml).not.toContain('<Connect>');
  });

  it('presses keys with <Play digits> and goes on waiting', () => {
    expect(keysTwiml('2')).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Play digits="2"/><Pause length="2700"/></Response>');
    expect(() => keysTwiml('2; <Hangup/>')).toThrow();
  });

  it('plays a clip, then tells the engine it has finished', () => {
    expect(clipTwiml(urls, 'call-1', 7, 'https://engine.example.test/clips/a.mp3')).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Play>https://engine.example.test/clips/a.mp3</Play>' +
        '<Redirect method="POST">https://engine.example.test/twilio/calls/call-1/clip-done?clip=7</Redirect></Response>',
    );
  });

  it('rings the browser for 30 s with its status callbacks and the pre-bridge URL', () => {
    const twiml = dialTwiml(urls, 'call-1', 3, 'user_abc');
    expect(twiml).toContain('<Dial timeout="30" action="https://engine.example.test/twilio/calls/call-1/dial-done?dial=3" method="POST">');
    expect(twiml).toContain('statusCallbackEvent="initiated ringing answered completed"');
    expect(twiml).toContain('url="https://engine.example.test/twilio/calls/call-1/whisper?dial=3"');
    expect(twiml).toContain('>user_abc</Client>');
  });
});

describe("the Planning_Model's goal label", () => {
  it('reads the label from the JSON reply, and nothing else', () => {
    expect(parseGoal('{"goalLabel": "refunds"}')).toEqual({ purpose: 'goal', goalLabel: 'refunds' });
    expect(parseGoal('Sure! {"goalLabel":"billing"}')).toEqual({ purpose: 'goal', goalLabel: 'billing' });
    expect(parseGoal('refunds')).toBeNull();
    expect(parseGoal('{"goalLabel": 3}')).toBeNull();
  });
});

describe("the Real_Call_Run's spend gate on create-call", () => {
  function inner(): CallControl & { placed: number } {
    return {
      placed: 0,
      async createCall() {
        this.placed += 1;
        return { ok: true, sid: `CA${'3'.repeat(32)}` };
      },
      pressKeys: async () => undefined,
      playClip: async () => undefined,
      stopStream: async () => undefined,
      dialBrowser: async () => undefined,
      dropUserLeg: async () => false,
      listenAgain: async () => undefined,
      waitAgain: async () => undefined,
      dialPhone: async () => undefined,
      hangUp: async () => undefined,
    };
  }
  const priced = (price: number): CallApi => ({
    createCall: async () => '',
    fetchCall: async (sid) => ({ sid, status: 'completed', priceUsd: price, durationSeconds: 90 }),
  });
  const request = { callId: 'c', to: DEMO_NUMBER, from: ASSISTANT, timeLimit: 240 };

  function files(calls: number): { ledger: string; inbound: string } {
    const dir = mkdtempSync(join(tmpdir(), 'on-hold-run-'));
    const ledger = join(dir, 'ledger.json');
    const list = Array.from({ length: calls }, (_, i) => ({ id: `old-${i}`, script: 'call-demo', placedAtMs: i, sid: `CA${String(i).padStart(32, '0')}`, refused: true }));
    writeFileSync(ledger, JSON.stringify({ calls: list }));
    return { ledger, inbound: join(dir, 'inbound.jsonl') };
  }

  it('places the call inside the cap and writes it to the ledger with its SID', async () => {
    const control = inner();
    const f = files(0);
    const gated = gatedCallControl(control, { api: priced(0.05), log: createLogger(() => undefined), now: () => 1, files: f });
    expect(await gated.createCall(request)).toEqual({ ok: true, sid: `CA${'3'.repeat(32)}` });
    expect(control.placed).toBe(1);
    expect(readLedger(f.ledger).calls).toMatchObject([{ script: 'engine', sid: `CA${'3'.repeat(32)}`, refused: false }]);
  });

  it("passes the voice agent's hand-off through, gating only the placing of a call", async () => {
    const handed: string[] = [];
    const control = { ...inner(), connectAgent: async (callId: string) => { handed.push(callId); } };
    const gated = gatedCallControl(control, { api: { createCall: async () => '', fetchCall: async (sid) => ({ sid, status: 'completed', priceUsd: 0, durationSeconds: 0 }) }, log: createLogger(() => undefined), now: () => 1, files: files(0) });
    await gated.connectAgent?.('call-1', '<Response/>');
    expect(handed).toEqual(['call-1']);
  });

  it('places nothing once calls not yet priced would take the run past its cap', async () => {
    const control = inner();
    const f = files(0);
    const unpriced: CallApi = { createCall: async () => '', fetchCall: async (sid) => ({ sid, status: 'in-progress', priceUsd: null, durationSeconds: 0 }) };
    const logs: string[] = [];
    const gated = gatedCallControl(control, { api: unpriced, log: createLogger((l) => logs.push(l)), now: () => 1, files: f });
    // Each unpriced call counts at its worst case: as many as fit under the cap go out, the next would pass it.
    const fit = Math.floor(RUN_CAP_USD / WORST_CASE_COST_USD + 1e-9);
    for (let i = 0; i < fit; i += 1) expect((await gated.createCall(request)).ok).toBe(true);
    expect(await gated.createCall(request)).toEqual({ ok: false, code: null });
    expect(control.placed).toBe(fit);
    expect(logs.some((l) => l.includes('no call placed'))).toBe(true);
  });
});
