// Accounts in DynamoDB (task 15; tech.md: users move to DynamoDB at
// deploy). One table, partition key `pk`: `account#<id>` holds the record,
// and `phone#<number>` points to its account, so a number has one account.
// The phone item is written first with a condition that it doesn't exist, so
// two sign-ins with the same number at once still make one account.
// https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html
import { ConditionalCheckFailedException, GetItemCommand, PutItemCommand, UpdateItemCommand, type AttributeValue } from '@aws-sdk/client-dynamodb';
import { newAccountId, type Account, type AccountStore } from '../accounts/store.ts';
import type { JoinBy } from '../calls/state.ts';
import type { DynamoSend } from './dynamo-counters.ts';

function toAccount(item: Record<string, AttributeValue> | undefined): Account | null {
  if (item === undefined) return null;
  const accountId = item.accountId?.S;
  const phone = item.phone?.S;
  const joinBy = item.joinBy?.S;
  const createdAtMs = Number(item.createdAtMs?.N);
  if (accountId === undefined || phone === undefined || (joinBy !== 'phone' && joinBy !== 'browser') || !Number.isFinite(createdAtMs)) return null;
  return { accountId, phone, joinBy, createdAtMs };
}

export class DynamoAccountStore implements AccountStore {
  private readonly client: DynamoSend;
  private readonly table: string;

  constructor(client: DynamoSend, table: string) {
    this.client = client;
    this.table = table;
  }

  async byId(accountId: string): Promise<Account | null> {
    const out = await this.client.send(new GetItemCommand({ TableName: this.table, Key: { pk: { S: `account#${accountId}` } }, ConsistentRead: true }));
    return toAccount(out.Item);
  }

  async byPhone(phone: string): Promise<Account | null> {
    const out = await this.client.send(new GetItemCommand({ TableName: this.table, Key: { pk: { S: `phone#${phone}` } }, ConsistentRead: true }));
    const id = out.Item?.accountId?.S;
    return id === undefined ? null : this.byId(id);
  }

  async ensure(phone: string, nowMs: number): Promise<Account> {
    const known = await this.byPhone(phone);
    if (known !== null) return known;
    const account: Account = { accountId: newAccountId(), phone, joinBy: 'phone', createdAtMs: nowMs };
    try {
      await this.client.send(
        new PutItemCommand({
          TableName: this.table,
          Item: { pk: { S: `phone#${phone}` }, accountId: { S: account.accountId } },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
      const raced = await this.byPhone(phone);
      if (raced !== null) return raced;
      throw error;
    }
    await this.client.send(
      new PutItemCommand({
        TableName: this.table,
        Item: {
          pk: { S: `account#${account.accountId}` },
          accountId: { S: account.accountId },
          phone: { S: phone },
          joinBy: { S: account.joinBy },
          createdAtMs: { N: String(nowMs) },
        },
      }),
    );
    return account;
  }

  async setJoinBy(accountId: string, joinBy: JoinBy): Promise<Account | null> {
    try {
      const out = await this.client.send(
        new UpdateItemCommand({
          TableName: this.table,
          Key: { pk: { S: `account#${accountId}` } },
          UpdateExpression: 'SET joinBy = :j',
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeValues: { ':j': { S: joinBy } },
          ReturnValues: 'ALL_NEW',
        }),
      );
      return toAccount(out.Attributes);
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return null;
      throw error;
    }
  }
}
