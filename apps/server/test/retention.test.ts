// Transcript lines are deleted when the Retention_Period ends (call-engine
// Req 10.10; safety.md): in each Call_Record, and in the Real_Call_Run's event
// files. No keys, no network.
import { existsSync, mkdtempSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../src/calls/event-log.ts';
import { MemoryCallRecords } from '../src/calls/records.ts';
import { RETENTION_MS, type CallRecord } from '../src/calls/state.ts';
import { createLogger } from '../src/log.ts';

const record: CallRecord = {
  callId: 'call-1',
  anonId: 'anon-a',
  companyId: 'demo-helpline',
  goalLabel: 'refunds',
  reason: 'refund',
  status: 'ended',
  holdSeconds: 31,
  transcript: [{ speaker: 'agent', text: 'Hello, refunds team.' }],
  summary: 'Reached the refunds team.',
  costLines: [],
  createdAtMs: 0,
  endedAtMs: 100,
  retentionEndsMs: 100 + RETENTION_MS,
};

describe('Retention_Period', () => {
  it("deletes a Call_Record's transcript lines once it ends, and keeps the rest", () => {
    const records = new MemoryCallRecords();
    records.write(record);
    expect(records.sweep(100 + RETENTION_MS - 1)).toBe(0);
    expect(records.get('call-1')?.transcript).toHaveLength(1);
    expect(records.sweep(100 + RETENTION_MS)).toBe(1);
    expect(records.get('call-1')).toMatchObject({ transcript: [], summary: 'Reached the refunds team.', status: 'ended' });
  });

  it('deletes a run event file last written more than 7 days ago', () => {
    const dir = mkdtempSync(join(tmpdir(), 'on-hold-run-'));
    let now = Date.now();
    const events = new EventLog({ log: createLogger(() => undefined), now: () => now, runDir: dir });
    events.deliver('anon-a', { callId: 'call-1', at: now, seq: 0, type: 'on_hold' });
    const file = join(dir, 'events-call-1.jsonl');
    expect(existsSync(file)).toBe(true);
    const old = (now - RETENTION_MS - 1000) / 1000;
    utimesSync(file, old, old);
    now += 1;
    expect(events.sweepRunFiles()).toBe(1);
    expect(existsSync(file)).toBe(false);
  });
});
