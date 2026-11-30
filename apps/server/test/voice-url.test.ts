// Pointing and restoring the Demo_Number's voice URL against a fake Twilio
// (call-engine Req 2.10–2.12). No network.
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NumberApi, NumberRecord } from '../src/providers/twilio.ts';
import { pointVoiceUrl, restoreVoiceUrl } from '../src/real-call-run/voice-url.ts';

// Numbers are built here, never written out.
const demo = `+1${'3'.repeat(3)}${'4'.repeat(3)}${'1'.repeat(4)}`;
const other = `+1${'3'.repeat(3)}${'4'.repeat(3)}${'1'.repeat(3)}9`;

class FakeNumbers implements NumberApi {
  writes: { sid: string; voiceUrl: string; voiceMethod: string }[] = [];
  queries: string[] = [];
  numbers: NumberRecord[];
  constructor(numbers: NumberRecord[]) {
    this.numbers = numbers;
  }
  async findByExactNumber(phoneNumber: string): Promise<NumberRecord[]> {
    this.queries.push(phoneNumber);
    // Like a loose filter: returns anything that starts the same way.
    return this.numbers.filter((n) => n.phoneNumber.startsWith(phoneNumber.slice(0, 8)));
  }
  async fetchBySid(sid: string): Promise<NumberRecord> {
    const found = this.numbers.find((n) => n.sid === sid);
    if (found === undefined) throw new Error('not found');
    return found;
  }
  async updateVoiceUrl(sid: string, voiceUrl: string, voiceMethod: string): Promise<void> {
    this.writes.push({ sid, voiceUrl, voiceMethod });
    this.numbers = this.numbers.map((n) => (n.sid === sid ? { ...n, voiceUrl, voiceMethod } : n));
  }
}

const stateFile = (): string => join(mkdtempSync(join(tmpdir(), 'on-hold-run-')), 'voice-url.json');
const record = (sid: string, phoneNumber: string, voiceUrl: string): NumberRecord => ({ sid, phoneNumber, voiceUrl, voiceMethod: 'POST' });

describe('voice URL', () => {
  it('writes nothing and names the variable, not its value, when no number matches exactly', async () => {
    const api = new FakeNumbers([record('PN1', other, 'https://other.example.test/voice')]);
    const file = stateFile();
    const attempt = pointVoiceUrl(api, { demoNumber: demo, publicBaseUrl: 'https://tunnel.example.test', stateFile: file });
    await expect(attempt).rejects.toThrow(/DEMO_HELPLINE_PHONE_NUMBER; nothing was changed/);
    await attempt.catch((error: Error) => expect(error.message).not.toContain(demo.slice(2)));
    expect(api.writes).toEqual([]);
    expect(existsSync(file)).toBe(false);
    expect(api.queries).toEqual([demo]);
  });

  it('refuses when the number re-read before the write is no longer the demo number', async () => {
    const api = new FakeNumbers([record('PN1', demo, 'https://old.example.test/voice')]);
    api.fetchBySid = async () => record('PN1', other, '');
    await expect(pointVoiceUrl(api, { demoNumber: demo, publicBaseUrl: 'https://t.example.test', stateFile: stateFile() })).rejects.toThrow(
      /re-read before the write/,
    );
    expect(api.writes).toEqual([]);
  });

  it('points only the demo number, keeps the first value, and restores it', async () => {
    const api = new FakeNumbers([record('PN1', demo, 'https://old.example.test/voice'), record('PN2', other, 'https://keep.example.test')]);
    const file = stateFile();
    await pointVoiceUrl(api, { demoNumber: demo, publicBaseUrl: 'https://one.example.test', stateFile: file });
    await pointVoiceUrl(api, { demoNumber: demo, publicBaseUrl: 'https://two.example.test', stateFile: file });
    expect(api.writes.map((w) => [w.sid, w.voiceUrl])).toEqual([
      ['PN1', 'https://one.example.test/demo/voice'],
      ['PN1', 'https://two.example.test/demo/voice'],
    ]);
    const restored = await restoreVoiceUrl(api, { demoNumber: demo, stateFile: file });
    expect(restored.restoredVoiceUrl).toBe('https://old.example.test/voice');
    expect(api.numbers).toEqual([record('PN1', demo, 'https://old.example.test/voice'), record('PN2', other, 'https://keep.example.test')]);
    expect(existsSync(file)).toBe(false);
  });

  it('restores nothing when there is no saved value', async () => {
    const api = new FakeNumbers([record('PN1', demo, 'https://old.example.test/voice')]);
    await expect(restoreVoiceUrl(api, { demoNumber: demo, stateFile: stateFile() })).rejects.toThrow(/nothing was changed/);
    expect(api.writes).toEqual([]);
  });
});
