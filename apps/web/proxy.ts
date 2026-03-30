/**
 * apps/web/proxy.ts — Next.js 16 request proxy (replaces middleware.ts)
 *
 * MINIMAL VERSION for Vercel 500 diagnosis.
 * If this works, the issue is in the CSP/header logic, not the proxy mechanism.
 */
import { NextResponse, type NextRequest } from 'next/server';

export default function proxy(request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.json|monitoring).*)',
  ],
};
