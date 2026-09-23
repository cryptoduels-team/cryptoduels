import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { generateSiweNonce } from 'viem/siwe';
import {
  createSlidingWindowLimiter,
  getClientIp,
  toRateLimitedResponse,
} from '@/shared/lib/rate-limit';

/**
 * SIWE nonce endpoint.
 *
 * Rate-limited: 5 requests per 60s per IP (sliding window) — protects
 * against brute-force nonce exhaustion.
 */
const nonceLimiter = createSlidingWindowLimiter(5, 60_000);

export async function GET(): Promise<Response> {
  const headersList = await headers();
  const ip = getClientIp(headersList);
  const result = nonceLimiter.limit(ip);

  if (!result.success) {
    const [response, headersInit] = toRateLimitedResponse(result);
    return NextResponse.json(response.body, {
      status: 429,
      headers: headersInit,
    });
  }

  const nonce = generateSiweNonce();

  return NextResponse.json({ nonce });
}
