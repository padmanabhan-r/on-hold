// Call_Records in DynamoDB (call-engine Req 10.8 to 10.11; tech.md: records
// move to DynamoDB at deploy). Two items per call in CALLS_TABLE, partition
// key `pk`:
// - `call#<callId>` holds the record without its transcript: company,
//   Goal_Label, reason, status, hold seconds, summary and Cost_Lines. No
//   phone number and no audio.
// - `transcript#<callId>` holds the transcript lines and `ttl`, the end of the
//   Retention_Period in epoch seconds: the table's TTL deletes it then
//   (safety.md), so the server runs no sweep. DynamoDB deletes expired items
//   lazily, so a read treats a transcript past its `ttl` as gone.
// The engine writes a record once, when the call ends; Twilio's prices
// replace its estimated Cost_Lines later. Writes for one call land in order,
// and one that fails is reported, never thrown into the call.
// https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html
import { GetItemCommand, PutItemCommand, UpdateItemCommand, type AttributeValue } from '@aws-sdk/client-dynamodb';
import type { FinalCallStatus } from '@on-hold/protocol';
import type { StoredCallRecords } from '../calls/records.ts';
import type { CallRecord, CostLine, TranscriptLine } from '../calls/state.ts';
import type { DynamoSend } from './dynamo-counters.ts';

const recordKey = (callId: string): Record<string, AttributeValue> => ({ pk: { S: `call#${callId}` } });
const transcriptKey = (callId: string): Record<string, AttributeValue> => ({ pk: { S: `transcript#${callId}` } });

export class DynamoCallRecords implements StoredCallRecords {
  private readonly client: DynamoSend;
  private readonly table: string;
  private readonly onWriteError: (error: unknown) => void;
  private readonly writes = new Map<string, Promise<void>>();

  constructor(client: DynamoSend, table: string, onWriteError: (error: unknown) => void) {
    this.client = client;
    this.table = table;
    this.onWriteError = onWriteError;
  }

  write(record: CallRecord): void {
    this.enqueue(record.callId, async () => {
      if (record.transcript.length > 0) {
        await this.client.send(
          new PutItemCommand({
            TableName: this.table,
            Item: {
              ...transcriptKey(record.callId),
              lines: { S: JSON.stringify(record.transcript) },
              ttl: { N: String(Math.ceil(record.retentionEndsMs / 1000)) },
            },
          }),
        );
      }
      await this.client.send(
        new PutItemCommand({
          TableName: this.table,
          Item: {
            ...recordKey(record.callId),
            callId: { S: record.callId },
            anonId: { S: record.anonId },
            companyId: { S: record.companyId },
            goalLabel: { S: record.goalLabel },
            reason: { S: record.reason },
            status: { S: record.status },
            holdSeconds: { N: String(record.holdSeconds) },
            summary: { S: record.summary },
            costLines: { S: JSON.stringify(record.costLines) },
            createdAtMs: { N: String(record.createdAtMs) },
            endedAtMs: { N: String(record.endedAtMs) },
            retentionEndsMs: { N: String(record.retentionEndsMs) },
          },
        }),
      );
    });
  }

  updateCostLines(callId: string, costLines: readonly CostLine[]): void {
    this.enqueue(callId, async () => {
      await this.client.send(
        new UpdateItemCommand({
          TableName: this.table,
          Key: recordKey(callId),
          UpdateExpression: 'SET costLines = :c',
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeValues: { ':c': { S: JSON.stringify(costLines) } },
        }),
      );
    });
  }

  // DynamoDB's TTL deletes transcripts at the end of their Retention_Period.
  sweep(): number {
    return 0;
  }

  // One record as stored, with no transcript lines once its Retention_Period has ended.
  async get(callId: string, nowMs: number): Promise<CallRecord | undefined> {
    const out = await this.client.send(new GetItemCommand({ TableName: this.table, Key: recordKey(callId), ConsistentRead: true }));
    const item = out.Item;
    if (item === undefined) return undefined;
    const lines = await this.client.send(new GetItemCommand({ TableName: this.table, Key: transcriptKey(callId), ConsistentRead: true }));
    const ttlS = Number(lines.Item?.ttl?.N ?? '0');
    const transcript = lines.Item?.lines?.S !== undefined && ttlS * 1000 > nowMs ? (JSON.parse(lines.Item.lines.S) as TranscriptLine[]) : [];
    return {
      callId: item.callId?.S ?? callId,
      anonId: item.anonId?.S ?? '',
      companyId: item.companyId?.S ?? '',
      goalLabel: item.goalLabel?.S ?? '',
      reason: item.reason?.S ?? '',
      status: (item.status?.S ?? 'ended') as FinalCallStatus,
      holdSeconds: Number(item.holdSeconds?.N ?? '0'),
      transcript,
      summary: item.summary?.S ?? '',
      costLines: JSON.parse(item.costLines?.S ?? '[]') as CostLine[],
      createdAtMs: Number(item.createdAtMs?.N ?? '0'),
      endedAtMs: Number(item.endedAtMs?.N ?? '0'),
      retentionEndsMs: Number(item.retentionEndsMs?.N ?? '0'),
    };
  }

  async flush(): Promise<void> {
    await Promise.all([...this.writes.values()]);
  }

  private enqueue(callId: string, run: () => Promise<void>): void {
    const previous = this.writes.get(callId) ?? Promise.resolve();
    const next = previous.then(run).then(
      () => undefined,
      (error: unknown) => this.onWriteError(error),
    );
    this.writes.set(callId, next);
    void next.then(() => {
      if (this.writes.get(callId) === next) this.writes.delete(callId);
    });
  }
}
