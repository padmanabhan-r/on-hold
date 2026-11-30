// Sign-up and sign-in (task 15): numbers accepted for an account, the signed
// session cookie, the one-time code through a fake Twilio Verify, the
// reviewer's fixed code, the owner's exemption, and the DynamoDB account
// store against a fake. No code is sent and no network is used. Numbers are
// made up and built at run time (structure.md).
import { ConditionalCheckFailedException, GetItemCommand, PutItemCommand, UpdateItemCommand, type AttributeValue } from '@aws-sdk/client-dynamodb';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { Accounts, maskPhone, readSignUpPhone } from '../src/accounts/accounts.ts';
import { readSession, SESSION_COOKIE, sessionValue } from '../src/accounts/session.ts';
import { MemoryAccountStore, type AccountStore } from '../src/accounts/store.ts';
import { phoneDialTwiml, phoneWhisperTwiml } from '../src/calls/twiml.ts';
import { engineUrls } from '../src/calls/http.ts';
import { createLogger } from '../src/log.ts';
import { DynamoAccountStore } from '../src/providers/dynamo-accounts.ts';
import type { DynamoSend } from '../src/providers/dynamo-counters.ts';
import type { VerifyService } from '../src/providers/twilio-verify.ts';

const SECRET = 's'.repeat(40);
const NOW = Date.UTC(2026, 11, 2, 12);
const US_MOBILE = `+1${'6'.repeat(3)}${'4'.repeat(3)}${'1'.repeat(4)}`;
const IN_MOBILE = `+91${'9'.repeat(2)}${'8'.repeat(8)}`;
const REVIEWER = `+1${'2'.repeat(3)}${'5'.repeat(3)}${'0'.repeat(3)}9`;
const spaced = (n: string): string => `${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 8)} ${n.slice(8)}`;

class FakeVerify implements VerifyService {
  readonly sent: string[] = [];
  readonly checked: string[] = [];
  send(phone: string): Promise<'sent'> {
    this.sent.push(phone);
    return Promise.resolve('sent');
  }
  check(phone: string, code: string): Promise<boolean> {
    this.checked.push(phone);
    return Promise.resolve(code === '424242');
  }
}

function setup(store: AccountStore = new MemoryAccountStore()) {
  const verify = new FakeVerify();
  const lines: string[] = [];
  const accounts = new Accounts(store, { secret: SECRET, verify, reviewer: { phone: REVIEWER, code: '73914625' }, ownerPhone: IN_MOBILE }, () => NOW, createLogger((l) => lines.push(l)));
  return { verify, lines, accounts };
}

const withCookie = (value: string): IncomingMessage => ({ headers: { cookie: `${SESSION_COOKIE}=${value}` } }) as IncomingMessage;

describe('the numbers an account can have', () => {
  it('takes a US or Canadian number that can take a text, and an Indian mobile', () => {
    expect(readSignUpPhone(spaced(US_MOBILE))).toEqual({ ok: true, phone: US_MOBILE });
    expect(readSignUpPhone(US_MOBILE.slice(2))).toEqual({ ok: true, phone: US_MOBILE });
    expect(readSignUpPhone(spaced(IN_MOBILE))).toEqual({ ok: true, phone: IN_MOBILE });
  });

  it.each([
    ['letters', 'my phone', 'not_a_number'],
    ['a toll-free number, which takes no text', `+1800${'5'.repeat(3)}${'0'.repeat(4)}`, 'not_a_number'],
    ['a +1 number of another country', `+1876${'5'.repeat(3)}${'0'.repeat(4)}`, 'unsupported_country'],
    ['a number in another country', `+44${'7'.repeat(10)}`, 'unsupported_country'],
    ['an Indian landline', `+9111${'2'.repeat(8)}`, 'unsupported_country'],
  ])('refuses %s', (_, text, problem) => {
    expect(readSignUpPhone(text)).toEqual({ ok: false, problem });
  });

  it('masks every digit but the last two', () => {
    expect(maskPhone(US_MOBILE)).toBe('+*********11');
  });
});

describe('the session cookie', () => {
  const id = 'a'.repeat(32);

  it('names the account until it expires, and nothing once changed', () => {
    const value = sessionValue(SECRET, id, NOW);
    expect(readSession(SECRET, withCookie(value), NOW)).toBe(id);
    expect(readSession(SECRET, withCookie(value), NOW + 31 * 24 * 60 * 60 * 1000)).toBeNull();
    expect(readSession(SECRET, withCookie(value.replace(id, 'b'.repeat(32))), NOW)).toBeNull();
    expect(readSession('t'.repeat(40), withCookie(value), NOW)).toBeNull();
    expect(readSession(SECRET, { headers: {} } as IncomingMessage, NOW)).toBeNull();
  });
});

describe('signing in with a one-time code', () => {
  it('sends a code by SMS, signs in on the right code only, and keeps one account per number', async () => {
    const { verify, lines, accounts } = setup();
    expect(await accounts.sendCode(spaced(US_MOBILE))).toEqual({ ok: true });
    expect(verify.sent).toEqual([US_MOBILE]);
    expect(await accounts.signIn(US_MOBILE, '000000')).toBeNull();
    const first = await accounts.signIn(US_MOBILE, '424242');
    expect(first?.phone).toBe(US_MOBILE);
    expect(first?.joinBy).toBe('phone');
    const again = await accounts.signIn(spaced(US_MOBILE), '424242');
    expect(again?.accountId).toBe(first?.accountId);
    expect(accounts.verifiedNumber(first?.accountId ?? '')).toBe(US_MOBILE);
    expect(accounts.view(first ?? (null as never))).toEqual({ phone: '+*********11', joinBy: 'phone', reviewer: false });
    // Logs carry the number masked only.
    expect(lines.join('\n')).not.toContain(US_MOBILE.slice(2));
  });

  it('finds the account of a valid session, and lets the user choose the browser', async () => {
    const { accounts } = setup();
    const account = await accounts.signIn(US_MOBILE, '424242');
    if (account === null) throw new Error('no account');
    const current = await accounts.current(withCookie(accounts.session(account)));
    expect(current?.accountId).toBe(account.accountId);
    expect((await accounts.setJoinBy(account, 'browser'))?.joinBy).toBe('browser');
    expect(await accounts.current(withCookie('nonsense'))).toBeNull();
  });

  it("lets the reviewer in with the fixed code and no SMS, for demo calls only, and exempts the owner's number", async () => {
    const { verify, accounts } = setup();
    expect(await accounts.sendCode(spaced(REVIEWER))).toEqual({ ok: true });
    expect(await accounts.signIn(REVIEWER, '11111111')).toBeNull();
    const reviewer = await accounts.signIn(spaced(REVIEWER), '73914625');
    expect(verify.sent).toEqual([]);
    expect(verify.checked).toEqual([]);
    expect(reviewer !== null && accounts.isReviewer(reviewer)).toBe(true);
    const owner = await accounts.signIn(IN_MOBILE, '424242');
    expect(owner !== null && accounts.isOwner(owner)).toBe(true);
    expect(owner !== null && accounts.isReviewer(owner)).toBe(false);
  });

  it('sends no code when Twilio Verify is not set up', async () => {
    const accounts = new Accounts(new MemoryAccountStore(), { secret: SECRET, verify: null, reviewer: null, ownerPhone: null }, () => NOW, createLogger(() => undefined));
    expect(await accounts.sendCode(US_MOBILE)).toEqual({ ok: false, problem: 'unavailable' });
    expect(await accounts.signIn(US_MOBILE, '424242')).toBeNull();
  });
});

describe('the phone ring', () => {
  const urls = engineUrls('https://demo.example.test');

  it('dials the verified number from the Assistant_Line, with a whisper that asks for a 1', () => {
    const twiml = phoneDialTwiml(urls, 'call-1', 7, US_MOBILE, REVIEWER);
    expect(twiml).toContain(`callerId="${REVIEWER}"`);
    expect(twiml).toContain(`>${US_MOBILE}</Number>`);
    expect(twiml).toContain('url="https://demo.example.test/twilio/calls/call-1/phone-whisper?dial=7"');
    const whisper = phoneWhisperTwiml(urls, 'call-1', 7, 'https://demo.example.test/clips/join.mp3');
    expect(whisper).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="dtmf" numDigits="1" timeout="8" action="https://demo.example.test/twilio/calls/call-1/join-key?dial=7" method="POST"><Play>https://demo.example.test/clips/join.mp3</Play></Gather><Hangup/></Response>',
    );
  });
});

// DynamoDB's behaviour for the account store's requests, in memory.
class FakeDynamo implements DynamoSend {
  readonly items = new Map<string, Record<string, AttributeValue>>();
  send = (async (command: unknown) => {
    if (command instanceof GetItemCommand) return { Item: this.items.get(command.input.Key?.pk?.S ?? '') };
    if (command instanceof PutItemCommand) {
      const item = command.input.Item ?? {};
      const pk = item.pk?.S ?? '';
      if (command.input.ConditionExpression === 'attribute_not_exists(pk)' && this.items.has(pk)) {
        throw new ConditionalCheckFailedException({ message: 'exists', $metadata: {} });
      }
      this.items.set(pk, item);
      return {};
    }
    if (command instanceof UpdateItemCommand) {
      const pk = command.input.Key?.pk?.S ?? '';
      const item = this.items.get(pk);
      if (item === undefined) throw new ConditionalCheckFailedException({ message: 'missing', $metadata: {} });
      const next = { ...item, joinBy: command.input.ExpressionAttributeValues?.[':j'] ?? { S: 'phone' } };
      this.items.set(pk, next);
      return { Attributes: next };
    }
    throw new Error('unexpected command');
  }) as DynamoSend['send'];
}

describe('the DynamoDB account store', () => {
  it('makes one account per number, finds it by id and number, and keeps the join choice', async () => {
    const dynamo = new FakeDynamo();
    const store = new DynamoAccountStore(dynamo, 'on-hold-accounts');
    const made = await store.ensure(US_MOBILE, NOW);
    expect(await store.ensure(US_MOBILE, NOW + 1)).toEqual(made);
    expect(await store.byId(made.accountId)).toEqual(made);
    expect(await store.byPhone(US_MOBILE)).toEqual(made);
    expect(await store.byPhone(IN_MOBILE)).toBeNull();
    expect((await store.setJoinBy(made.accountId, 'browser'))?.joinBy).toBe('browser');
    expect(await store.setJoinBy('f'.repeat(32), 'browser')).toBeNull();
    expect([...dynamo.items.keys()].sort()).toEqual([`account#${made.accountId}`, `phone#${US_MOBILE}`]);
  });

  it('signs in through the DynamoDB store too', async () => {
    const { accounts } = setup(new DynamoAccountStore(new FakeDynamo(), 'on-hold-accounts'));
    const account = await accounts.signIn(US_MOBILE, '424242');
    expect(account?.phone).toBe(US_MOBILE);
  });
});
