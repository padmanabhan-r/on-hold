// The deployed server's Call_Records in DynamoDB (call-engine Req 10.8 to
// 10.11; tech.md: they move to DynamoDB at deploy). They run against a fake
// that keeps items the way DynamoDB's PutItem, GetItem and UpdateItem do for
// these requests. No network.
import {
  ConditionalCheckFailedException,
  GetItemCommand,
  PutItemCommand,
  UpdateItemCommand,
  type AttributeValue,
} from '@aws-sdk/client-dynamodb';
import { describe, expect, it } from 'vitest';
import type { CallRecord } from '../src/calls/state.ts';
import type { DynamoSend } from '../src/providers/dynamo-counters.ts';
import { DynamoCallRecords } from '../src/providers/dynamo-records.ts';

type Item = Record<string, AttributeValue>;

class FakeDynamo implements DynamoSend {
  readonly items = new Map<string, Item>();
  readonly sent: string[] = [];
  failNext = false;

  send = (async (command: unknown) => {
    expect((command as { input: { TableName?: string } }).input.TableName).toBe('on-hold-table');
    if (this.failNext) {
      this.failNext = false;
      throw new Error('ProvisionedThroughputExceededException');
    }
    if (command instanceof PutItemCommand) {
      this.sent.push('put');
      const item = command.input.Item ?? {};
      this.items.set(item.pk?.S ?? '', item);
      return {};
    }
    if (command instanceof GetItemCommand) {
      this.sent.push('get');
      expect(command.input.ConsistentRead).toBe(true);
      return { Item: this.items.get(command.input.Key?.pk?.S ?? '') };
    }
    if (command instanceof UpdateItemCommand) {
      this.sent.push('update');
      const pk = command.input.Key?.pk?.S ?? '';
      const item = this.items.get(pk);
      expect(command.input.ConditionExpression).toBe('attribute_exists(pk)');
      if (item === undefined) throw new ConditionalCheckFailedException({ message: 'The conditional request failed', $metadata: {} });
      expect(command.input.UpdateExpression).toBe('SET costLines = :c');
      const value = command.input.ExpressionAttributeValues?.[':c'];
      if (value !== undefined) this.items.set(pk, { ...item, costLines: value });
      return {};
    }
    throw new Error('unexpected command');
  }) as DynamoSend['send'];
}

const AT = Date.UTC(2026, 11, 1, 8, 0, 0);
const errors: unknown[] = [];
const onError = (error: unknown): void => {
  errors.push(error);
};

const record: CallRecord = {
  callId: 'call-1',
  anonId: 'a'.repeat(32),
  companyId: 'demo-helpline',
  goalLabel: 'billing',
  reason: 'I was charged twice for my electricity bill and need a refund',
  status: 'ended',
  holdSeconds: 36,
  transcript: [
    { speaker: 'menu', text: 'Thank you. Please hold for the refunds team.' },
    { speaker: 'agent', text: 'Hello, Refunds team. This is Morgan.' },
  ],
  summary: 'The assistant pressed 2, then 1, waited 36 seconds on hold, and Morgan answered.',
  costLines: [{ category: 'twilio_outbound', quantity: 3, unit: 'min', priceUsd: 0.042, estimate: true }],
  createdAtMs: AT,
  endedAtMs: AT + 183_000,
  retentionEndsMs: AT + 183_000 + 7 * 86_400_000,
};

describe('the Call_Records in DynamoDB', () => {
  it('keeps the record, and its transcript only until the Retention_Period ends, by TTL', async () => {
    const dynamo = new FakeDynamo();
    const records = new DynamoCallRecords(dynamo, 'on-hold-table', onError);
    records.write(record);
    await records.flush();
    const lines = dynamo.items.get('transcript#call-1');
    expect(lines?.ttl?.N).toBe(String(Math.ceil(record.retentionEndsMs / 1000)));
    expect(dynamo.items.get('call#call-1')?.ttl).toBeUndefined();
    expect(dynamo.items.get('call#call-1')?.lines).toBeUndefined();
    expect(await records.get('call-1', record.endedAtMs)).toEqual(record);
    // TTL deletes lazily, so a transcript past its ttl reads as gone; the record stays.
    expect(await records.get('call-1', record.retentionEndsMs + 1_000)).toEqual({ ...record, transcript: [] });
    expect(records.sweep()).toBe(0);
  });

  it('stores no phone number and no audio', async () => {
    const dynamo = new FakeDynamo();
    const records = new DynamoCallRecords(dynamo, 'on-hold-table', onError);
    records.write(record);
    await records.flush();
    // Every text the items hold (numbers such as times are stored as N, not text).
    const texts = [...dynamo.items.values()].flatMap((item) => Object.values(item).flatMap((v) => (v.S === undefined ? [] : [v.S])));
    for (const text of texts) expect(text).not.toMatch(/\+?\(?\d(?:[\s().-]*\d){7,}/);
    expect(Object.keys(dynamo.items.get('call#call-1') ?? {}).sort()).toEqual(
      ['anonId', 'callId', 'companyId', 'costLines', 'createdAtMs', 'endedAtMs', 'goalLabel', 'holdSeconds', 'pk', 'reason', 'retentionEndsMs', 'status', 'summary'].sort(),
    );
  });

  it("replaces the estimates with Twilio's prices once they come", async () => {
    const dynamo = new FakeDynamo();
    const records = new DynamoCallRecords(dynamo, 'on-hold-table', onError);
    records.write(record);
    const priced = [{ category: 'twilio_outbound', quantity: 3, unit: 'min', priceUsd: 0.042, estimate: false }];
    records.updateCostLines('call-1', priced);
    await records.flush();
    expect((await records.get('call-1', record.endedAtMs))?.costLines).toEqual(priced);
  });

  it('reports a write that fails instead of throwing into the call', async () => {
    const dynamo = new FakeDynamo();
    const records = new DynamoCallRecords(dynamo, 'on-hold-table', onError);
    errors.length = 0;
    records.updateCostLines('call-unknown', []);
    await records.flush();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(ConditionalCheckFailedException);
  });

  it('writes no transcript item for a call with no transcript lines', async () => {
    const dynamo = new FakeDynamo();
    const records = new DynamoCallRecords(dynamo, 'on-hold-table', onError);
    records.write({ ...record, callId: 'call-2', transcript: [] });
    await records.flush();
    expect(dynamo.items.has('transcript#call-2')).toBe(false);
    expect((await records.get('call-2', AT))?.transcript).toEqual([]);
  });
});
