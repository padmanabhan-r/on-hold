// The Access_Token the browser uses to take the Browser_Leg (call-engine
// Req 8.6): a Twilio access token, an HS256 JWT signed with the API key's
// secret and issued by the API key, holding only an identity and the grant
// `voice.incoming.allow`. It lets the browser receive a call to that identity
// and nothing else: no outgoing calls, no other grant. It expires 15 minutes
// after issue. Pure: the time comes in.
// https://www.twilio.com/docs/iam/access-tokens
import { createHmac } from 'node:crypto';

export const ACCESS_TOKEN_TTL_S = 15 * 60;

export interface AccessTokenInput {
  readonly accountSid: string;
  readonly apiKeySid: string;
  readonly apiKeySecret: string;
  readonly identity: string;
  readonly nowS: number;
}

const b64url = (value: string | Buffer): string => Buffer.from(value).toString('base64url');

export function voiceAccessToken(input: AccessTokenInput): string {
  const nowS = Math.floor(input.nowS);
  const header = { typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' };
  const payload = {
    jti: `${input.apiKeySid}-${nowS}`,
    iss: input.apiKeySid,
    sub: input.accountSid,
    iat: nowS,
    nbf: nowS,
    exp: nowS + ACCESS_TOKEN_TTL_S,
    grants: { identity: input.identity, voice: { incoming: { allow: true } } },
  };
  const body = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = createHmac('sha256', input.apiKeySecret).update(body).digest();
  return `${body}.${b64url(signature)}`;
}
