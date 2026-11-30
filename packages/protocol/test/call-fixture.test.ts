// The text half of the demo helpline Call_Fixture (call-engine Req 11.13): it
// matches the Demo_Company constants, keeps the measured timings in order,
// and holds no phone number.
import { sameText } from '@on-hold/menu-map';
import { describe, expect, it } from 'vitest';
import {
  DEMO_AGENT_GREETING,
  DEMO_BILLING_MENU,
  DEMO_COMPANY_ID,
  DEMO_FICTIONAL_LINE,
  DEMO_GOODBYE,
  DEMO_GREETING,
  DEMO_HELPLINE_CALL as call,
  DEMO_HOLD_MESSAGES,
  DEMO_MAIN_MENU,
  DEMO_QUEUE_INTRO,
  eventsWithin,
} from '../src/index.ts';

const CONSTANTS: Readonly<Record<string, string | undefined>> = {
  DEMO_FICTIONAL_LINE,
  DEMO_GREETING,
  'DEMO_MAIN_MENU.prompt': DEMO_MAIN_MENU.prompt,
  'DEMO_BILLING_MENU.prompt': DEMO_BILLING_MENU.prompt,
  DEMO_QUEUE_INTRO,
  'DEMO_HOLD_MESSAGES[0]': DEMO_HOLD_MESSAGES[0],
  DEMO_AGENT_GREETING,
  DEMO_GOODBYE,
};

const speech = call.lines.filter((line) => line.kind === 'speech');

describe('DEMO_HELPLINE_CALL', () => {
  it('is our own demo helpline', () => {
    expect(call.companyId).toBe(DEMO_COMPANY_ID);
  });

  it('heard every line the helpline plays on keys 2 then 1, in order', () => {
    expect(speech.map((line) => line.constant)).toEqual(Object.keys(CONSTANTS));
  });

  it('keeps each constant as it is, and the heard text matches it under the Text_Matcher', () => {
    for (const line of speech) {
      expect(line.text).toBe(CONSTANTS[line.constant ?? '']);
      expect(sameText(line.heard, line.text ?? ''), `${line.constant}: ${line.heard}`).toBe(true);
    }
  });

  it('keeps the heard number words beside the constants\' digits', () => {
    const menu = speech.find((line) => line.constant === 'DEMO_MAIN_MENU.prompt');
    expect(menu?.heard).toContain('press one');
    expect(menu?.text).toContain('press 1');
  });

  it('has lines, silences and keys in time order, inside the recording', () => {
    for (const list of [call.lines, call.silences, call.keys]) {
      const starts = list.map((item) => item.atMs);
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
    }
    for (const span of [...call.lines, ...call.silences]) {
      expect(span.atMs).toBeLessThan(span.endMs);
      expect(span.endMs).toBeLessThanOrEqual(call.durationMs);
    }
    for (const [a, b] of call.lines.slice(1).map((line, i) => [call.lines[i], line] as const)) {
      expect(b.atMs).toBeGreaterThanOrEqual(a?.endMs ?? 0);
    }
  });

  it('presses each key in the silence after its menu', () => {
    expect(call.keys.map((key) => [key.keys, key.menu])).toEqual([
      ['2', 'DEMO_MAIN_MENU'],
      ['1', 'DEMO_BILLING_MENU'],
    ]);
    for (const key of call.keys) {
      expect(call.silences.some((s) => s.atMs <= key.atMs && key.atMs < s.endMs)).toBe(true);
    }
  });

  it('reaches the agent within 75 s of answer, after a 30 to 45 s hold (Req 3.2, 3.4)', () => {
    const { agentGreetingAtMs, webhookBeforeRecordingMs, hold, announcementInHoldMs, silenceBeforeGoodbye } = call.timings;
    expect(agentGreetingAtMs + webhookBeforeRecordingMs).toBeLessThanOrEqual(75_000);
    expect(speech.find((line) => line.constant === 'DEMO_AGENT_GREETING')?.atMs).toBe(agentGreetingAtMs);
    expect(hold.endMs - hold.atMs).toBeGreaterThanOrEqual(30_000);
    expect(hold.endMs - hold.atMs).toBeLessThanOrEqual(45_000);
    const announcement = speech.find((line) => line.constant === 'DEMO_HOLD_MESSAGES[0]');
    expect(announcement?.atMs).toBe(hold.atMs + announcementInHoldMs);
    expect(call.silences).toContainEqual(silenceBeforeGoodbye);
    expect(speech.at(-1)?.atMs).toBeGreaterThanOrEqual(silenceBeforeGoodbye.endMs);
  });

  it('cuts each clip on a 20 ms frame without cutting a spoken line', () => {
    for (const clip of call.clips) {
      expect(clip.fromMs % 20, clip.name).toBe(0);
      expect(clip.toMs % 20, clip.name).toBe(0);
      expect(clip.toMs).toBeLessThanOrEqual(call.durationMs);
      expect(() => eventsWithin(call, clip.fromMs, clip.toMs)).not.toThrow();
    }
  });

  it('gives each clip the events its name says', () => {
    const events = (name: string) => {
      const clip = call.clips.find((c) => c.name === name);
      if (clip === undefined) throw new Error(`no clip ${name}`);
      return eventsWithin(call, clip.fromMs, clip.toMs);
    };
    expect(events('demo-hold-music-only').map((e) => [e.type, 'kind' in e ? e.kind : null])).toEqual([['heard', 'music']]);
    expect(events('demo-silence-before-goodbye').map((e) => e.type)).toEqual(['silence']);
    expect(
      events('demo-hold-announcement-over-music').flatMap((e) => (e.type === 'heard' ? [e.constant ?? e.kind] : [])),
    ).toEqual(['music', 'DEMO_HOLD_MESSAGES[0]', 'music']);
    expect(events('demo-agent-greeting').flatMap((e) => (e.type === 'heard' ? [e.constant] : []))).toEqual([
      'DEMO_AGENT_GREETING',
    ]);
    expect(events(call.name).filter((e) => e.type === 'key').map((e) => ('keys' in e ? e.keys : ''))).toEqual(['2', '1']);
  });

  it('refuses a window that cuts a spoken line', () => {
    expect(() => eventsWithin(call, 60_000, 74_000)).toThrow(/cuts the line/);
  });

  it('holds no phone-number-shaped text', () => {
    expect(call.recordedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const strings = (JSON.stringify({ ...call, recordedOn: '' }).match(/"(?:[^"\\]|\\.)*"/g) ?? []).filter((text) =>
      /\d[\d\s().-]{5,}\d/.test(text),
    );
    expect(strings).toEqual([]);
  });
});
