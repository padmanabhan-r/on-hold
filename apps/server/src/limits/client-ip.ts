// The caller's IP address for the per-IP Cap and the rate limits. The server
// is reached only through one proxy, and only that proxy's header is
// trusted, so a caller can't pick their own address to dodge a cap:
// - `cloudflare` (the laptop behind a Cloudflare tunnel): CF-Connecting-IP;
// - `alb` (the deployed task behind the load balancer): the last entry of
//   X-Forwarded-For, the one the load balancer added. Entries before it are
//   whatever the caller sent.
// https://docs.aws.amazon.com/elasticloadbalancing/latest/application/x-forwarded-headers.html
// Kept in memory and in the counters only, never logged.
import type { IncomingMessage } from 'node:http';

export type TrustedProxy = 'cloudflare' | 'alb';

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
