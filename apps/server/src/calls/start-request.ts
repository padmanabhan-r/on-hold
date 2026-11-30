// The start request (call-engine Req 5.1, 5.2): exactly `companyId` and
// `reason`, the reason 1 to 200 characters once trimmed. Anything else is
// refused with HTTP 400 naming the field, and no call is placed. The browser
// sends a Company_Id, never a number (safety.md).
export const REASON_MAX_CHARS = 200;

export type StartCheck =
  | { readonly ok: true; readonly companyId: string; readonly reason: string }
  | { readonly ok: false; readonly field: string };

export function checkStartRequest(body: unknown): StartCheck {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return { ok: false, field: '$' };
  const fields = Object.keys(body);
  const extra = fields.find((f) => f !== 'companyId' && f !== 'reason');
  if (extra !== undefined) return { ok: false, field: extra.slice(0, 40) };
  const { companyId, reason } = body as Record<string, unknown>;
  if (typeof companyId !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(companyId)) return { ok: false, field: 'companyId' };
  if (typeof reason !== 'string') return { ok: false, field: 'reason' };
  const trimmed = reason.trim();
  if (trimmed.length < 1 || [...trimmed].length > REASON_MAX_CHARS) return { ok: false, field: 'reason' };
  return { ok: true, companyId, reason: trimmed };
}
