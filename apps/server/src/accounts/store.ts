// Accounts (task 15; safety.md, "Personal data"): one per verified phone
// number. The full number lives only here, in the account record; logs,
// Call_Events and responses carry it masked. In memory until deploy
// (tech.md), DynamoDB after (providers/dynamo-accounts.ts).
import { randomBytes } from 'node:crypto';
import type { JoinBy } from '../calls/state.ts';

export interface Account {
  readonly accountId: string; // 128 random bits, hex; never derived from the number
  readonly phone: string; // E.164, verified with a code
  readonly joinBy: JoinBy; // how a real call rings the user; the phone by default
  readonly createdAtMs: number;
}

export interface AccountStore {
  byId(accountId: string): Promise<Account | null>;
  byPhone(phone: string): Promise<Account | null>;
  // The account for a verified number, made the first time.
  ensure(phone: string, nowMs: number): Promise<Account>;
  setJoinBy(accountId: string, joinBy: JoinBy): Promise<Account | null>;
}

export function newAccountId(): string {
  return randomBytes(16).toString('hex');
}

export class MemoryAccountStore implements AccountStore {
  private readonly accounts = new Map<string, Account>();
  private readonly phones = new Map<string, string>();

  byId(accountId: string): Promise<Account | null> {
    return Promise.resolve(this.accounts.get(accountId) ?? null);
  }

  byPhone(phone: string): Promise<Account | null> {
    const id = this.phones.get(phone);
    return Promise.resolve(id === undefined ? null : (this.accounts.get(id) ?? null));
  }

  async ensure(phone: string, nowMs: number): Promise<Account> {
    const known = await this.byPhone(phone);
    if (known !== null) return known;
    const account: Account = { accountId: newAccountId(), phone, joinBy: 'phone', createdAtMs: nowMs };
    this.accounts.set(account.accountId, account);
    this.phones.set(phone, account.accountId);
    return account;
  }

  setJoinBy(accountId: string, joinBy: JoinBy): Promise<Account | null> {
    const account = this.accounts.get(accountId);
    if (account === undefined) return Promise.resolve(null);
    const next = { ...account, joinBy };
    this.accounts.set(accountId, next);
    return Promise.resolve(next);
  }
}
