// The Cap counters in DynamoDB (tech.md: counters move to DynamoDB at
// deploy). One table, partition key `pk` (string), the count in `v` and the
// expiry in `ttl` (epoch seconds, the table's TTL attribute). An add is one
// atomic UpdateItem with ADD, so two tasks or two requests never lose a
// count. DynamoDB deletes expired items lazily, so a read checks `ttl` too.
// https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_UpdateItem.html
// https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html
import { GetItemCommand, PutItemCommand, UpdateItemCommand, type DynamoDBClient } from '@aws-sdk/client-dynamodb';
import type { CounterStore } from '../limits/counters.ts';

export type DynamoSend = Pick<DynamoDBClient, 'send'>;

const seconds = (ms: number): string => String(Math.ceil(ms / 1000));

export class DynamoCounterStore implements CounterStore {
  private readonly client: DynamoSend;
  private readonly table: string;
  private readonly now: () => number;

  constructor(client: DynamoSend, table: string, now: () => number) {
    this.client = client;
    this.table = table;
    this.now = now;
  }

  async add(key: string, by: number, expiresAtMs: number): Promise<number> {
    const out = await this.client.send(
      new UpdateItemCommand({
        TableName: this.table,
        Key: { pk: { S: key } },
        UpdateExpression: 'ADD #v :by SET #ttl = :ttl',
        ExpressionAttributeNames: { '#v': 'v', '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':by': { N: String(by) }, ':ttl': { N: seconds(expiresAtMs) } },
        ReturnValues: 'UPDATED_NEW',
      }),
    );
    return Number(out.Attributes?.v?.N ?? '0');
  }

  async get(key: string): Promise<number> {
    const out = await this.client.send(new GetItemCommand({ TableName: this.table, Key: { pk: { S: key } }, ConsistentRead: true }));
    const ttl = Number(out.Item?.ttl?.N ?? '0');
    if (out.Item === undefined || ttl * 1000 <= this.now()) return 0;
    return Number(out.Item.v?.N ?? '0');
  }

  async set(key: string, value: number, expiresAtMs: number): Promise<void> {
    await this.client.send(
      new PutItemCommand({ TableName: this.table, Item: { pk: { S: key }, v: { N: String(value) }, ttl: { N: seconds(expiresAtMs) } } }),
    );
  }
}
