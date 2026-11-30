// Thin wrapper over Twilio: request-signature checks, the demo number's
// voice URL, and placing and reading the hand-run demo calls.
//
// safety.md: code looks up only the numbers named in .env, by exact match,
// and re-checks a number before every write. It never lists the account's
// numbers. The one number query here filters by the exact number.
import twilio from 'twilio';

// X-Twilio-Signature check (call-engine Req 4.4, 4.5), with twilio's own
// validateRequest: HMAC-SHA1 over the public URL and the sorted POST params.
// https://www.twilio.com/docs/usage/security
export function isValidTwilioSignature(
  authToken: string,
  header: string | undefined,
  url: string,
  params: Readonly<Record<string, string>>,
): boolean {
  if (header === undefined || header === '') return false;
  return twilio.validateRequest(authToken, header, url, { ...params });
}

// A Media Stream WebSocket handshake is signed over its URL with no params.
// The press-keys spike accepted it as the wss:// or the https:// form of the
// URL; Twilio's note says to retry with a trailing `/` if the check fails.
// https://www.twilio.com/docs/voice/media-streams
export function isValidStreamSignature(authToken: string, header: string | undefined, wssUrl: string): boolean {
  const httpsUrl = wssUrl.replace(/^wss:/, 'https:');
  const candidates = [wssUrl, httpsUrl].flatMap((url) => (url.endsWith('/') ? [url] : [url, `${url}/`]));
  return candidates.some((url) => isValidTwilioSignature(authToken, header, url, {}));
}

export interface NumberRecord {
  readonly sid: string;
  readonly phoneNumber: string;
  readonly voiceUrl: string;
  readonly voiceMethod: string;
}

export interface NumberApi {
  // Numbers on the account equal to `phoneNumber`, from a query filtered by it.
  findByExactNumber(phoneNumber: string): Promise<NumberRecord[]>;
  fetchBySid(sid: string): Promise<NumberRecord>;
  updateVoiceUrl(sid: string, voiceUrl: string, voiceMethod: string): Promise<void>;
}

export interface CallInfo {
  readonly sid: string;
  readonly status: string;
  // What Twilio billed, in USD and positive, or null until Twilio prices it.
  readonly priceUsd: number | null;
  readonly durationSeconds: number;
}

export interface CreateCallParams {
  readonly to: string;
  readonly from: string;
  readonly twiml: string;
  readonly timeLimitSeconds: number;
  // Only to replay a saved route; Twilio runs `twiml` after the last digit.
  readonly sendDigits?: string;
}

export interface CallApi {
  createCall(params: CreateCallParams): Promise<string>;
  fetchCall(sid: string): Promise<CallInfo>;
}

interface SdkNumber {
  sid: string;
  phoneNumber: string;
  voiceUrl: string | null;
  voiceMethod: string | null;
}

function toRecord(n: SdkNumber): NumberRecord {
  return { sid: n.sid, phoneNumber: n.phoneNumber, voiceUrl: n.voiceUrl ?? '', voiceMethod: n.voiceMethod ?? 'POST' };
}

export function twilioApis(accountSid: string, authToken: string): NumberApi & CallApi {
  const client = twilio(accountSid, authToken);
  return {
    async findByExactNumber(phoneNumber) {
      const found = await client.incomingPhoneNumbers.list({ phoneNumber, limit: 5 });
      return found.map(toRecord).filter((n) => n.phoneNumber === phoneNumber);
    },
    async fetchBySid(sid) {
      return toRecord(await client.incomingPhoneNumbers(sid).fetch());
    },
    async updateVoiceUrl(sid, voiceUrl, voiceMethod) {
      await client.incomingPhoneNumbers(sid).update({ voiceUrl, voiceMethod });
    },
    async createCall(p) {
      const call = await client.calls.create({
        to: p.to,
        from: p.from,
        twiml: p.twiml,
        timeLimit: p.timeLimitSeconds,
        ...(p.sendDigits === undefined ? {} : { sendDigits: p.sendDigits }),
      });
      return call.sid;
    },
    async fetchCall(sid) {
      const call = await client.calls(sid).fetch();
      const price = call.price === null || call.price === '' ? null : Math.abs(Number(call.price));
      return {
        sid: call.sid,
        status: call.status,
        priceUsd: price === null || Number.isNaN(price) ? null : price,
        durationSeconds: Number(call.duration ?? 0) || 0,
      };
    },
  };
}
