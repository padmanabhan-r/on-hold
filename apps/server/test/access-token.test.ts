// The browser's Access_Token (call-engine Req 8.6): an HS256 JWT signed with
// the API key secret, issued by the API key, with only an identity and the
// grant voice.incoming.allow, expiring 15 minutes after issue.
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_TTL_S, voiceAccessToken } from '../src/calls/access-token.ts';

const input = {
  accountSid: `AC${'a'.repeat(32)}`,
  apiKeySid: `SK${'b'.repeat(32)}`,
  apiKeySecret: 'c'.repeat(32),
  identity: `user_${'d'.repeat(32)}`,
  nowS: 1_800_000_000.7,
};

function part(token: string, index: number): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[index] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('voiceAccessToken', () => {
  it('is an HS256 JWT signed with the API key secret', () => {
    const token = voiceAccessToken(input);
    const [header = '', payload = '', signature = ''] = token.split('.');
    expect(part(token, 0)).toEqual({ typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' });
    expect(signature).toBe(createHmac('sha256', input.apiKeySecret).update(`${header}.${payload}`).digest('base64url'));
    expect(signature).not.toBe(createHmac('sha256', 'x'.repeat(32)).update(`${header}.${payload}`).digest('base64url'));
  });

  it('is issued by the API key, holds only the incoming-call grant and expires after 15 minutes', () => {
    const payload = part(voiceAccessToken(input), 1);
    expect(payload.iss).toBe(input.apiKeySid);
    expect(payload.sub).toBe(input.accountSid);
    expect(payload.grants).toEqual({ identity: input.identity, voice: { incoming: { allow: true } } });
    expect(ACCESS_TOKEN_TTL_S).toBe(900);
    expect(payload.nbf).toBe(1_800_000_000);
    expect(payload.exp).toBe(1_800_000_000 + 900);
  });

  it('carries neither the secret nor an outgoing grant', () => {
    const token = voiceAccessToken(input);
    const decoded = `${JSON.stringify(part(token, 0))}${JSON.stringify(part(token, 1))}`;
    expect(decoded).not.toContain(input.apiKeySecret);
    expect(decoded).not.toContain('outgoing');
  });
});
