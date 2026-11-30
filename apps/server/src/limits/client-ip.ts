// The caller's IP address for the per-IP Cap and the rate limits. The server
// listens on 127.0.0.1 only, so every outside request comes through the
// tunnel (Cloudflare sets CF-Connecting-IP) or, once deployed, the load
// balancer (X-Forwarded-For, first entry). Kept in memory only, never logged.
import type { IncomingMessage } from 'node:http';

export function clientIp(req: IncomingMessage): string {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim() !== '') return cf.trim();
  const forwarded = req.headers['x-forwarded-for'];
  const first = typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : undefined;
  if (first !== undefined && first !== '') return first;
  return req.socket.remoteAddress ?? 'unknown';
}
