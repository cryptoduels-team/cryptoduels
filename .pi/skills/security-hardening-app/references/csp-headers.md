# CSP Headers (Next.js 16 `proxy.ts`)

Next.js 16 renames `middleware.ts` → `proxy.ts`. Nonce-based CSP requires
dynamic rendering (proxy generates a fresh nonce per request). Next.js
automatically extracts the nonce from the CSP header and applies it to
framework-generated `<script>` and `<style>` tags during SSR.

**CSP Level 3 — deprecated directives (MDN, 2026):**
- `report-uri` → use `report-to` instead ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/report-uri))
- `block-all-mixed-content` is deprecated — browsers already block mixed content by default ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/block-all-mixed-content))
- `X-Frame-Options` superseded by CSP `frame-ancestors` ([Next.js docs 16.3.4](https://nextjs.org/docs/app/guides/content-security-policy))
- `Feature-Policy` renamed to `Permissions-Policy` ([Next.js docs 16.3.4](https://nextjs.org/docs/app/guides/content-security-policy))

**CSP Level 3 — new directives (2026):**
- `wasm-unsafe-eval`: allows WebAssembly evaluation in CSP ([MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/wasm-unsafe-eval))
- `report-to`: structured CSP reporting endpoint ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/report-to))
- `require-trusted-types-for 'script'`: enforces Trusted Types at DOM XSS injection sinks ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/require-trusted-types-for))

**CSP must be set in DUAL places** (Next.js 16.3.5 docs): both `requestHeaders` AND `responseHeaders` in `proxy.ts`. This ensures CSP is applied regardless of rendering mode. [source](https://nextjs.org/docs/app/guides/content-security-policy)

**CryptoDuels-specific directives:**
- `connect-src`: must allow `wss://ws.cryptoduels.gg` (worker) + Ronin RPC + WalletConnect relay
- `script-src`: nonce + `strict-dynamic`; no `unsafe-inline`; `'unsafe-eval'` in dev only
- `style-src`: nonce in production; `'unsafe-inline'` in dev (HMR injects styles without nonce)
- `frame-ancestors 'none'`: no embedding
- `upgrade-insecure-requests` in production only

**Security boundary clarification**: `proxy.ts` is the right place for nonce generation and security headers, but it is **not** a security boundary — it runs at the edge before routing, and can be bypassed. Actual auth/authorization checks MUST live in Route Handlers, Server Actions, and your Data Access Layer. See CVE-2025-29927 (middleware bypass) for the canonical failure mode.

**Known caveats (Next.js 16.2+):**
- `cacheComponents` is **incompatible** with nonce-based CSP
- SRI is Webpack-only, not supported with Turbopack (default in Next.js 16)
- All pages using nonces must be dynamically rendered (no ISR/SSG)

**July 2026 Security Release Program** — Next.js announced a formal monthly
scheduled security release program ([source](https://nextjs.org/blog/next-security-release-program)).
The first programmatic release was July 21, 2026 as **v16.2.11**, covering
**4 high + 5 medium vulnerabilities**. A follow-up patch was released July 25,
2026 as **v16.2.12** (TypeScript 7 support + doc fixes, no security changes).
All Next.js deployments must stay on `>=16.3.8` (minimum for all 16.3.x security hardening through Sep 30).

v16.2.11 — 4 HIGH + 5 MEDIUM CVEs (full catalog above) plus all subsequent security patches through 16.3.8 (latest, Sep 30) ([source](https://github.com/vercel/next.js/releases/tag/v16.2.11)).

**HIGH:**

- **CVE-2026-64641** — DoS in App Router via Server Actions crafted requests (CPU exhaustion).
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-m99w-x7hf-7vfj)
  CryptoDuels impact: uses SIWE/JWT, not Server Actions for state changes. Informational but keep patched.
- **CVE-2026-64642** — Middleware/Proxy bypass in App Router apps using Turbopack + single locale `i18n.locales`.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-6gpp-xcg3-4w24)
  CryptoDuels impact: uses `proxy.ts` as middleware. If `i18n.locales` has single locale → auth check can be bypassed. **REVIEW REQUIRED.**
- **CVE-2026-64645** — SSRF in `rewrites()`/`redirects()` via attacker-controlled destination hostname.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-p9j2-gv94-2wf4)
  CryptoDuels impact: review `next.config.ts` for any dynamic rewrites/redirects.
- **CVE-2026-64649** — SSRF in Server Actions on custom servers.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-89xv-2m56-2m9x)
  CryptoDuels impact: uses standard Next.js server, not custom. Informational.

**MEDIUM:**

- **CVE-2026-64644** — DoS in Image Optimization API via SVGs.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-q8wf-6r8g-63ch)
- **CVE-2026-64646** — Unbounded Server Action payload in Edge runtime.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-4c39-4ccg-62r3)
- **CVE-2026-64643** — Unauthenticated disclosure of internal Server Function endpoints.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-955p-x3mx-jcvp)
- **CVE-2026-64648** — Cache confusion of response bodies for requests with body.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-68g3-v927-f742)
- **CVE-2026-64647** — Cache confusion with invalid UTF-8 byte sequences in body.
  [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-4633-3j49-mh5q)

**Next.js 16.3.0 (Aug 3, 2026)** — Major release with security improvements:

- **CVE-2025-13465** — Prototype pollution in lodash. Patched in Next.js 16.3.0
  via vendored lodash update to 4.18.1. CryptoDuels impact: transitive dependency.
  **Upgrade to `>=16.3.0`**. [source](https://github.com/vercel/next.js/releases/tag/v16.3.0)
- **`validateRSCRequestHeaders`** (default: on) — Prevents RSC-specific header
  injection via `_headersRsc`, `_headersRscPath`, `_headersRscQuery` headers.
  CryptoDuels impact: does not use custom RSC headers. **No action required** —
  but verify if any custom RSC header manipulation is added later. Without this
  guard, an attacker could inject arbitrary headers into RSC flight responses
  (header smuggling, cookie injection, CSP bypass).
  [source](https://github.com/vercel/next.js/releases/tag/v16.3.0)

**Next.js 16.3.3 (Aug 25, 2026) — CRITICAL SECURITY RELEASE** ([source](https://github.com/vercel/next.js/releases/tag/v16.3.3)):

**RCE — Windows-hosted servers:** Unauthenticated RCE on Windows. Any remote attacker can execute arbitrary code on Windows-hosted Next.js servers. **UPGRADE IMMEDIATELY** if deploying on Windows.
**RCE — Image Optimization API (AVIF):** Unauthenticated RCE in the Image Optimization API when AVIF files are used. An attacker can craft malicious AVIF images to trigger arbitrary code execution. **AVIF was disabled in 16.3.3 as a temporary mitigation.**

**Next.js 16.3.4 (Sep 1, 2026)** — AVIF re-enabled ([source](https://github.com/vercel/next.js/releases/tag/v16.3.4)):
Fixes the underlying RCE in Image Optimization and re-enables AVIF support.

**Next.js 16.3.5 (Sep 13, 2026)** — Patch ([source](https://github.com/vercel/next.js/releases/tag/v16.3.5)):
Security and stability patch.

**Next.js 16.3.6 (Sep 22, 2026) — CRITICAL SECURITY FIX** ([source](https://github.com/vercel/next.js/releases/tag/v16.3.6), [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j)):
- **GHSA-vcvr-r3jv-pc5j** — Remote Code Execution in `next/og` `ImageResponse`. An attacker who controls the image content or the props passed to `ImageResponse` can execute arbitrary code on the server. **CryptoDuels impact: CRITICAL** — the project uses `next/og`'s `ImageResponse` in three files: `app/icon.tsx`, `app/apple-icon.tsx`, and `app/opengraph-image.tsx` (all generate static branding images with trusted content, but the vulnerability is on the server side and must be patched). **Upgrade to `>=16.3.6` mandatory.**

**Next.js 16.3.8 (Sep 30, 2026) — SECURITY RELEASE** ([source](https://github.com/vercel/next.js/releases/tag/v16.3.8), [security advisory index](https://github.com/vercel/next.js/security/advisories)):
- **GHSA-cjq9-62q9-8jv4** (HIGH) — SSRF via Image Optimization. An attacker can craft a request to the Image Optimization API that triggers an SSRF to internal network resources. [GHSA](https://github.com/vercel/next.js/security/advisories/GHSA-cjq9-62q9-8jv4) **CryptoDuels impact: LOW** — the project uses `next/og`'s `ImageResponse` in three files: `app/icon.tsx`, `app/apple-icon.tsx`, and `app/opengraph-image.tsx` (all generate static branding images with no user-controlled URLs; SSRF vector does not apply to the static optimization pipeline). Upgrade to `>=16.3.8` mandatory.
- **GHSA-f87g-xv8r-7p7x** (MEDIUM) — Information disclosure via Image Optimization metadata routes through `dynamicParams: 'auto'` / `'error'` bypass. **CryptoDuels impact: LOW** — all image routes are static (`dynamic: 'force-static'`), no `dynamicParams` usage.
- **GHSA-4jqv-mc3x-m676** (MEDIUM) — Cache poisoning of SSG/ISR pages. An attacker can craft requests that poison the cache for static/internally-rendered pages. **CryptoDuels impact: LOW** — PPR mode, limited ISR usage.
- **GHSA-mcj8-r9mp-w47p** (MEDIUM) — Draft Mode cache leak via pending `use cache` fill. **CryptoDuels impact: NOT APPLICABLE** — CryptoDuels does not use Next.js Draft Mode.
- **GHSA-3w37-wq28-93x7** (MEDIUM) — Cache leak in root params of nested `use cache` directives. **CryptoDuels impact: LOW** — limited `use cache` usage pattern.
- **GHSA-h694-7cp9-m8p3** (LOW) — Information disclosure via MCP endpoint on the development server only. **CryptoDuels impact: NOT APPLICABLE** — dev server only.

All Next.js deployments must stay on `>=16.3.8` to include AVIF RCE fix, next/og RCE fix, and
6 CVEs from 16.3.8 security release. **November 2026 (v16.4.5, Nov 10)** adds 7 moderate advisories
(see below). Stay on `>=16.4.5`.

### November 2026 Security Release (v16.4.5, 2026-11-10)

All 7 advisories are **Moderate** severity. Verified via [v16.4.5 release notes](https://github.com/vercel/next.js/releases/tag/v16.4.5).

| GHSA | Advisory | CryptoDuels impact |
|------|----------|--------------------|
| GHSA-mfr8-8qww-v76h | Cross-tenant info disclosure in `use cache` via `unstable_cache()` | **NOT APPLICABLE** — project has zero `use cache` / `unstable_cache` usage in `apps/web`. |
| GHSA-vc7v-qv4w-wrv8 | Cache leak across root param values in nested `use cache` | **NOT APPLICABLE** — no `use cache` usage. |
| GHSA-vvgp-ww4w-46vf | Cache poisoning of shared fallback shells in Cache Components via placeholder route params | **NOT APPLICABLE** — PPR/cacheComponents disabled. |
| GHSA-rhh4-g77r-r9qj | Cross-user cache disclosure/poisoning in `use cache` with binary args | **NOT APPLICABLE** — no `use cache` usage. |
| GHSA-pc58-hwjq-p385 | Cross-client response injection via HTTP/1.1 pipelining (self-hosted) | **LOW** — CryptoDuels deploys on Vercel (not self-hosted), but bump recommended. |
| GHSA-7qx7-33qx-rqx2 | SVG rejection bypass in `/_next/image` when `dangerouslyAllowSVG: false` | **LOW** — project uses `next/og` `ImageResponse` for static branding only, not `next/image`. |
| GHSA-f3mh-rxg3-f5g2 | HttpOnly cookie exposure via `x-middleware-set-cookie` in Edge runtime | **MODERATE** — project uses `ImageResponse` in `app/icon.tsx`, `app/apple-icon.tsx`,
  `app/opengraph-image.tsx` (Edge runtime). Internal header could leak cookie footprint.
  Fix applied in v16.4.5. **Bump to `>=16.4.5`.** |

All Next.js deployments must stay on `>=16.4.5` (latest stable v16.4.6 also includes these).

**SRI (Subresource Integrity) experimental**: Available as an alternative to nonces for CSP. [source](https://nextjs.org/docs/app/guides/content-security-policy)

PPR (Partial Prerendering, introduced in Next.js 16.3) is **incompatible** with
nonce-based CSP via `cacheComponents` — the static shell generation does not
support dynamic nonce injection. CryptoDuels must remain on PPR-disabled mode.
[source](https://nextjs.org/blog/next-16-3-instant-navigations)

**Zod 4.6.7 (2026-10-12)** — Clean release after the supply-chain incident (6 malicious commits on git pushed by compromised credential never reached npm; registry publication migrated to `workflow_dispatch` + mandatory 2FA). No new CVEs or breaking changes. [npm info](https://www.npmjs.com/package/zod?activeTab=versions). CryptoDuels must stay on `>=4.6.7`.

**Nonce entropy (mandatory)**: MDN + OWASP require **minimum 128 bits** of CSPRNG
output. `crypto.randomBytes(16).toString('base64')` is the canonical pattern.
`crypto.randomUUID()` produces 122 effective bits — borderline acceptable, but
prefer `randomBytes(16)` for explicit 128-bit guarantee. NEVER reuse a nonce
across requests (OWASP WSTG explicitly tests for this).

**CSP Level 1/2 fallback**: Adding `'unsafe-inline' https:` after nonce + `strict-dynamic` is ignored by Level 3 browsers (nonce takes precedence) but provides a fallback for legacy browsers. OWASP confirms this does not weaken modern-browser protection. CryptoDuels opts out — Saigon/mainnet players use modern wallets/browsers.

Key pattern — generate nonce in `proxy.ts` via `crypto.randomBytes(16).toString('base64')` (128-bit OWASP minimum), pass via `x-nonce` request header so Server Components can read it via `(await headers()).get('x-nonce')`. Deploy `Content-Security-Policy-Report-Only` first, then switch to enforcing.

See `references/security-examples.md` → `csp-config.ts` for the full `buildCsp()` + `proxy.ts` implementation.
