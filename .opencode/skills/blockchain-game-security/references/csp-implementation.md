# CSP Implementation — proxy.ts Example

Complete implementation of per-request CSP nonces in Next.js 16 App Router via `app/proxy.ts`.

> **Next.js 16 Note:** `middleware.ts` was deprecated after CVE-2025-29927 (middleware auth bypass
> under Edge Runtime). The replacement is `app/proxy.ts` — must be inside the `app/` directory.
> It runs on Node.js (not Edge Runtime) and uses `ProxyRequest`/`ProxyResponse` from `next/server`.
> Auth logic must NOT live in proxy.ts — use Layouts or Route Handlers for auth enforcement.

## Full proxy.ts with CSP

```ts
// apps/web/app/proxy.ts  (Next.js 16 — lives inside app/)
import { NextResponse, type NextRequest } from 'next/server'

const ALLOWED_ORIGINS = [
  'https://cryptoduels.gg',
  'https://www.cryptoduels.gg',
  // add preview URLs from Vercel as needed
]

export function middleware(request: NextRequest) {
  // 1. Generate a fresh nonce for each request
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')

  const isProd = process.env.NODE_ENV === 'production'

  // 2. Build CSP — strict-dynamic + nonce replaces unsafe-inline
  //    unsafe-eval allowed in dev only (React debugger needs it)
  const cspHeader = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? '' : " 'unsafe-eval'"}`,
    `style-src 'self' 'nonce-${nonce}'`,
    `img-src 'self' blob: data: https:`,
    `font-src 'self'`,
    `connect-src 'self' ${process.env.NEXT_PUBLIC_WS_URL ?? ''} https://api.roninchain.com`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `upgrade-insecure-requests`,
    isProd ? `report-uri /api/csp-report` : '',
  ].filter(Boolean).join('; ')

  // 3. Pass nonce to page via request header (readable in Server Components)
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', cspHeader)

  const response = NextResponse.next({ request: { headers: requestHeaders } })

  // 4. Set CSP on response too (enforced by browser)
  response.headers.set('Content-Security-Policy', cspHeader)

  // 5. Additional hardening headers
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), payment=(), geolocation=()')
  response.headers.set('X-Frame-Options', 'DENY') // belt-and-suspenders with frame-ancestors
  // 6. Cross-Origin isolation headers (HDR-5)
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  // Note: Cross-Origin-Embedder-Policy: require-corp would enable SharedArrayBuffer
  // but breaks some third-party scripts — evaluate before enabling

  return response
}

export const config = {
  matcher: [
    // Apply to all routes EXCEPT static files and Next internals
    '/((?!_next/static|_next/image|favicon.ico|api/csp-report).*)',
  ],
}
```

## Consuming nonce in Server Components

```ts
// app/layout.tsx
import { headers } from 'next/headers'

export default async function RootLayout({ children }) {
  const nonce = (await headers()).get('x-nonce') ?? ''

  return (
    <html>
      <head>
        {/* Scripts loaded by next/script use nonce automatically when passed */}
      </head>
      <body>{children}</body>
    </html>
  )
}
```

## Static pages caveat

Static pages (generated at build time) cannot use nonces (no request context).
For fully static pages, use `sha256` hashes instead:

```ts
// next.config.ts — for static pages only
const hash = crypto.createHash('sha256').update(inlineScript).digest('base64')
// script-src 'sha256-{hash}'
```

## CSP Violation Report endpoint

```ts
// app/api/csp-report/route.ts
export async function POST(req: Request) {
  const body = await req.json()
  // Log to Sentry or your structured logger
  console.error(JSON.stringify({ action: 'csp_violation', ...body['csp-report'] }))
  return new Response(null, { status: 204 })
}
```

## Quick validation

Test your CSP at:
- https://csp-evaluator.withgoogle.com/
- https://securityheaders.com/

Common failure: `script-src` missing `'strict-dynamic'` while also having `'nonce-...'` —
browsers that don't support strict-dynamic fall back to the nonce only, which is fine.
