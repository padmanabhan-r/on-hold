// Sign-up and sign-in with a phone number confirmed by a one-time code
// (task 15; product.md). No passwords: Twilio Verify sends the code by SMS,
// and a signed session cookie keeps the user signed in. Real helplines need
// an account; the demo needs none.
// - The owner's account (OWNER_PHONE_NUMBER) is exempt from the free-call cap, for testing.
// - The reviewer's account (REVIEWER_PHONE_NUMBER with REVIEWER_CODE, for the
//   Google Play review) skips Twilio Verify and may place demo calls only.
// The full number stays in the account record; what leaves here is masked.
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Logger } from '../log.ts';
import { checkDialNumber, isTollFree } from '../calls/dial-rules.ts';
import type { JoinBy } from '../calls/state.ts';
import type { VerifyService } from '../providers/twilio-verify.ts';
import { readSession, sessionValue } from './session.ts';
import type { Account, AccountStore } from './store.ts';

export type PhoneProblem = 'not_a_number' | 'unsupported_country';

// Masked_Number: every digit but the last two replaced by `*`.
export function maskPhone(phone: string): string {
  return phone.replace(/\d(?=\d{2})/g, '*');
}

function e164(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > 32 || !/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

// The number a user signs up with: a US or Canadian number that can take a
// text (not toll-free, and passing the dial rules), or an Indian mobile,
// since the user's phone is rung from the Assistant_Line (tech.md).
export function readSignUpPhone(text: string): { readonly ok: true; readonly phone: string } | { readonly ok: false; readonly problem: PhoneProblem } {
  const phone = e164(text);
  if (phone === null) return { ok: false, problem: 'not_a_number' };
  if (phone.startsWith('+1')) {
    if (!/^\+1[2-9]\d{2}[2-9]\d{6}$/.test(phone)) return { ok: false, problem: 'not_a_number' };
    if (!checkDialNumber(phone).ok || isTollFree(phone)) return { ok: false, problem: checkDialNumber(phone).ok ? 'not_a_number' : 'unsupported_country' };
    return { ok: true, phone };
  }
  if (/^\+91[6-9]\d{9}$/.test(phone)) return { ok: true, phone };
  return { ok: false, problem: /^\+\d{8,15}$/.test(phone) ? 'unsupported_country' : 'not_a_number' };
}

export interface AccountsConfig {
  readonly secret: string; // SESSION_SECRET
  readonly verify: VerifyService | null; // null: only the reviewer can sign in
  readonly reviewer: { readonly phone: string; readonly code: string } | null;
  readonly ownerPhone: string | null;
}

export interface AccountView {
  readonly phone: string; // masked
  readonly joinBy: JoinBy;
  readonly reviewer: boolean;
}

const CACHE_MAX = 10_000;

function sameCode(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export class Accounts {
  private readonly store: AccountStore;
  private readonly config: AccountsConfig;
  private readonly now: () => number;
  private readonly log: Logger;
  // Verified numbers of accounts seen lately, for the engine's phone ring,
  // which looks a number up at the moment it rings (EngineContext.verifiedNumber).
  private readonly numbers = new Map<string, string>();

  constructor(store: AccountStore, config: AccountsConfig, now: () => number, log: Logger) {
    this.store = store;
    this.config = config;
    this.now = now;
    this.log = log;
  }

  private remember(account: Account): Account {
    this.numbers.delete(account.accountId);
    this.numbers.set(account.accountId, account.phone);
    if (this.numbers.size > CACHE_MAX) this.numbers.delete(this.numbers.keys().next().value ?? '');
    return account;
  }

  private isReviewerPhone(phone: string | null): boolean {
    return phone !== null && this.config.reviewer !== null && phone === this.config.reviewer.phone;
  }

  // Sends a code by SMS. The reviewer's number gets none: their code is fixed.
  async sendCode(text: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: PhoneProblem | 'refused' | 'unavailable' }> {
    if (this.isReviewerPhone(e164(text))) return { ok: true };
    const read = readSignUpPhone(text);
    if (!read.ok) return read;
    if (this.config.verify === null) return { ok: false, problem: 'unavailable' };
    const sent = await this.config.verify.send(read.phone);
    this.log.info('sign-in code', { phone: maskPhone(read.phone), result: sent });
    return sent === 'sent' ? { ok: true } : { ok: false, problem: 'refused' };
  }

  // The account for a number confirmed by its code, or null.
  async signIn(text: string, code: string): Promise<Account | null> {
    if (!/^\d{4,10}$/.test(code)) return null;
    const typed = e164(text);
    let phone: string;
    if (this.isReviewerPhone(typed) && this.config.reviewer !== null) {
      if (!sameCode(code, this.config.reviewer.code)) return null;
      phone = this.config.reviewer.phone;
    } else {
      const read = readSignUpPhone(text);
      if (!read.ok || this.config.verify === null) return null;
      if (!(await this.config.verify.check(read.phone, code))) return null;
      phone = read.phone;
    }
    const account = await this.store.ensure(phone, this.now());
    this.log.info('signed in', { phone: maskPhone(phone) });
    return this.remember(account);
  }

  session(account: Account): string {
    return sessionValue(this.config.secret, account.accountId, this.now());
  }

  // The signed-in account of a request, or null.
  async current(req: IncomingMessage): Promise<Account | null> {
    const id = readSession(this.config.secret, req, this.now());
    if (id === null) return null;
    const account = await this.store.byId(id);
    return account === null ? null : this.remember(account);
  }

  async setJoinBy(account: Account, joinBy: JoinBy): Promise<Account | null> {
    const next = await this.store.setJoinBy(account.accountId, joinBy);
    return next === null ? null : this.remember(next);
  }

  isReviewer(account: Account): boolean {
    return this.isReviewerPhone(account.phone);
  }

  isOwner(account: Account): boolean {
    return this.config.ownerPhone !== null && account.phone === this.config.ownerPhone;
  }

  verifiedNumber(accountId: string): string | null {
    return this.numbers.get(accountId) ?? null;
  }

  view(account: Account): AccountView {
    return { phone: maskPhone(account.phone), joinBy: account.joinBy, reviewer: this.isReviewer(account) };
  }
}
