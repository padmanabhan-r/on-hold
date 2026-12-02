// Replays every Call_Fixture from our own demo helpline through the real
// call runner and engine (call-engine Req 11.11, 11.12), and the Join_Window
// expiry (Req 11.10). No keys, no network; the clock is virtual.
import { DEMO_APOLOGY } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { fixtureNames, playable, WHOLE_CALL } from './support/fixture.ts';
import { replay, replayFailures } from './support/replay.ts';

describe('Replay_Runner', () => {
  for (const name of fixtureNames()) {
    it(`replays ${name} with the right keys and no missed or early person`, async () => {
      const result = await replay(playable(name));
      // Each failure names the fixture and the Segment.
      const failures = replayFailures(result);
      expect(failures, failures.join('; ')).toEqual([]);
    });
  }

  it('works the whole call: keys 2 then 1, the hold, the agent, the Notice, the join, and nothing heard after it', async () => {
    const started = performance.now();
    const result = await replay(playable(WHOLE_CALL));
    const wallMs = performance.now() - started;
    expect(result.twilio.filter((a) => a.kind === 'keys').map((a) => a.detail)).toEqual(['2', '1']);
    const types = result.events.map((e) => e.type);
    expect(types.filter((t) => t !== 'transcript_line')).toEqual([
      'call_started',
      'call_answered',
      'menu_heard',
      'key_pressed',
      // Each menu's name for the map comes from the Planning_Model after its key went out.
      'step_labelled',
      'menu_heard',
      'key_pressed',
      'step_labelled',
      'on_hold',
      'person_detected',
      'join_window_opened',
      'user_joined',
      'call_ended',
      'summary',
    ]);
    // The names: the first menu, then the one reached by "billing and refunds".
    expect(result.events.flatMap((e) => (e.type === 'step_labelled' ? [e.label] : []))).toEqual(['Main menu', 'Billing and refunds']);
    // The hold announcement is a recording, by its phrase or the model's evidence.
    const menuLines = result.events.flatMap((e) => (e.type === 'transcript_line' && e.speaker === 'menu' ? [e.text] : []));
    expect(menuLines.some((t) => /stay on the line/i.test(t))).toBe(true);
    // The Notice before the ring, the stream stopped before the join.
    const order = result.twilio.map((a) => (a.kind === 'clip' ? a.detail : a.kind));
    expect(order.indexOf('notice then listen')).toBeLessThan(order.indexOf('dial'));
    expect(order.indexOf('dial')).toBeLessThan(order.indexOf('stop'));
    expect(result.sttFramesAfterStop).toBe(0);
    // The first call saves its path: two menus, then a person labelled with the goal.
    const person = result.tree?.nodes.find((n) => n.kind === 'outcome' && n.outcome === 'person');
    expect(person?.kind === 'outcome' && person.labels).toEqual(['refunds']);
    // Far faster than the 93.6 s of audio.
    expect(wallMs).toBeLessThan(result.fixture.durationMs / 10);
  });

  it('sends nothing to STT for the silence while the agent listens', async () => {
    const result = await replay(playable('demo-silence-before-goodbye'));
    // Only the prelude's queue line is a Segment.
    expect(result.commits.map((c) => c.text)).toEqual(['Thank you. Please hold for the refunds team.']);
  });

  // Req 11.10
  it('plays the Apology and ends the call missed when nobody joins within the Join_Window', async () => {
    const result = await replay(playable(WHOLE_CALL), { browser: 'ignore', tailMs: 60_000 });
    const types = result.events.map((e) => e.type);
    expect(types).toContain('person_detected');
    expect(types).not.toContain('user_joined');
    const dial = result.twilio.find((a) => a.kind === 'dial');
    const apology = result.twilio.find((a) => a.kind === 'clip' && a.detail === 'apology then hang_up');
    expect(dial).toBeDefined();
    expect(apology).toBeDefined();
    // 30 s from the ring (300 ms after the dial), within one 200 ms clock tick.
    expect((apology?.atMs ?? 0) - (dial?.atMs ?? 0)).toBeGreaterThanOrEqual(30_300);
    expect((apology?.atMs ?? 0) - (dial?.atMs ?? 0)).toBeLessThanOrEqual(30_500);
    expect(result.events.find((e) => e.type === 'call_ended')).toMatchObject({ status: 'missed' });
    expect(result.events.some((e) => e.type === 'transcript_line' && e.speaker === 'assistant' && e.text === DEMO_APOLOGY)).toBe(true);
    expect(result.records[0]?.status).toBe('missed');
  });
});
