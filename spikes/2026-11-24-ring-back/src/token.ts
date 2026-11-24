// THROWAWAY spike code. A Twilio Access Token (JWT, HS256) with a Voice grant that only allows
// incoming calls to one client identity. Format: https://www.twilio.com/docs/iam/access-tokens
import crypto from 'node:crypto';

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export function voiceToken(opts: { accountSid: string; keySid: string; keySecret: string; identity: string; ttlS: number; nowS: number }): string {
  const header = { typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' };
  const payload = {
    jti: `${opts.keySid}-${opts.nowS}`,
    iss: opts.keySid,
    sub: opts.accountSid,
    iat: opts.nowS,
    nbf: opts.nowS,
    exp: opts.nowS + opts.ttlS,
    grants: { identity: opts.identity, voice: { incoming: { allow: true } } },
  };
  const body = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = crypto.createHmac('sha256', opts.keySecret).update(body).digest();
  return `${body}.${b64url(sig)}`;
}
