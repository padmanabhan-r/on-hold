// The deployed server's menu trees and Call_Records in DynamoDB (call-engine
// Req 9.1, 10.8 to 10.11; tech.md: they move to DynamoDB at deploy), so a
// redeploy keeps every saved menu. They run against a fake that keeps items
// the way DynamoDB's PutItem, GetItem, UpdateItem and a paged Scan do for
// these requests. No network.
import {
  ConditionalCheckFailedException,
  GetItemCommand,
  PutItemCommand,
  ScanCommand,
  UpdateItemCommand,
  type AttributeValue,
} from '@aws-sdk/client-dynamodb';
import { DEMO_MAIN_MENU } from '@on-hold/protocol';
import { serializeTree, type CallPath } from '@on-hold/menu-map';
import { describe, expect, it } from 'vitest';
import type { CallRecord } from '../src/calls/state.ts';
import type { DynamoSend } from '../src/providers/dynamo-counters.ts';
import { DynamoMenuStore } from '../src/providers/dynamo-menus.ts';
import { DynamoCallRecords } from '../src/providers/dynamo-records.ts';
import { savedDemoTree } from './support/engine-driver.ts';

type Item = Record<string, AttributeValue>;

class FakeDynamo implements DynamoSend {
  readonly items = new Map<string, Item>();
  readonly sent: string[] = [];
  // Scan returns this many items a page, as DynamoDB pages a large table.
  pageSize = 2;
  // Each PutItem waits this long, longest first, to show writes stay in order.
  putDelays: number[] = [];
  failNext = false;

  send = (async (command: unknown) => {
    expect((command as { input: { TableName?: string } }).input.TableName).toBe('on-hold-table');
    if (this.failNext) {
      this.failNext = false;
      throw new Error('ProvisionedThroughputExceededException');
    }
    if (command instanceof PutItemCommand) {
      this.sent.push('put');
      const delay = this.putDelays.shift() ?? 0;
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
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
    if (command instanceof ScanCommand) {
      this.sent.push('scan');
      const all = [...this.items.values()].sort((a, b) => (a.pk?.S ?? '').localeCompare(b.pk?.S ?? ''));
      const after = command.input.ExclusiveStartKey?.pk?.S;
      const from = after === undefined ? 0 : all.findIndex((i) => i.pk?.S === after) + 1;
      const page = all.slice(from, from + this.pageSize);
      const last = page.at(-1);
      return { Items: page, ...(from + this.pageSize < all.length && last !== undefined ? { LastEvaluatedKey: { pk: last.pk } } : {}) };
    }
    throw new Error('unexpected command');
  }) as DynamoSend['send'];
}

const AT = Date.UTC(2026, 11, 1, 8, 0, 0);
const errors: unknown[] = [];
const onError = (error: unknown): void => {
  errors.push(error);
};

describe('the menu trees in DynamoDB', () => {
  it('keeps every tree across a redeploy, read page by page', async () => {
    const dynamo = new FakeDynamo();
    const first = await DynamoMenuStore.load(dynamo, 'on-hold-table', onError);
    const trees = ['anon-a', 'anon-b', 'anon-c', 'anon-d', 'anon-e'].map((anon, i) => [`demo-helpline#${anon}`, savedDemoTree(AT + i * 60_000)] as const);
    for (const [key, tree] of trees) first.set(key, tree);
    await first.flush();
    // A new task, after a redeploy: nothing in memory, the table has 5 items over 3 pages.
    const second = await DynamoMenuStore.load(dynamo, 'on-hold-table', onError);
    for (const [key, tree] of trees) expect(second.get(key)).toEqual(tree);
    expect(second.get('demo-helpline#anon-z')).toBeNull();
    expect(dynamo.sent.filter((c) => c === 'scan')).toHaveLength(1 + 3);
    expect(second.unreadable).toEqual([]);
  });

  it("merges a call's path into the key's tree, starting from an empty tree, and saves it", async () => {
    const dynamo = new FakeDynamo();
    const store = await DynamoMenuStore.load(dynamo, 'on-hold-table', onError);
    const path: CallPath = {
      companyId: 'demo-helpline',
      steps: [{ action: { kind: 'connect' }, at: AT, heard: { kind: 'prompt', text: DEMO_MAIN_MENU.prompt, heardAt: AT + 1_000, confidence: 0.9, goalLabels: [] } }],
    };
    const merged = store.merge('demo-helpline#anon-a', path);
    expect(merged.ok).toBe(true);
    await store.flush();
    const saved = dynamo.items.get('demo-helpline#anon-a')?.tree?.S;
    expect(saved).toBe(merged.ok ? serializeTree(merged.value) : 'no tree');
  });

  it('writes the changes to one tree in order, even when the first write is slow', async () => {
    const dynamo = new FakeDynamo();
    const store = await DynamoMenuStore.load(dynamo, 'on-hold-table', onError);
    const older = savedDemoTree(AT);
    const newer = savedDemoTree(AT + 86_400_000);
    dynamo.putDelays = [40, 0];
    store.set('demo-helpline#anon-a', older);
    store.set('demo-helpline#anon-a', newer);
    await store.flush();
    expect(dynamo.items.get('demo-helpline#anon-a')?.tree?.S).toBe(serializeTree(newer));
  });

  it('leaves out a stored tree it cannot read, and names its key', async () => {
    const dynamo = new FakeDynamo();
    dynamo.items.set('demo-helpline#broken', { pk: { S: 'demo-helpline#broken' }, tree: { S: '{' } });
    dynamo.items.set('demo-helpline#ok', { pk: { S: 'demo-helpline#ok' }, tree: { S: serializeTree(savedDemoTree(AT)) } });
    const store = await DynamoMenuStore.load(dynamo, 'on-hold-table', onError);
    expect(store.unreadable).toEqual(['demo-helpline#broken']);
    expect(store.get('demo-helpline#ok')).toEqual(savedDemoTree(AT));
  });

  it('reports a write that fails and keeps the tree in memory', async () => {
    const dynamo = new FakeDynamo();
    const store = await DynamoMenuStore.load(dynamo, 'on-hold-table', onError);
    errors.length = 0;
    dynamo.failNext = true;
    store.set('demo-helpline#anon-a', savedDemoTree(AT));
    await store.flush();
    expect(errors).toHaveLength(1);
    expect(store.get('demo-helpline#anon-a')).toEqual(savedDemoTree(AT));
  });

  it('refuses to start when the table cannot be read', async () => {
    const dynamo = new FakeDynamo();
    dynamo.failNext = true;
    await expect(DynamoMenuStore.load(dynamo, 'on-hold-table', onError)).rejects.toThrow();
  });
});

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
