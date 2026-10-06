/**
 * apps/web/proxy.ts — Next.js 16 request proxy (replaces middleware.ts)
 *
 * Security headers applied per-request:
 *
 *   HDR-1  Content-Security-Policy   Nonce-based strict CSP, strict-dynamic,
 *                                    no unsafe-inline scripts in production.
 *   HDR-2  Strict-Transport-Security HSTS 2 years + preload list eligibility.
 *   HDR-3  X-Content-Type-Options    Prevent MIME-type sniffing attacks.
 *   HDR-4  Referrer-Policy           Leak minimal referrer to third parties.
 *   HDR-5  X-Frame-Options           Belt-and-suspenders with frame-ancestors.
 *   HDR-6  Permissions-Policy        Disable dangerous browser APIs.
 *   HDR-7  Cross-Origin-Opener-Policy  Isolate browsing context from opener.
 *   HDR-8  Cross-Origin-Resource-Policy  Block cross-origin resource reads.
 *   HDR-9  Cross-Origin-Embedder-Policy Credentialless — isolate without breaking 3P scripts.
 *
 * NOTE: Auth logic must NOT live here — use Layouts or Route Handlers instead.
 * CVE-2025-29927: middleware.ts was deprecated; proxy.ts runs on Node.js (not
 * Edge Runtime) and is the safe replacement.
 */
import { type NextRequest, NextResponse } from 'next/server';
import { webEnv } from '@/config/env.server';
import { buildCsp, sanitizeNonce } from '@/security/csp/csp-config';
import { STATIC_HEADERS } from '@/shared/lib/security-headers';

function applyStaticHeaders(res: Response, headers: Record<string, string>): void {
  for (const [key, value] of Object.entries(headers)) {
    res.headers.set(key, value);
  }
}

export default async function proxy(request: NextRequest) {
  const isProd = process.env.NODE_ENV === 'production';
  // @security Integration tests run a PRODUCTION build (`next start`) to
  // avoid the dev-mode wagmi disconnect cycle (engram-#1102), but they need
  // to talk to local services (hardhat RPC :8545, wallet-bridges :890x/891x).
  // NEXT_PUBLIC_INTEGRATION_MODE=true is set by start-frontend{,.saigon}.mjs
  // and tells the CSP to keep localhost in connect-src. The HARD GUARD below
  // enforces that this NEVER applies on Vercel deployments AND requires an
  // additional server-only ALLOW_INTEGRATION_MODE=1 flag, so a mis-set
  // NEXT_PUBLIC_* alone cannot weaken production security.
  const isIntegration = webEnv.NEXT_PUBLIC_INTEGRATION_MODE;

  // @security HARD GUARD: prevent NEXT_PUBLIC_INTEGRATION_MODE from leaking
  // into a real production deployment. On Vercel (`VERCEL=1`) the flag must
  // never relax the CSP — if a misconfiguration sets it, we throw at request
  // time, breaking the response loudly rather than silently weakening
  // security. Local production builds (next start outside Vercel) also
  // require the flag to NOT be set unless the operator opts in by setting
  // `ALLOW_INTEGRATION_MODE=1` (used by start-frontend{,.saigon}.mjs).
  if (isIntegration && isProd) {
    if (process.env.VERCEL === '1') {
      throw new Error(
        '[proxy] SECURITY: NEXT_PUBLIC_INTEGRATION_MODE must NEVER be set on Vercel deployments. ' +
          'Remove the env var from the project settings.',
      );
    }
    if (process.env.ALLOW_INTEGRATION_MODE !== '1') {
      throw new Error(
        '[proxy] SECURITY: NEXT_PUBLIC_INTEGRATION_MODE=true requires ALLOW_INTEGRATION_MODE=1 ' +
          'in production runtime. Both flags should be set ONLY by ' +
          'scripts/e2e-integration/start-frontend{,.saigon}.mjs.',
      );
    }
  }

  // @security Trim env var values — Vercel CLI `echo "val" | vercel env add` can
  // inject trailing newlines. A newline in an HTTP header value causes the entire
  // serverless function to crash with 500 (HTTP header injection / response splitting).
  const wsUrl = webEnv.NEXT_PUBLIC_WS_URL.trim();

  // HDR-1: Build CSP with per-request nonce.
  const {
    nonce: generatedNonce,
    cspHeader,
    trustedTypesReportOnly,
  } = await buildCsp(isProd, isIntegration, wsUrl);

  // @security Defense-in-depth: the nonce is generated locally (128-bit CSPRNG),
  // never taken from request headers, but validate its charset before it is
  // embedded in headers. This blocks header injection / CSP nonce cache
  // poisoning (CVE-2026-44581 class) if the generator ever changes.
  const nonce = sanitizeNonce(generatedNonce);

  // Pass nonce to Server Components via request header.
  // layout.tsx reads x-nonce via `headers()` to stamp <script> tags.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // HDR-1: Enforce CSP on the response (browser only reads response headers).
  // Includes Trusted Types directives (require-trusted-types-for 'script') appended
  // to the CSP header — single set, no overwrite.
  response.headers.set('Content-Security-Policy', `${cspHeader}; ${trustedTypesReportOnly}`);

  // HDR-2 to HDR-9: Static security headers from shared config.
  applyStaticHeaders(response, STATIC_HEADERS);

  return response;
}

export const config = {
  matcher: [
    // Apply to all paths except:
    //   _next/static — compiled assets (no HTML, no nonce needed)
    //   _next/image  — image optimization endpoint
    //   favicon.ico, icon, apple-icon, manifest.json — static PWA assets
    //   monitoring   — Sentry tunnel route (must not be intercepted)
    '/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.json|monitoring).*)',
  ],
};
