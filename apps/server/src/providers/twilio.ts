// Thin wrapper over Twilio: request-signature checks, the demo number's
// voice URL, and placing and reading the hand-run demo calls.
//
// safety.md: code looks up only the numbers named in .env, by exact match,
// and re-checks a number before every write. It never lists the account's
// numbers. The one number query here filters by the exact number.
import twilio from 'twilio';
import type { AfterClip, ClipRef } from '../calls/state.ts';
import { agentTwiml, clipTwiml, dialTwiml, hangUpTwiml, keysTwiml, LISTEN_STREAM_NAME, listenTwiml, phoneDialTwiml, waitTwiml, type EngineUrls } from '../calls/twiml.ts';
import type { CallControl, CreateCallRequest, CreateCallResult } from './ports.ts';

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

// ---- The Call_Engine's own leg (call-engine Req 5, 6.5 to 6.7, 8) ----------
//
// Each Effect that changes what the call does is one TwiML document. While a
// Twilio webhook for the call is being answered (a clip finished, the
// browser's leg answered), that document goes back as the webhook's reply;
// otherwise it is a call update. A call update replaces the call's TwiML and
// leaves the Listen_Stream running (press-keys spike, docs/runs.md).
// https://www.twilio.com/docs/voice/api/call-resource#update-a-call-resource
// https://www.twilio.com/docs/voice/api/stream-resource (stop by name)

export interface EngineTwilioDeps {
  readonly accountSid: string;
  readonly authToken: string;
  readonly urls: EngineUrls;
  readonly statusCallback: (callId: string) => string;
  // The public URL of a clip's MP3. A stored clip's URL comes back at once; a
  // phrase not stored yet is made first.
  readonly clipUrl: (clip: ClipRef) => string | Promise<string>;
  // The caller ID on the phone ring: the Assistant_Line.
  readonly callerId: string;
}

interface RestError {
  readonly code?: number;
}

export class TwilioCallControl implements CallControl {
  private readonly client: ReturnType<typeof twilio>;
  private readonly deps: EngineTwilioDeps;
  private readonly sids = new Map<string, string>();
  // A webhook for the call is being answered: the next document goes in its reply.
  private readonly replies = new Map<string, { twiml: string | null }>();
  // What the call does after each clip, read once by the clip-done webhook.
  private readonly afterClip = new Map<string, AfterClip>();
  private readonly stopping = new Map<string, Promise<void>>();
  private readonly browserLegs = new Map<string, string[]>();
  // The user's leg of each Dial, by `${callId}#${dialId}`, so a hand-back can end it.
  private readonly userLegs = new Map<string, string>();

  constructor(deps: EngineTwilioDeps) {
    this.deps = deps;
    this.client = twilio(deps.accountSid, deps.authToken);
  }

  // Runs `handle` (which feeds the engine) while the call's webhook is open,
  // and returns the TwiML the engine's Effects produced for it, if any.
  answerWebhook(callId: string, handle: () => void): string | null {
    const slot = { twiml: null as string | null };
    this.replies.set(callId, slot);
    try {
      handle();
    } finally {
      this.replies.delete(callId);
    }
    return slot.twiml;
  }

  takeAfterClip(callId: string, clipId: number): AfterClip | null {
    const key = `${callId}#${clipId}`;
    const then = this.afterClip.get(key) ?? null;
    this.afterClip.delete(key);
    return then;
  }

  hasCall(callId: string, sid: string): boolean {
    return this.sids.get(callId) === sid;
  }

  // The call's own leg and the Browser_Legs it rang, by SID, so the
  // Call_Record can be priced once Twilio prices them (Req 10.9).
  sidOf(callId: string): string | null {
    return this.sids.get(callId) ?? null;
  }

  noteBrowserLeg(callId: string, sid: string, dialId?: number): void {
    if (!/^CA[0-9a-f]{32}$/.test(sid) || !this.sids.has(callId)) return;
    if (dialId !== undefined && Number.isSafeInteger(dialId)) this.userLegs.set(`${callId}#${dialId}`, sid);
    const legs = this.browserLegs.get(callId) ?? [];
    if (!legs.includes(sid)) this.browserLegs.set(callId, [...legs, sid]);
  }

  browserLegsOf(callId: string): readonly string[] {
    return this.browserLegs.get(callId) ?? [];
  }

  private send(callId: string, twiml: string, slot = this.replies.get(callId)): Promise<void> {
    if (slot !== undefined && this.replies.get(callId) === slot) {
      slot.twiml = twiml;
      return Promise.resolve();
    }
    const sid = this.sids.get(callId);
    if (sid === undefined) return Promise.reject(new Error('no Twilio call for this callId'));
    return this.client
      .calls(sid)
      .update({ twiml })
      .then(() => undefined);
  }

  async createCall(request: CreateCallRequest): Promise<CreateCallResult> {
    try {
      const call = await this.client.calls.create({
        to: request.to,
        from: request.from,
        twiml: listenTwiml(this.deps.urls, request.callId),
        timeLimit: request.timeLimit,
        ...(request.sendDigits === null ? {} : { sendDigits: request.sendDigits }),
        statusCallback: this.deps.statusCallback(request.callId),
        statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
        statusCallbackMethod: 'POST',
      });
      this.sids.set(request.callId, call.sid);
      return { ok: true, sid: call.sid };
    } catch (error) {
      const code = (error as RestError).code;
      return { ok: false, code: typeof code === 'number' ? code : null };
    }
  }

  pressKeys(callId: string, keys: string): Promise<void> {
    return this.send(callId, keysTwiml(keys));
  }

  playClip(callId: string, clipId: number, clip: ClipRef, then: AfterClip): Promise<void> {
    this.afterClip.set(`${callId}#${clipId}`, then);
    const slot = this.replies.get(callId);
    const url = this.deps.clipUrl(clip);
    if (typeof url === 'string') return this.send(callId, clipTwiml(this.deps.urls, callId, clipId, url), slot);
    return url.then((made) => this.send(callId, clipTwiml(this.deps.urls, callId, clipId, made), slot));
  }

  // Stops the Listen_Stream by name (Req 8.3, 8.8).
  stopStream(callId: string): Promise<void> {
    const sid = this.sids.get(callId);
    if (sid === undefined) return Promise.resolve();
    const stop = this.client
      .calls(sid)
      .streams(LISTEN_STREAM_NAME)
      .update({ status: 'stopped' })
      .then(() => undefined);
    this.stopping.set(callId, stop);
    return stop;
  }

  // Settles once a stream stop asked for on this call has gone through.
  stopped(callId: string): Promise<void> {
    return this.stopping.get(callId) ?? Promise.resolve();
  }

  dialBrowser(callId: string, identity: string, dialId: number): Promise<void> {
    return this.send(callId, dialTwiml(this.deps.urls, callId, dialId, identity));
  }

  dialPhone(callId: string, to: string, dialId: number): Promise<void> {
    return this.send(callId, phoneDialTwiml(this.deps.urls, callId, dialId, to, this.deps.callerId));
  }

  // Ends the user's leg of a Dial: `canceled` while it rings, `completed`
  // once answered. The Dial is then over and its action URL carries on.
  async dropUserLeg(callId: string, dialId: number): Promise<boolean> {
    const sid = this.userLegs.get(`${callId}#${dialId}`);
    if (sid === undefined) return false;
    for (const status of ['completed', 'canceled'] as const) {
      try {
        await this.client.calls(sid).update({ status });
        return true;
      } catch {
        // the other status fits the leg's state
      }
    }
    return false;
  }

  listenAgain(callId: string): Promise<void> {
    return this.send(callId, listenTwiml(this.deps.urls, callId));
  }

  waitAgain(callId: string): Promise<void> {
    return this.send(callId, waitTwiml());
  }

  // The voice-assistant agent takes the call's own leg; the Listen_Stream runs on.
  connectAgent(callId: string, twiml: string): Promise<void> {
    return this.send(callId, agentTwiml(this.deps.urls, callId, twiml));
  }

  async hangUp(callId: string): Promise<void> {
    const sid = this.sids.get(callId);
    if (sid === undefined) return;
    const slot = this.replies.get(callId);
    if (slot !== undefined) {
      slot.twiml = hangUpTwiml();
      return;
    }
    await this.client.calls(sid).update({ status: 'completed' });
  }

  forget(callId: string): void {
    this.sids.delete(callId);
    this.stopping.delete(callId);
    this.browserLegs.delete(callId);
    for (const key of this.userLegs.keys()) if (key.startsWith(`${callId}#`)) this.userLegs.delete(key);
    for (const key of this.afterClip.keys()) if (key.startsWith(`${callId}#`)) this.afterClip.delete(key);
  }
}
