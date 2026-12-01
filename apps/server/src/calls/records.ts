// Call_Records on a laptop (call-engine Req 10.8, 10.10; tech.md): held in
// memory, no phone number and no audio. Each record's transcript lines are
// deleted when its Retention_Period (7 days) ends; a sweep runs every hour.
// The deployed server keeps them in DynamoDB, where TTL deletes the
// transcript lines instead (dynamo-records.ts; safety.md).
import type { CallRecords } from '../providers/ports.ts';
import type { CallRecord, CostLine } from './state.ts';

// What the server does with its Call_Records, wherever they are kept.
export interface StoredCallRecords extends CallRecords {
  // Twilio's billed prices in place of the estimates (Req 10.9; pricing.ts).
  updateCostLines(callId: string, costLines: readonly CostLine[]): void;
  // Deletes transcript lines whose Retention_Period has ended; the count deleted.
  sweep(nowMs: number): number;
  // Resolves once every write started so far has landed (before the server stops).
  flush(): Promise<void>;
}

export class MemoryCallRecords implements StoredCallRecords {
  private readonly records = new Map<string, CallRecord>();

  write(record: CallRecord): void {
    this.records.set(record.callId, record);
  }

  // Twilio's billed prices in place of the estimates (Req 10.9; pricing.ts).
  updateCostLines(callId: string, costLines: readonly CostLine[]): void {
    const record = this.records.get(callId);
    if (record !== undefined) this.records.set(callId, { ...record, costLines });
  }

  get(callId: string): CallRecord | undefined {
    return this.records.get(callId);
  }

  // Deletes the transcript lines of every record whose Retention_Period has ended.
  sweep(nowMs: number): number {
    let swept = 0;
    for (const [callId, record] of this.records) {
      if (record.retentionEndsMs <= nowMs && record.transcript.length > 0) {
        this.records.set(callId, { ...record, transcript: [] });
        swept += 1;
      }
    }
    return swept;
  }

  flush(): Promise<void> {
    return Promise.resolve();
  }
}
