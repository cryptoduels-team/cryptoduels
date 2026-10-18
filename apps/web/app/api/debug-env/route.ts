/**
 * Debug route to inspect baked-in NEXT_PUBLIC_* values at runtime.
 *
 * @security Dev-only route — returns 404 in production to prevent information
 * disclosure. Returns set/not-set status ONLY for NEXT_PUBLIC_* variables;
 * no actual values or operational metadata are exposed.
 */

import { headers } from 'next/headers';
import { webEnv } from '@/config/env.server';
import {
  createDistributedLimiter,
  getClientIp,
  toRateLimitedResponse,
} from '@/shared/lib/rate-limit';

/**
 * Debug endpoint rate-limited: 3 requests per 60s per IP.
 * Prevents abuse of debug info in development.
 *
 * Delegates to the worker's GCRA over Redis when the gateway is
 * configured; otherwise falls back to the in-memory limiter.
 */
const debugLimiter = createDistributedLimiter({
  limit: 3,
  windowMs: 60_000,
  name: 'debug-env',
});

export async function GET(): Promise<Response> {
  const headersList = await headers();
  const ip = getClientIp(headersList);
  const result = await debugLimiter.limit(`debug-env:${ip}`);

  if (!result.success) {
    const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1_000));
    return Response.json(
      { error: 'Demasiadas peticiones. Espera unos segundos.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSeconds),
          'X-RateLimit-Limit': '3',
          'X-RateLimit-Remaining': '0',
        },
      },
    );
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    return new Response('Not Found', { status: 404 });
  }

  return Response.json({
    VAULT_ADDRESS: webEnv.NEXT_PUBLIC_VAULT_ADDRESS ? 'SET' : 'NOT_SET',
    USDC_ADDRESS: webEnv.NEXT_PUBLIC_USDC_ADDRESS ? 'SET' : 'NOT_SET',
    CHAIN_ID: webEnv.NEXT_PUBLIC_CHAIN_ID ? 'SET' : 'NOT_SET',
    MOCK_MODE: webEnv.NEXT_PUBLIC_MOCK_MODE ? 'SET' : 'NOT_SET',
    WAYPOINT_CLIENT_ID: webEnv.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ? 'SET' : 'NOT_SET',
    WC_PROJECT_ID: webEnv.NEXT_PUBLIC_WC_PROJECT_ID ? 'SET' : 'NOT_SET',
    WS_URL: webEnv.NEXT_PUBLIC_WS_URL ? 'SET' : 'NOT_SET',
  });
}
