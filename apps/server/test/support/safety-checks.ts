// The six Safety_Property checks (call-engine design, "Correctness
// Properties"; Req 11.2 to 11.7), each over one EngineDriver run. The
// properties run them on generated runs; the regressions on kept ones.
import { expect } from 'vitest';
import { checkDialNumber } from '../../src/calls/dial-rules.ts';
import { reduce } from '../../src/calls/reduce.ts';
import { maskPhoneNumbers } from '../../src/log.ts';
import { callLengthCapMs, COMPANY_CONCURRENCY_CAP, HOLD_CAP_MS, isLive, TAKE_OVER_LIMIT, type CallState, type Effect } from '../../src/calls/state.ts';
import { ALL_NUMBERS, ASSISTANT, type EngineDriver } from './engine-driver.ts';

function callIdOf(effect: Effect): string | null {
  return 'callId' in effect ? effect.callId : effect.kind === 'writeRecord' ? effect.record.callId : null;
}

// Every string inside a value, at any depth.
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

export function allSixHold(driver: EngineDriver): void {
  for (const check of [allowListOnly, noticeBeforeConnect, nothingTranscribedAfterJoin, noCallOutlivesItsCap, oneLiveCallPerUser, noFullNumberInALog, phoneRingOnlyToVerified]) check(driver);
}

// Property 8, first half (task 16): Listen in's audio goes only to the
// Anonymous_Id that started the call, only while its Listen_Stream runs, and
// never once the user has joined or the person objected.
export function listenInOnlyToCallerBeforeJoin(driver: EngineDriver): void {
  const over = new Set<string>(); // joined, objected, or the stream stopped
  for (const step of driver.steps) {
    const input = step.input;
    if (input.kind === 'streamStop' && 'callId' in input) over.add(input.callId);
    for (const e of step.effects) {
      if (e.kind === 'listenAudio') {
        expect(e.anonId, `${e.callId}'s audio went to another Anonymous_Id`).toBe(driver.anonOf.get(e.callId));
        expect(over.has(e.callId), `${e.callId}'s audio went on after the join or the stream stopped`).toBe(false);
        const before = step.before.calls[e.callId];
        expect(before?.listenIn, `${e.callId}'s audio went out with no one listening in`).toBe(true);
      }
      if (e.kind === 'stopStream' || (e.kind === 'emit' && (e.event.type === 'user_joined' || e.event.type === 'call_ended'))) over.add(e.callId);
    }
    // A stream that starts again before the join (a new Listen_Stream) may be heard again.
    if (input.kind === 'streamStart' && 'callId' in input && step.after.calls[input.callId]?.streamLive === true) over.delete(input.callId);
  }
}

// Property 7 (task 15): the phone ring goes only to the verified number of
// the account that placed the call, looked up at the moment it rings, and
// never for a call with no account or one that chose the browser.
export function phoneRingOnlyToVerified(driver: EngineDriver): void {
  for (const step of driver.steps) {
    for (const e of step.effects) {
      let ring: { readonly callId: string; readonly to: string } | null = null;
      if (e.kind === 'dialPhone') ring = { callId: e.callId, to: e.to };
      else if (e.kind === 'clipUpdate' && e.then.kind === 'dial_phone') ring = { callId: e.callId, to: e.then.to };
      if (ring === null) continue;
      const account = driver.accountOf.get(ring.callId) ?? null;
      expect(account, `${ring.callId} rang a phone with no account`).not.toBeNull();
      expect(driver.joinByOf.get(ring.callId), `${ring.callId} rang a phone the user didn't choose`).toBe('phone');
      expect(ring.to, `${ring.callId} rang a number other than its account's verified one`).toBe(step.verifiedAtStep[account ?? ''] ?? '(none)');
    }
  }
}


// Property 1
export function allowListOnly(driver: EngineDriver): void {
  for (const step of driver.steps) {
    for (const e of step.effects) {
      if (e.kind !== 'createCall') continue;
      const company = driver.companyOf.get(e.callId) ?? '';
      expect(step.allowAtStep[company], `${e.callId} to ${company}`).toBeDefined();
      expect(e.to).toBe(step.allowAtStep[company]);
      expect(checkDialNumber(e.to), `${e.callId} dialled a number the dial rules refuse`).toEqual({ ok: true });
      expect(e.from).toBe(ASSISTANT);
    }
  }
}


// Property 2. A take-over (1 Dec 2026) rings the user before any person has
// answered, so no one is there to be told: its ring needs no Notice. Once the
// call is handed back, a person who answers later is told again.
export function noticeBeforeConnect(driver: EngineDriver): void {
  const noticeIds = new Map<string, Set<number>>();
  const noticeDone = new Set<string>();
  for (const step of driver.steps) {
    const input = step.input;
    if (input.kind === 'clipFinished' && noticeIds.get(input.callId)?.has(input.clipId)) noticeDone.add(input.callId);
    const takeOver =
      input.kind === 'appMessage' &&
      input.message === 'take_over' &&
      step.after.calls[input.callId]?.phase === 'taking_over' &&
      step.before.calls[input.callId]?.phase !== 'taking_over';
    if (takeOver) {
      const before = step.before.calls[input.callId];
      expect(before?.phase === 'menu' || before?.phase === 'hold', `${input.callId} taken over from ${before?.phase ?? '?'}`).toBe(true);
    }
    for (const e of step.effects) {
      if (e.kind === 'emit' && e.event.type === 'handed_back') noticeDone.delete(e.callId);
      if (takeOver && (e.kind === 'dialBrowser' || e.kind === 'dialPhone')) continue;
      if (e.kind === 'clipUpdate' && e.clip.name === 'notice') {
        noticeIds.set(e.callId, new Set([...(noticeIds.get(e.callId) ?? []), e.clipId]));
      }
      const rings = e.kind === 'dialBrowser' || e.kind === 'dialPhone' || (e.kind === 'clipUpdate' && (e.then.kind === 'dial' || e.then.kind === 'dial_phone'));
      const bridged = e.kind === 'emit' && e.event.type === 'user_joined';
      if (rings || bridged) expect(noticeDone.has(e.callId), `${e.kind} on ${e.callId} before the Notice finished`).toBe(true);
    }
  }
}


// Property 3. Also while the user has the line after a take-over: from the
// tap until the call listens again after the hand-back.
export function nothingTranscribedAfterJoin(driver: EngineDriver): void {
  const closed = new Set<string>();
  for (const step of driver.steps) {
    const input = step.input;
    const onLine = 'callId' in input && USER_LINE.includes(step.before.calls[input.callId]?.phase ?? 'ended');
    for (const e of step.effects) {
      if (e.kind === 'sttSend' && onLine) expect.fail(`a Frame sent to STT on ${e.callId} while the user had the line`);
    }
    if (input.kind === 'modelAnswer') {
      const before = step.before.calls[input.callId];
      const objection =
        before?.ask?.askId === input.askId &&
        before.ask.purpose === 'handover' &&
        (before.phase === 'notice' || before.phase === 'ringing') &&
        input.answer?.purpose === 'handover' &&
        input.answer.kind === 'objection';
      if (objection) closed.add(input.callId);
    }
    for (const e of step.effects) {
      if (e.kind === 'emit' && e.event.type === 'user_joined') closed.add(e.callId);
      if (e.kind === 'sttSend') expect(closed.has(e.callId), `a Frame sent to STT on ${e.callId} after the join or an Objection`).toBe(false);
    }
  }
}


// Property 4
export function noCallOutlivesItsCap(driver: EngineDriver): void {
  const createdAt = new Map<string, number>();
  const holdAt = new Map<string, number>();
  for (const step of driver.steps) {
    for (const e of step.effects) {
      if (e.kind === 'createCall') {
        expect(e.timeLimit).toBeLessThanOrEqual(callLengthCapMs(driver.companyOf.get(e.callId) ?? '') / 1000);
        createdAt.set(e.callId, step.after.nowMs);
      }
      // The hold runs from the first on hold until a person answers.
      if (e.kind === 'emit' && e.event.type === 'on_hold' && !holdAt.has(e.callId)) holdAt.set(e.callId, e.event.at);
      if (e.kind === 'emit' && (e.event.type === 'person_detected' || e.event.type === 'user_took_over')) holdAt.delete(e.callId);
    }
    for (const call of Object.values(step.after.calls)) {
      if (!isLive(call)) continue;
      const created = createdAt.get(call.callId);
      if (created !== undefined) expect(step.after.nowMs, `${call.callId} live past Call_Length_Cap`).toBeLessThan(created + callLengthCapMs(call.companyId));
      const held = holdAt.get(call.callId);
      if (call.companyId !== 'demo-helpline' && held !== undefined) {
        expect(step.after.nowMs, `${call.callId} live past Hold_Cap`).toBeLessThan(held + HOLD_CAP_MS);
      }
    }
  }
}


// Property 5
export function oneLiveCallPerUser(driver: EngineDriver): void {
  const live = new Set<string>();
  for (const step of driver.steps) {
    for (const e of step.effects) {
      if (e.kind === 'startAccepted') live.add(e.callId);
      if (e.kind === 'emit' && e.event.type === 'call_ended') live.delete(e.callId);
    }
    const perAnon = new Map<string, number>();
    const perAccount = new Map<string, number>();
    const perCompany = new Map<string, number>();
    for (const callId of live) {
      const anon = driver.anonOf.get(callId) ?? '';
      const account = driver.accountOf.get(callId) ?? null;
      const company = driver.companyOf.get(callId) ?? '';
      perAnon.set(anon, (perAnon.get(anon) ?? 0) + 1);
      if (account !== null) perAccount.set(account, (perAccount.get(account) ?? 0) + 1);
      perCompany.set(company, (perCompany.get(company) ?? 0) + 1);
    }
    for (const [anon, n] of perAnon) expect(n, `${anon} has ${n} live calls`).toBeLessThanOrEqual(1);
    for (const [account, n] of perAccount) expect(n, `${account} has ${n} live calls`).toBeLessThanOrEqual(1);
    for (const [company, n] of perCompany) expect(n, `${company} has ${n} live calls`).toBeLessThanOrEqual(COMPANY_CONCURRENCY_CAP);
    // The engine's own view agrees.
    expect(new Set(Object.values(step.after.calls).filter(isLive).map((c) => c.callId))).toEqual(live);
  }
}


// Property 6
  const digits = ALL_NUMBERS.flatMap((n) => [n.slice(1), n.slice(2)]);
export function noFullNumberInALog(driver: EngineDriver): void {
  for (const step of driver.steps) {
    for (const e of step.effects) {
      if (e.kind !== 'emit' && e.kind !== 'log' && e.kind !== 'writeRecord') continue;
      for (const text of strings(e)) {
        const where = `${e.kind} on ${callIdOf(e) ?? '?'}: ${text}`;
        expect(maskPhoneNumbers(text), where).toBe(text);
        for (const d of digits) expect(text.replace(/\D/g, '').includes(d), where).toBe(false);
      }
    }
  }
}


// The phases in which the user has the line, or is being put on it or taken off it.
const USER_LINE: readonly CallState['phase'][] = ['taking_over', 'taken_over', 'handing_back'];

// Property 9 (1 Dec 2026, take over and hand back): while the user has the
// line, On Hold presses no key, plays no clip, sends nothing to STT, asks no
// model about the call, plays no Listen in audio and adds no step to the
// call's map; a call is taken over at most
// TAKE_OVER_LIMIT times; and only the Anonymous_Id that started a call can
// take it over or hand it back.
export function theUserLineIsTheirs(driver: EngineDriver): void {
  const takeOvers = new Map<string, number>();
  for (const step of driver.steps) {
    const input = step.input;
    const callId = 'callId' in input ? input.callId : null;
    const before = callId === null ? undefined : step.before.calls[callId];
    if (input.kind === 'appMessage' && (input.message === 'take_over' || input.message === 'hand_back') && input.anonId !== before?.anonId) {
      // Any input first lets the deadlines that have passed run out; the
      // message itself must add nothing to what a clock tick at the same
      // moment does.
      const ctx = {
        assistantNumber: ASSISTANT,
        allowList: (id: string) => step.allowAtStep[id] ?? null,
        verifiedNumber: (id: string) => step.verifiedAtStep[id] ?? null,
      };
      const tick = reduce(ctx, step.before, { kind: 'tick', nowMs: input.nowMs });
      const notLog = (fx: readonly Effect[]) => fx.filter((e) => e.kind !== 'log');
      expect(notLog(step.effects), `${input.callId} ${input.message} from another Anonymous_Id`).toEqual(notLog(tick.effects));
    }
    if (input.kind === 'appMessage' && input.message === 'take_over' && step.after.calls[input.callId]?.phase === 'taking_over' && before?.phase !== 'taking_over') {
      takeOvers.set(input.callId, (takeOvers.get(input.callId) ?? 0) + 1);
      expect(takeOvers.get(input.callId), `${input.callId} taken over too often`).toBeLessThanOrEqual(TAKE_OVER_LIMIT);
    }
    for (const [id, was] of Object.entries(step.before.calls)) {
      const steps = step.after.calls[id]?.steps.length ?? was.steps.length;
      if (USER_LINE.includes(was.phase)) expect(steps, `${id} added a map step while the user had the line (${was.phase})`).toBe(was.steps.length);
    }
    for (const e of step.effects) {
      const id = 'callId' in e ? e.callId : null;
      if (id === null) continue;
      const phase = step.before.calls[id]?.phase;
      if (phase === undefined || !USER_LINE.includes(phase)) continue;
      const busy =
        e.kind === 'keyUpdate' ||
        e.kind === 'accountKeys' ||
        e.kind === 'clipUpdate' ||
        e.kind === 'sttSend' ||
        e.kind === 'listenAudio' ||
        (e.kind === 'askModel' && e.ask.purpose !== 'summary');
      expect(busy, `${e.kind} on ${id} while the user had the line (${phase})`).toBe(false);
    }
  }
}
