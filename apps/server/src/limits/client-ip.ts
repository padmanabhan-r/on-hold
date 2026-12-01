// The caller's IP address for the per-IP Cap and the rate limits. The server
// is reached only through one proxy, and only that proxy's header is
// trusted, so a caller can't pick their own address to dodge a cap:
// - `cloudflare` (the laptop behind a Cloudflare tunnel): CF-Connecting-IP;
// - `proxy` (the deployed server behind its own reverse proxy, Caddy): the
//   last entry of X-Forwarded-For, the one the proxy added. Caddy trusts no
//   upstream proxy, so it replaces whatever X-Forwarded-For the caller sent
//   with the caller's own address; the last entry would be the proxy's even
//   if it appended instead.
// https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults
// Kept in memory and in the counters only, never logged.
import type { IncomingMessage } from 'node:http';

export type TrustedProxy = 'cloudflare' | 'proxy';

export function clientIpFor(proxy: TrustedProxy): (req: IncomingMessage) => string {
  return (req) => {
    if (proxy === 'cloudflare') {
      const cf = req.headers['cf-connecting-ip'];
      if (typeof cf === 'string' && cf.trim() !== '') return cf.trim();
    } else {
      const forwarded = req.headers['x-forwarded-for'];
      const last = typeof forwarded === 'string' ? forwarded.split(',').at(-1)?.trim() : undefined;
      if (last !== undefined && last !== '') return last;
    }
    return req.socket.remoteAddress ?? 'unknown';
  };
}

// The laptop's tunnel, as before deploy.
export const clientIp = clientIpFor('cloudflare');
