// The demo helpline's menu TwiML for each key path (call-engine Req 2.1–2.6, 3.1).
import { createHash } from 'node:crypto';
import {
  DEMO_AGENT_GREETING,
  DEMO_BILLING_MENU,
  DEMO_FICTIONAL_LINE,
  DEMO_GOODBYE,
  DEMO_GREETING,
  DEMO_MAIN_MENU,
  DEMO_QUEUE_INTRO,
  DEMO_REASON_NOTED,
  demoClosedLine,
} from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { answerTwiml, MENU_MISS_LIMIT, menuChoiceTwiml, reasonAnswerTwiml, type MenuChoice } from '../src/demo-helpline/twiml.ts';
import {
  clipStore,
  clipUrlFor,
  FAKE_MP3,
  gatherAttributes,
  playedUrls,
  storedClipDir,
  TEST_BASE_URL,
  testContext,
} from './support/helpline.ts';

const ctx = testContext(clipStore([storedClipDir()]));
const choose = (choice: Partial<MenuChoice> & Pick<MenuChoice, 'menu' | 'digits'>): string =>
  menuChoiceTwiml(ctx, { attempt: 0, misses: 0, ...choice });
const actionOf = (twiml: string): URL => new URL(gatherAttributes(twiml)?.['action'] ?? '');

describe('demo helpline menu', () => {
  it('answers with the fictional-company line, the greeting and the main menu, in one dtmf Gather', () => {
    const twiml = answerTwiml(ctx);
    expect(playedUrls(twiml)).toEqual([clipUrlFor(DEMO_FICTIONAL_LINE), clipUrlFor(DEMO_GREETING), clipUrlFor(DEMO_MAIN_MENU.prompt)]);
    expect(DEMO_FICTIONAL_LINE.split('.')[0]).toMatch(/is a fictional company/);
    const gather = gatherAttributes(twiml);
    expect(gather).toMatchObject({ input: 'dtmf', numDigits: '1', actionOnEmptyResult: 'true', method: 'POST' });
    const action = actionOf(twiml);
    expect(`${action.origin}${action.pathname}`).toBe(`${TEST_BASE_URL}/demo/menu`);
    expect(Object.fromEntries(action.searchParams)).toEqual({ menu: 'main', attempt: '0', misses: '0' });
  });

  it('key 2 in the main menu plays the billing menu', () => {
    const twiml = choose({ menu: 'main', digits: '2' });
    expect(playedUrls(twiml)).toEqual([clipUrlFor(DEMO_BILLING_MENU.prompt)]);
    expect(gatherAttributes(twiml)?.['input']).toBe('dtmf');
    expect(actionOf(twiml).searchParams.get('menu')).toBe('billing');
  });

  it('a spoken reason after keys 2 then 1 plays the noted line, the queue message, the hold track and the agent greeting, then a speech Gather, with no Redirect', () => {
    const twiml = reasonAnswerTwiml(ctx, { said: true, attempt: 0 });
    const holdVersion = createHash('sha256').update(FAKE_MP3).digest('hex').slice(0, 12);
    expect(playedUrls(twiml)).toEqual([
      clipUrlFor(DEMO_REASON_NOTED),
      clipUrlFor(DEMO_QUEUE_INTRO),
      `${TEST_BASE_URL}/clips/hold.mp3?v=${holdVersion}`,
      clipUrlFor(DEMO_AGENT_GREETING, 'agent'),
    ]);
    expect(twiml).not.toContain('<Redirect');
    expect(twiml.indexOf('<Gather')).toBeGreaterThan(twiml.lastIndexOf('<Play>'));
    const gather = gatherAttributes(twiml);
    expect(gather).toMatchObject({ input: 'speech', actionOnEmptyResult: 'true', method: 'POST' });
    expect(gather?.['action']).toBe(`${TEST_BASE_URL}/demo/agent/turn`);
  });

  it.each([
    ['main', '1', DEMO_MAIN_MENU],
    ['main', '3', DEMO_MAIN_MENU],
    ['billing', '2', DEMO_BILLING_MENU],
    ['billing', '3', DEMO_BILLING_MENU],
  ] as const)('a dead end (%s menu, key %s) plays its closed line, then the main menu', (menu, key, shape) => {
    const twiml = choose({ menu, digits: key });
    const label = shape.options.find((o) => o.key === key)?.label ?? '';
    expect(demoClosedLine(label)).toMatch(/is closed in this demo\.$/);
    expect(playedUrls(twiml)).toEqual([clipUrlFor(demoClosedLine(label)), clipUrlFor(DEMO_MAIN_MENU.prompt)]);
    expect(actionOf(twiml).searchParams.get('menu')).toBe('main');
  });

  it.each(['', '9', '#'])('a wrong or absent key (%j) repeats the billing menu once, then plays the main menu', (digits) => {
    const repeat = choose({ menu: 'billing', digits });
    expect(playedUrls(repeat)).toEqual([clipUrlFor(DEMO_BILLING_MENU.prompt)]);
    const again = actionOf(repeat).searchParams;
    expect(again.get('menu')).toBe('billing');
    expect(again.get('attempt')).toBe('1');

    const fallback = choose({ menu: 'billing', digits, attempt: 1, misses: Number(again.get('misses')) });
    expect(playedUrls(fallback)).toEqual([clipUrlFor(DEMO_MAIN_MENU.prompt)]);
    expect(actionOf(fallback).searchParams.get('menu')).toBe('main');
    expect(actionOf(fallback).searchParams.get('attempt')).toBe('0');
  });

  it('a wrong key in the main menu repeats it once, then plays the main menu again', () => {
    const repeat = choose({ menu: 'main', digits: '' });
    expect(playedUrls(repeat)).toEqual([clipUrlFor(DEMO_MAIN_MENU.prompt)]);
    expect(actionOf(repeat).searchParams.get('attempt')).toBe('1');
    const fallback = choose({ menu: 'main', digits: '', attempt: 1, misses: 1 });
    expect(playedUrls(fallback)).toEqual([clipUrlFor(DEMO_MAIN_MENU.prompt)]);
    expect(actionOf(fallback).searchParams.get('attempt')).toBe('0');
  });

  it(`says goodbye and hangs up after ${MENU_MISS_LIMIT} wrong or absent keys in a row`, () => {
    const twiml = choose({ menu: 'main', digits: '', attempt: 1, misses: MENU_MISS_LIMIT - 1 });
    expect(playedUrls(twiml)).toEqual([clipUrlFor(DEMO_GOODBYE)]);
    expect(twiml).toContain('<Hangup/>');
  });
});
