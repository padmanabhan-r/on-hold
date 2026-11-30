// The hand-run demo call's own leg (task 3): its TwiML starts the stream
// before any key, presses the keys with <Play digits> while each menu's
// Gather is open, and its create-call request carries no SendDigits. Also the
// WAV wrapper and the transcript lines.
import { describe, expect, it } from 'vitest';
import { MENU_GATHER_TIMEOUT_S } from '../src/demo-helpline/twiml.ts';
import {
  demoKeyPlan,
  END_MARGIN_S,
  recorderCallParams,
  recorderTwiml,
  transcriptLines,
  ulawToWav,
} from '../src/real-call-run/demo-call.ts';

// The stored clips' lengths in seconds, from clips/manifest.json.
const CLIPS = { fictional: 4.97, greeting: 5.71, menuMain: 10.59, menuBilling: 11.15, hold: 31 };
const TIME_LIMIT_S = 240;
const STREAM_URL = 'wss://example.test/recorder/stream';

// The verbs inside <Response>, in order, each as its name and attributes.
function verbs(twiml: string): { name: string; attrs: string }[] {
  const body = /<Response>(.*)<\/Response>/s.exec(twiml)?.[1] ?? '';
  const top = body.replace(/<Start>.*?<\/Start>/gs, '<Start/>');
  return [...top.matchAll(/<(\w+)([^>]*?)\/?>/g)].map((m) => ({ name: m[1] ?? '', attrs: m[2] ?? '' }));
}

// Seconds of waiting before each <Play digits>, from the <Pause>s and the
// `w` (0.5 s) in front of each key.
function keyTimes(twiml: string): { key: string; at: number }[] {
  let at = 0;
  const keys: { key: string; at: number }[] = [];
  for (const verb of verbs(twiml)) {
    if (verb.name === 'Pause') at += Number(/length="(\d+)"/.exec(verb.attrs)?.[1]);
    const digits = /digits="([^"]*)"/.exec(verb.attrs)?.[1];
    if (verb.name === 'Play' && digits !== undefined) {
      for (const ch of digits) {
        if (ch === 'w') at += 0.5;
        else if (ch === 'W') at += 1;
        else keys.push({ key: ch, at });
      }
    }
  }
  return keys;
}

describe('demo call recorder', () => {
  const plan = demoKeyPlan(CLIPS, TIME_LIMIT_S);
  const twiml = recorderTwiml(STREAM_URL, plan);

  it('starts the one-way inbound stream before any key', () => {
    const order = verbs(twiml);
    expect(order[0]?.name).toBe('Start');
    expect(twiml).toContain(`<Stream url="${STREAM_URL}" track="inbound_track">`);
    const firstKey = order.findIndex((v) => v.name === 'Play' && v.attrs.includes('digits='));
    expect(firstKey).toBeGreaterThan(0);
  });

  it('sends no SendDigits', () => {
    const params = recorderCallParams({ to: 'demo', from: 'assistant', streamUrl: STREAM_URL, plan, timeLimitS: TIME_LIMIT_S });
    expect('sendDigits' in params).toBe(false);
    expect(params.timeLimitSeconds).toBe(240);
    expect(params.twiml).toBe(twiml);
    expect(twiml.toLowerCase()).not.toContain('senddigits');
  });

  it('presses 2 then 1 just after each prompt ends, while its Gather is open', () => {
    expect(plan.keys.map((k) => [k.key, k.atSeconds])).toEqual([
      ['2', 23],
      ['1', 35.5],
    ]);
    for (const k of plan.keys) {
      expect(k.atSeconds).toBeGreaterThan(k.promptEndsAtSeconds);
      expect(k.atSeconds).toBeLessThan(k.promptEndsAtSeconds + MENU_GATHER_TIMEOUT_S);
    }
    expect(keyTimes(twiml)).toEqual([
      { key: '2', at: 23 },
      { key: '1', at: 35.5 },
    ]);
    expect(twiml).toContain('<Pause length="23"/><Play digits="2"/><Pause length="12"/><Play digits="w1"/>');
  });

  it('expects the agent greeting inside the 75 s limit (an estimate from proof call 1)', () => {
    // Key 1 at 35.5 s, plus 38.7 s measured, less 3.04 s cut from the hold and
    // 0.78 - 0.3 s for the Redirect no longer made.
    expect(plan.expectedAgentAtSeconds).toBeCloseTo(70.68, 2);
    expect(plan.expectedAgentAtSeconds).toBeLessThan(75);
    expect(demoKeyPlan({ ...CLIPS, hold: 34.04 }, TIME_LIMIT_S).expectedAgentAtSeconds).toBeCloseTo(35.5 + 38.7 - 0.48, 2);
  });

  it('then waits for the hold and the agent, ending inside TimeLimit', () => {
    const last = verbs(twiml).at(-1);
    expect(last).toEqual({ name: 'Pause', attrs: ' length="199"' });
    expect(plan.endsAtSeconds).toBe(234.5);
    expect(plan.endsAtSeconds).toBeLessThanOrEqual(TIME_LIMIT_S - END_MARGIN_S);
  });
});

describe('demo call helpers', () => {
  it('wraps μ-law in a WAV header', () => {
    const wav = ulawToWav(new Uint8Array(8000));
    expect(wav.length).toBe(8044);
    expect(Buffer.from(wav.subarray(0, 4)).toString('ascii')).toBe('RIFF');
    expect(Buffer.from(wav).readUInt16LE(20)).toBe(7);
  });

  const w = (text: string, start: number, end: number, type = 'word') => ({ text, type, start, end });

  it('splits transcript words into timed lines at pauses and sounds', () => {
    const lines = transcriptLines([
      w('Thank', 0.5, 0.8),
      w(' ', 0.8, 0.85, 'spacing'),
      w('you.', 0.85, 1.2),
      w('(music)', 3, 20, 'audio_event'),
      w('Hello', 21, 21.4),
    ]);
    expect(lines).toEqual([
      { atSeconds: 0.5, text: 'Thank you.' },
      { atSeconds: 3, text: '(music)' },
      { atSeconds: 21, text: 'Hello' },
    ]);
  });

  it('starts a new line for the words right after a bracketed sound', () => {
    // As on proof call 1: the greeting began 0.08 s after the music tag ended.
    const lines = transcriptLines([
      w('[soft piano music]', 21.56, 38.62, 'audio_event'),
      w('Hello,', 38.7, 38.96),
      w(' ', 38.96, 39.16, 'spacing'),
      w('refunds', 39.16, 39.56),
    ]);
    expect(lines).toEqual([
      { atSeconds: 21.56, text: '[soft piano music]' },
      { atSeconds: 38.7, text: 'Hello, refunds' },
    ]);
  });
});
