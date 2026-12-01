// The Twilio side of a Live_Call (call-engine Req 5.6, 5.8, 6.1, 6.5, 12.7):
// the TwiML of the call's own leg, Send_Digits for the demo's saved route,
// the Menu_Store across a restart, the goal label's parsing, and the spend
// gate on create-call. No keys, no network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { engineUrls } from '../src/calls/http.ts';
import { planRoute } from '../src/calls/route.ts';
import { clipTwiml, dialTwiml, keysTwiml, listenTwiml } from '../src/calls/twiml.ts';
import { createLogger } from '../src/log.ts';
import { parseGoal } from '../src/providers/anthropic.ts';
import type { CallControl } from '../src/providers/ports.ts';
import { FileMenuStore } from '../src/providers/store.ts';
import type { CallApi } from '../src/providers/twilio.ts';
import { gatedCallControl } from '../src/real-call-run/gated-control.ts';
import { readLedger } from '../src/real-call-run/ledger.ts';
import { ASSISTANT, DEMO_NUMBER, savedDemoTree } from './support/engine-driver.ts';

const urls = engineUrls('https://engine.example.test');

describe("the Live_Call's TwiML", () => {
  it('opens a one-way stream of the inbound track named listen, with the call id, then waits', () => {
    const twiml = listenTwiml(urls, 'call-1');
    expect(twiml).toContain('<Start><Stream name="listen" url="wss://engine.example.test/twilio/media" track="inbound_track"');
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

describe('Send_Digits for a saved route', () => {
  it('pauses before each key from when its prompt was first heard, within 32 characters', () => {
    const now = Date.UTC(2026, 10, 30);
    const route = planRoute(savedDemoTree(now - 60_000), 'refunds', now);
    expect(route?.sendDigits).toBe('WWW2WWW1');
    expect(route?.prompts).toHaveLength(2);
  });

  it('trusts the demo route on every date to the end of judging, when it was confirmed the day before', () => {
    for (let day = Date.UTC(2026, 10, 30); day <= Date.UTC(2027, 0, 30); day += 86_400_000) {
      expect(planRoute(savedDemoTree(day - 86_400_000), 'refunds', day)?.sendDigits).toBe('WWW2WWW1');
    }
  });

  it('gives no route for an unknown goal or an empty tree', () => {
    const now = Date.UTC(2026, 10, 30);
    expect(planRoute(savedDemoTree(now), 'billing', now)).toBeNull();
    expect(planRoute(null, 'refunds', now)).toBeNull();
  });
});

describe('the Menu_Store', () => {
  it('keeps each tree across a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'on-hold-store-'));
    const tree = savedDemoTree(Date.UTC(2026, 10, 30));
    new FileMenuStore(dir).set('demo-helpline#anon-a', tree);
    const reloaded = new FileMenuStore(dir);
    expect(reloaded.get('demo-helpline#anon-a')).toEqual(tree);
    expect(reloaded.get('demo-helpline#anon-b')).toBeNull();
  });

  it('leaves out a file it cannot read, and says which', () => {
    const dir = mkdtempSync(join(tmpdir(), 'on-hold-store-'));
    writeFileSync(join(dir, 'broken.tree.json'), '{');
    expect(new FileMenuStore(dir).unreadable).toEqual(['broken.tree.json']);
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
  const request = { callId: 'c', to: DEMO_NUMBER, from: ASSISTANT, timeLimit: 240, sendDigits: null };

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

  it('places nothing once a call not yet priced would take the run past $1.00', async () => {
    const control = inner();
    const f = files(0);
    const unpriced: CallApi = { createCall: async () => '', fetchCall: async (sid) => ({ sid, status: 'in-progress', priceUsd: null, durationSeconds: 0 }) };
    const logs: string[] = [];
    const gated = gatedCallControl(control, { api: unpriced, log: createLogger((l) => logs.push(l)), now: () => 1, files: f });
    expect((await gated.createCall(request)).ok).toBe(true);
    // One call at its $0.57 worst case, plus this one at $0.57, is over $1.00.
    expect(await gated.createCall(request)).toEqual({ ok: false, code: null });
    expect(control.placed).toBe(1);
    expect(logs.some((l) => l.includes('no call placed'))).toBe(true);
  });
});
