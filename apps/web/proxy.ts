/**
 * apps/web/proxy.ts — Next.js 16 request proxy (replaces middleware.ts)
 *
 * INCREMENTAL TEST: nonce generation + basic headers.
 */
import { NextResponse, type NextRequest } from 'next/server';

export default function proxy(request: NextRequest) {
  // Test: nonce generation with Buffer
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // Basic security headers
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Frame-Options', 'DENY');

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.json|monitoring).*)',
  ],
};
