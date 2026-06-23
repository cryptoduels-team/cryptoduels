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
import crypto from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { buildConnectSrcExtra } from '@/lib/csp';

export default function proxy(request: NextRequest) {
  // HDR-1: Generate a fresh cryptographic nonce for each request.
  // 16 bytes = 128 bits CSPRNG (OWASP minimum) — explicit over crypto.randomUUID() (122 bits).
  const nonce = crypto.randomBytes(16).toString('base64');
  const isProd = process.env.NODE_ENV === 'production';
  // @security Integration tests run a PRODUCTION build (`next start`) to
  // avoid the dev-mode wagmi disconnect cycle (engram-#1102), but they need
  // to talk to local services (hardhat RPC :8545, wallet-bridges :890x/891x).
  // NEXT_PUBLIC_INTEGRATION_MODE=true is set by start-frontend{,.saigon}.mjs
  // and tells the CSP to keep localhost in connect-src. The HARD GUARD below
  // enforces that this NEVER applies on Vercel deployments AND requires an
  // additional server-only ALLOW_INTEGRATION_MODE=1 flag, so a mis-set
  // NEXT_PUBLIC_* alone cannot weaken production security.
  const isIntegration = process.env.NEXT_PUBLIC_INTEGRATION_MODE === 'true';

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
  const wsUrl = (process.env.NEXT_PUBLIC_WS_URL ?? 'wss://ws.cryptoduels.gg').trim();

  // Build connect-src based on environment (see src/lib/csp.ts).
  const connectSrcExtra = buildConnectSrcExtra(isProd, isIntegration, wsUrl);

  // HDR-1: Strict nonce-based CSP.
  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'inline-speculation-rules'${isProd ? '' : " 'unsafe-eval'"}`,
    `worker-src 'self'`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: https://app.roninchain.com`,
    `font-src 'self' https://fonts.gstatic.com`,
    `connect-src 'self' ${connectSrcExtra}`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    isProd ? `upgrade-insecure-requests` : '',
    isProd ? `report-uri /monitoring` : '',
  ]
    .filter(Boolean)
    .join('; ');

  // HDR-1a: Trusted Types — report-only rollout (Baseline cross-browser Feb 2026).
  // Blocks DOM-API-driven XSS (innerHTML, script.src, etc.) that bypasses nonce CSP.
  // Start as Report-Only to detect violations in production traffic without blocking.
  const trustedTypesCsp =
    `trusted-types default react react-dom dompurify; require-trusted-types-for 'script'`;

  // Pass nonce to Server Components via request header.
  // layout.tsx reads x-nonce via `headers()` to stamp <script> tags.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // HDR-1: Enforce CSP on the response (browser only reads response headers).
  response.headers.set('Content-Security-Policy', csp);

  // HDR-1a: Trusted Types as Content-Security-Policy-Report-Only — detects violations
  // without blocking. Switch to enforcing Content-Security-Policy once clean.
  response.headers.set('Content-Security-Policy-Report-Only', trustedTypesCsp);

  // HDR-2: HSTS — 2 years, includeSubDomains + preload for HSTS preload list eligibility.
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');

  // HDR-3: Prevent browsers from MIME-sniffing a response away from declared type.
  response.headers.set('X-Content-Type-Options', 'nosniff');

  // HDR-4: Send full URL only to same-origin; send origin only to HTTPS cross-origin.
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  // HDR-5: Belt-and-suspenders with frame-ancestors 'none' in CSP.
  response.headers.set('X-Frame-Options', 'DENY');

  // HDR-6: Disable dangerous browser APIs not used by CryptoDuels.
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), payment=(), geolocation=(), usb=()',
  );

  // HDR-7: Prevent other origins from retaining a reference to this window.
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');

  // HDR-8: Block cross-origin reads of our resources (images, scripts, etc.).
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');

  // HDR-9: Isolate browsing context — credentialless allows third-party scripts (Sentry, Analytics).
  response.headers.set('Cross-Origin-Embedder-Policy', 'credentialless');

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
