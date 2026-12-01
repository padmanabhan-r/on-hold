// The start request (call-engine Req 5.1, 5.2): exactly `companyId` and
// `reason`, or exactly `number` and `reason` for a number the user typed
// (task 12), the reason 1 to 200 characters once trimmed. Anything else is
// refused with HTTP 400 naming the field, and no call is placed. A typed
// number is only looked up on the list: the number dialled always comes from
// the list (safety.md). Either may also carry an optional `accountNumber`
// (protocol account-number.ts): checked here, then held only by the runner,
// only for this call (safety.md, "The account or reference number").
import { checkAccountNumber, type AccountNumberKind } from '@on-hold/protocol';

export const REASON_MAX_CHARS = 200;
const NUMBER_MAX_CHARS = 32;

export type StartTarget = { readonly kind: 'company'; readonly companyId: string } | { readonly kind: 'number'; readonly text: string };

export type StartCheck =
  | {
      readonly ok: true;
      readonly target: StartTarget;
      readonly reason: string;
      readonly account: { readonly value: string; readonly kind: AccountNumberKind } | null;
    }
  | { readonly ok: false; readonly field: string };

export function checkStartRequest(body: unknown): StartCheck {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return { ok: false, field: '$' };
  const fields = Object.keys(body);
  const byNumber = fields.includes('number');
  const allowed = byNumber ? ['number', 'reason', 'accountNumber'] : ['companyId', 'reason', 'accountNumber'];
  const extra = fields.find((f) => !allowed.includes(f));
  if (extra !== undefined) return { ok: false, field: extra.slice(0, 40) };
  const { companyId, number, reason, accountNumber } = body as Record<string, unknown>;
  let target: StartTarget;
  if (byNumber) {
    if (typeof number !== 'string' || number.trim().length === 0 || number.length > NUMBER_MAX_CHARS) return { ok: false, field: 'number' };
    target = { kind: 'number', text: number };
  } else {
    if (typeof companyId !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(companyId)) return { ok: false, field: 'companyId' };
    target = { kind: 'company', companyId };
  }
  if (typeof reason !== 'string') return { ok: false, field: 'reason' };
  const trimmed = reason.trim();
  if (trimmed.length < 1 || [...trimmed].length > REASON_MAX_CHARS) return { ok: false, field: 'reason' };
  let account: { value: string; kind: AccountNumberKind } | null = null;
  if (accountNumber !== undefined && !(typeof accountNumber === 'string' && accountNumber.trim() === '')) {
    if (typeof accountNumber !== 'string') return { ok: false, field: 'accountNumber' };
    const checked = checkAccountNumber(accountNumber);
    if (!checked.ok) return { ok: false, field: 'accountNumber' };
    account = { value: checked.value, kind: checked.kind };
  }
  return { ok: true, target, reason: trimmed, account };
}
