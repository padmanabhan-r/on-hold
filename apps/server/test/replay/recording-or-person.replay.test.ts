// The Recording_Or_Person_Check on the Fixture_Clips (call-engine Req 7.5 to
// 7.17, 11.9): the hold announcement is a `recording`, the hold music is
// never a `person`, and the agent's greeting is a `person` once step 4
// confirms it. Replayed through the real runner and engine, each hold clip
// after the queue line that puts the call on hold.
import { describe, expect, it } from 'vitest';
import { QUESTION_SILENCE_MS } from '../../src/calls/state.ts';
import { playable } from './support/fixture.ts';
import { replay } from './support/replay.ts';

describe('Recording_Or_Person_Check on the Fixture_Clips', () => {
  it('labels the hold announcement a recording, by a Recording_Phrase, with no model asked', async () => {
    const result = await replay(playable('demo-hold-announcement-over-music'));
    expect(result.events.map((e) => e.type)).toContain('on_hold');
    const lines = result.events.flatMap((e) => (e.type === 'transcript_line' ? [e] : []));
    const announcement = lines.find((l) => /stay on the line/i.test(l.text));
    expect(announcement?.speaker).toBe('menu');
    expect(result.asks.filter((a) => a.purpose === 'hold')).toEqual([]);
    expect(result.events.some((e) => e.type === 'person_detected')).toBe(false);
  });

  it('never labels the hold music a person, and asks no model about it', async () => {
    const result = await replay(playable('demo-hold-music-only'));
    expect(result.events.some((e) => e.type === 'person_detected')).toBe(false);
    expect(result.asks.filter((a) => a.purpose === 'hold')).toEqual([]);
  });

  it("labels the agent's greeting a person after its question and a second of silence, with no confirmation clip", async () => {
    const fixture = playable('demo-agent-greeting');
    const greeting = fixture.heard.find((h) => h.constant === 'DEMO_AGENT_GREETING');
    const result = await replay(fixture, { browser: 'join' });
    const at = result.events.findIndex((e) => e.type === 'person_detected');
    expect(at).toBeGreaterThan(-1);
    expect(result.eventTimes[at]).toBeGreaterThanOrEqual((greeting?.endMs ?? Infinity) + QUESTION_SILENCE_MS);
    expect(result.twilio.some((a) => a.kind === 'clip' && a.detail.startsWith('confirmation'))).toBe(false);
    expect(result.asks.filter((a) => a.purpose === 'hold')).toHaveLength(1);
  });
});
