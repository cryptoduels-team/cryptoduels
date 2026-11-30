import { randomBytes } from 'node:crypto';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { createDistributedLimiter, getClientIp } from '@/shared/lib/rate-limit';

/**
 * SIWE nonce endpoint.
 *
 * Rate-limited: 5 requests per 60s per IP (sliding window) — protects
 * against brute-force nonce exhaustion.
 *
 * Delegates to the worker's GCRA over Redis when the gateway is
 * configured; otherwise falls back to the in-memory limiter.
 */
const nonceLimiter = createDistributedLimiter({
  limit: 5,
  windowMs: 60_000,
  name: 'nonce',
});

export async function GET(): Promise<Response> {
  const headersList = await headers();
  const ip = getClientIp(headersList);
  const result = await nonceLimiter.limit(`nonce:${ip}`);

  if (!result.success) {
    const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1_000));
    return NextResponse.json(
      { error: 'Demasiadas peticiones. Espera unos segundos.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSeconds),
          'X-RateLimit-Limit': '5',
          'X-RateLimit-Remaining': '0',
        },
      },
    );
  }

  // Fresh entropy, never viem's generateSiweNonce: under the 2.57.x pin its
  // uid(96) produced consecutive nonces sharing 95/96 characters (fixed
  // upstream in 2.58.0). Same pattern as the worker's NonceManager —
  // randomBytes(16) there, 32 bytes here for the HTTP surface — per the
  // siwe-authentication rule: Nunca generateSiweNonce.
  const nonce = randomBytes(32).toString('hex');

  return NextResponse.json({ nonce });
}
