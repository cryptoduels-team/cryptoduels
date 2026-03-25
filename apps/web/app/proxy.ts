/**
 * apps/web/app/proxy.ts — Next.js 16 request proxy (replaces middleware.ts)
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
 *
 * NOTE: Auth logic must NOT live here — use Layouts or Route Handlers instead.
 * CVE-2025-29927: middleware.ts was deprecated; proxy.ts runs on Node.js (not
 * Edge Runtime) and is the safe replacement.
 */
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  // HDR-1: Generate a fresh cryptographic nonce for each request.
  // Buffer.from(uuid).toString('base64') produces a URL-safe nonce that the
  // browser will accept on script/style tags with matching nonce attributes.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isProd = process.env.NODE_ENV === 'production';

  // Build connect-src based on environment.
  // Dev: allow local WS/HTTP servers (Turbopack HMR, local worker).
  // Prod: only production WS endpoint + Ronin RPC + Sentry tunnel.
  const connectSrcExtra = isProd
    ? [
        process.env.NEXT_PUBLIC_WS_URL ?? 'wss://ws.cryptoduels.gg',
        'https://api.roninchain.com',
        'https://explorer.roninchain.com',
        // Sentry tunnel — same origin route, already covered by 'self'
      ].join(' ')
    : 'ws://localhost:* http://localhost:* wss://localhost:*';

  // HDR-1: Strict nonce-based CSP.
  // - script-src: nonce + strict-dynamic (trusted scripts can load more scripts).
  //   unsafe-eval is dev-only (Turbopack HMR requires it).
  // - style-src: unsafe-inline retained for Tailwind CSS v4 runtime styles.
  //   A future migration to CSS Modules or build-time extraction could remove it.
  // - img-src: blob/data for wallet avatars; Ronin app for chain explorer images.
  // - upgrade-insecure-requests: prod-only (would break local HTTP dev server).
  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? '' : " 'unsafe-eval'"}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: https://app.roninchain.com`,
    `font-src 'self'`,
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

  // Pass nonce to Server Components via request header.
  // layout.tsx reads x-nonce via `headers()` to stamp <script> tags.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // HDR-1: Enforce CSP on the response (browser only reads response headers).
  response.headers.set('Content-Security-Policy', csp);

  // HDR-2: HSTS — 2 years, include subdomains, preload list eligible.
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
  // Note: Cross-Origin-Embedder-Policy: require-corp would enable SharedArrayBuffer
  // but breaks some wallet SDKs — evaluate separately before enabling.
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');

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
