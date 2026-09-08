---

name: security-hardening-app
description: >-
   Application-level security hardening for CryptoDuels. CSP headers
   for Next.js 16 (proxy.ts nonce-based, strict-dynamic, dual headers,
   CSP Level 3 deprecations/new directives), CORS and WebSocket
   origin validation (CSWSH prevention), per-connection token-bucket rate limiting,
   HTTP security headers, input sanitization with Zod 4.5 (full __proto__ removal,
   Unicode code point counting, stricter string formats, z.compile()/z.validate()
   for WS hot paths, .exactPartial(), JSON Schema __proto__ hardening),
   env var validation at startup, XSS/CSRF prevention, supply chain defense,
   OWASP Top 10:2025 alignment, Next.js 16.3.4 AVIF re-enabled + 2 CRITICAL RCEs,
   and security checklist.
   Triggers on CSP, CORS, security headers, rate limit, origin,
   sanitize, XSS, CSRF, Helmet, input validation, env validation.
trigger: "cuando se endurecen la seguridad de la aplicación web y el worker"
scope: shared
auto_invoke:
  - "Configuring security headers for Next.js"
  - "Setting up WebSocket origin validation"
  - "Implementing per-player rate limiting"
  - "Validating environment variables at startup"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/proxy.ts"
    - "**/middleware*"
    - "**/*security*"
    - "**/*cors*"
    - "**/*rate-limit*"
    - "**/next.config*"
  priority: 75
   updated: "2026-09-08"
   versions:
     nextjs: "16.3.4"
     ws: "8.21.3"
     zod: "4.5.4"
     owasp: "2025"
    trusted_types: "Baseline 2026-02 (Firefox + Safari + Chrome + Edge)"

---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/security-examples.md` — load only when needing concrete CSP, CORS, or rate limiting code examples
> - `references/operational-defense.md` — load only for supply chain, DDoS, OpSec, mock isolation, config freezing, or `connect-src` whitelist work
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Application Security Hardening

## Security Layers

```
Internet
  └─ CDN / Vercel Edge ────────── DDoS, bot filtering, geo-blocking
       └─ Next.js proxy.ts ───── CSP nonce, security headers, auth redirect
            └─ Next.js App ───── React auto-escape, no dangerouslySetInnerHTML
                 └─ Worker WS ── Origin validation, SIWE auth, rate limiting
                      └─ App logic ── Zod schema, Zod .transform() sanitize
                           └─ Blockchain ── On-chain invariants, VRF, USDC
```

Each layer defends independently. Never rely on a single layer.

## CryptoDuels Attack Surface

| Vector | Where | Mitigation |
|--------|-------|-----------|
| XSS via injected script | Frontend | CSP + nonce; React auto-escape |
| WS hijacking (cross-origin) | Worker WS | `Origin` header validation in upgrade handler |
| CSRF (cookie auth) | Worker HTTP | Not applicable — CryptoDuels uses JWT in first WS message |
| DDoS / message flood | Worker | Token-bucket rate limit per connection; IP connection cap |
| Replay attack (signed msgs) | Worker | SIWE nonce consumed on first use (see `siwe-authentication`) |
| Env var leakage | Both | Zod env schema + never log values; `NEXT_PUBLIC_` prefix only for safe vars |
| Injection via display name | Frontend | Sanitize RNS names before render; no `dangerouslySetInnerHTML` |
| Clickjacking | Frontend | `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` |
| MIME sniffing | Both | `X-Content-Type-Options: nosniff` |
| Info leakage via headers | Both | Remove `X-Powered-By`, `Server` headers |
| Supply chain (OWASP A03) | Both | `pnpm audit` in CI; lock file committed; Socket.dev |
| Exceptional conditions (OWASP A10) | Both | Zod `.safeParse` + structured error handling; never crash on bad input |

## CSP Headers (Next.js 16 `proxy.ts`)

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

**CSP must be set in DUAL places** (Next.js 16.3.4 docs): both `requestHeaders` AND `responseHeaders` in `proxy.ts`. This ensures CSP is applied regardless of rendering mode. [source](https://nextjs.org/docs/app/guides/content-security-policy)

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
All Next.js deployments must stay on `>=16.3.4` (current latest, Sep 1).

v16.2.11 — 4 HIGH + 5 MEDIUM CVEs ([source](https://github.com/vercel/next.js/releases/tag/v16.2.11)):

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
Fixes the underlying RCE in Image Optimization and re-enables AVIF support. **All deployments MUST use `>=16.3.4`** to have both the RCE fix AND AVIF support.

**SRI (Subresource Integrity) experimental**: Available as an alternative to nonces for CSP. [source](https://nextjs.org/docs/app/guides/content-security-policy)

PPR (Partial Prerendering, introduced in Next.js 16.3) is **incompatible** with
nonce-based CSP via `cacheComponents` — the static shell generation does not
support dynamic nonce injection. CryptoDuels must remain on PPR-disabled mode.
[source](https://nextjs.org/blog/next-16-3-instant-navigations)

**Nonce entropy (mandatory)**: MDN + OWASP require **minimum 128 bits** of CSPRNG
output. `crypto.randomBytes(16).toString('base64')` is the canonical pattern.
`crypto.randomUUID()` produces 122 effective bits — borderline acceptable, but
prefer `randomBytes(16)` for explicit 128-bit guarantee. NEVER reuse a nonce
across requests (OWASP WSTG explicitly tests for this).

**CSP Level 1/2 fallback**: Adding `'unsafe-inline' https:` after nonce + `strict-dynamic` is ignored by Level 3 browsers (nonce takes precedence) but provides a fallback for legacy browsers. OWASP confirms this does not weaken modern-browser protection. CryptoDuels opts out — Saigon/mainnet players use modern wallets/browsers.

Key pattern — generate nonce in `proxy.ts` via `crypto.randomBytes(16).toString('base64')` (128-bit OWASP minimum), pass via `x-nonce` request header so Server Components can read it via `(await headers()).get('x-nonce')`. Deploy `Content-Security-Policy-Report-Only` first, then switch to enforcing.

See `references/security-examples.md` → `csp-config.ts` for the full `buildCsp()` + `proxy.ts` implementation.

## WebSocket Library Security (ws 8.x)

CryptoDuels uses `ws 8.x` for WebSocket server/client. Security updates are critical.

**ws 8.21.0 (May 22, 2026)** — SECURITY FIX ([source](https://github.com/websockets/ws/releases/tag/8.21.0)):
- Introduced `maxBufferedChunks` and `maxFragments` options
- Fixed a **remote memory exhaustion DoS** vulnerability: a high volume of tiny fragments and data chunks could be sent by a peer, using modest network traffic, to crash a `ws` server or client due to OOM.
- Vulnerability responsibly disclosed by Nadav Magier.
- In vulnerable versions, the issue can be mitigated by lowering the value of the `maxPayload` option if possible.

**ws 8.21.1 (Jul 14, 2026)** — BUG FIXES ([source](https://github.com/websockets/ws/releases/tag/8.21.1)):
- **Empty fragments now counted toward the limit** — prevents bypass via empty fragment frames.
- **Default values of `maxBufferedChunks` and `maxFragments` reduced** — tighter defaults reduce blast radius of fragment-based attacks.

**CryptoDuels action items:**
- Ensure `ws` dependency pinned to `>=8.21.3` (minimum for permessage-deflate + DoS fixes)
- The `OriginValidator` class + `maxPayload: 4 * 1024` already provides defense-in-depth, but the `maxBufferedChunks`/`maxFragments` defaults are now tighter — verify no regression in legitimate high-chunk messages
- If upgrading from pre-8.21.0, the new options are not configurable — they use reduced defaults automatically

## HTTP Security Headers

Set in `proxy.ts` (dynamic routes) and `next.config.ts` `headers()` (static assets).

| Header | Value | Why |
|--------|-------|-----|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` | Force HTTPS |
| `X-Content-Type-Options` | `nosniff` | Block MIME sniffing |
| `X-Frame-Options` | `DENY` | Clickjacking fallback (CSP is primary) |
| `X-XSS-Protection` | `0` | Disabled — deprecated, rely on CSP instead |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Limit referrer leakage |
| `Permissions-Policy` | `camera=(), microphone=(), payment=(), geolocation=(), usb=()` | Disable unneeded APIs; keep in sync with `apps/web/src/lib/security-headers.ts` — omit `serial` (API not exposed) and `unload` (removed from Permissions-Policy spec, Chrome 121+, 2024) |
| `Cross-Origin-Opener-Policy` | `same-origin` | Process isolation |
| `Cross-Origin-Resource-Policy` | `same-origin` | Block cross-origin resource loads |

**Chess routes exception (cross-ref `chess-anti-cheat`)**: do NOT set
`Cross-Origin-Embedder-Policy: require-corp` on `/chess/*` routes. COOP+COEP
unlock `SharedArrayBuffer` (cross-origin isolated) which makes Stockfish WASM
threads available to **client-side cheaters**. The chess routes intentionally
stay non-isolated; analysis runs server-side only. COOP `same-origin` alone is
fine — only COEP+COOP together unlocks the threaded WASM cheating vector.

**Worker (raw `http`, no Helmet)**: The worker has no HTML surface. Add
`X-Content-Type-Options: nosniff` and remove `X-Powered-By` manually on HTTP
responses. Do NOT add `helmet` as a dependency — the worker is not an Express
app and the benefit does not justify the dependency.

## CORS Configuration

WebSocket does **not** use CORS — the browser does not enforce CORS on WS
upgrade requests. The sole defense is server-side `Origin` validation.

For any HTTP endpoints on the worker (health check, REST):
- Whitelist `https://cryptoduels.gg` only in production
- In dev: also allow `http://localhost:3000`
- Never use `origin: '*'` in production

```ts
const ALLOWED_ORIGINS = new Set(
  process.env.NODE_ENV === 'production'
    ? ['https://cryptoduels.gg']
    : ['https://cryptoduels.gg', 'http://localhost:3000']
);
```

See `references/security-examples.md` → `ws-origin-validator.ts` for the full `OriginValidator` class.

## WebSocket Origin Validation (CSWSH Prevention)

WebSocket handshake is HTTP; the browser sends the `Origin` header automatically.
The server **must** reject upgrades from unlisted origins — browsers cannot forge
this header, but non-browser tools can. Origin validation blocks **Cross-Site
WebSocket Hijacking (CSWSH)** — an attack where a malicious page opens a WS
connection using the victim's browser cookies/context.

**Recent CSWSH CVEs (2026) — same root cause**:
- **CVE-2026-34403** (nginx-ui, High CVSS 8.1 / NVD): `gorilla/websocket` Upgrader with
  `CheckOrigin` returning `true` unconditionally → attacker page hijacks admin sessions.
  Fixed in nginx-ui 2.3.5. [NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-34403)
- **CVE-2026-22689** (Mailpit, GHSA-524m-q5m7-79mm): `CheckOrigin: func() bool { return true }` →
  attacker reads emails of any developer running Mailpit locally. Fixed in Mailpit 1.28.2.
  [GHSA](https://github.com/advisories/GHSA-524m-q5m7-79mm)
- Pattern: both cases left the upgrader's origin check as a no-op. For `ws` (Node.js)
  the default is permissive — you MUST opt in. **Same lesson applies**: never deploy a
  WS server without an explicit origin allow-list.

**CryptoDuels implementation** — `OriginValidator` class (`apps/worker/src/auth/origin-validator.ts`):
- Exact matches + wildcard suffixes (`*.vercel.app`), domain-boundary-safe
- Env-driven (`config.allowedOrigins`), not hardcoded
- Wired in the `upgrade` event handler (NOT `verifyClient`) — allows IP rate limiting before WS handshake
- WS server: `noServer: true`, `maxPayload: 4 * 1024` (4 KB control JSON), `perMessageDeflate: false`
- IP cap: max 3 concurrent connections per IP, tracked in `connectionsByIp: Map<string, number>`

**Always use `wss://` (TLS 1.2+)** in production — never plain unencrypted WebSocket (`ws`, not `wss`).

See `references/security-examples.md` → `ws-origin-validator.ts` for full `OriginValidator` class.

## Per-Connection Rate Limiting (Worker)

**Implementation**: In-memory **token bucket** per WebSocket connection, not Redis.
Stored in a `WeakMap<WebSocket, Map<string, TokenBucket>>` — automatic GC cleanup
when the socket is garbage-collected. No Redis dependency required.

**Why token bucket (not sliding window)**: Token bucket allows short bursts
(capacity) while enforcing sustained rate (refillRate). Better UX for legitimate
players with bursty interactions. Redis sliding window is correct for persistent
per-player limits that survive reconnection — token bucket is correct for
per-connection real-time throttling.

**Actual message type names** (must match WS protocol):

| Message type | Capacity | Refill (tokens/s) |
|-------------|----------|------------------|
| `queue:join` | 3 | 1 |
| `queue:leave` | 3 | 1 |
| `duel:choose` | 2 | 1 |
| `_default` (catch-all) | 10 | 5 |

**Global limit**: 60 messages/60 s per connection (across all types). Checked after per-type.

On limit exceeded: send `{ type: 'error', code: 'RATE_LIMITED' }`. After 3 violations
(`MAX_VIOLATIONS = 3`): `ws.close(4003)`.

See `references/security-examples.md` → `rate-limiter.ts` for full token bucket implementation.

**Fail-open is NOT applicable here**: in-memory limiter never fails. If Redis-backed
persistent limiting is added in the future, fail-open is the correct policy
(availability > brief loss of rate limiting).

## Input Sanitization (Zod 4)

All WS messages validated with Zod 4 at the message router boundary — cross-ref
`data-validation-patterns` skill and `zod-4` skill for full patterns.

For XSS protection on string fields, consider `zod-xss-sanitizer` which extends
Zod with HTML sanitization (works with `sanitize-html` under the hood).

Additional rules for CryptoDuels:

| Data | Risk | Mitigation |
|------|------|-----------|
| Player display name (RNS) | HTML injection in lobby UI | `.transform(s => s.replace(/<[^>]*>/g, ''))` |
| Game type param | Enum injection | `z.enum(['coin_flip', 'dice', 'higher_lower'])` |
| Entry amount | Overflow / negative | `z.bigint().positive().max(MAX_ENTRY)` |
| WS message type | Unknown handler dispatch | `z.enum([...validTypes])` — reject unknown |

Use Zod `.strip()` (default) to drop unknown keys. Never use `.passthrough()` on untrusted input.

**Zod 4.4 prototype pollution fix**: `handleCatchall()` in `looseObject`/`passthrough`/`catchall` paths now skips `__proto__` keys from JSON input. Before 4.4, `JSON.parse('{"__proto__":{"isAdmin":true}}')` in a catchall would replace the result object's prototype. **Zod 4.5 completes this**: `__proto__` is now ALWAYS removed from all object/record parsers, schema declaration, and record key transforms — not just catchall paths. Ensure you're on Zod `>=4.5.0`.

**Zod 4.3.6 CVE-2026-6991 (Moderate)**: CUID data type handler in `regexes.ts`
vulnerable to SQL injection (CWE-74). Patched in 4.4.0. Ensure `zod@>=4.5.0`.

**Zod 4.4 breaking changes (important):**
- **CUID v1 deprecated**: `z.cuid()` generates CUID v1 strings. CUID v1 is
  deprecated (collision-prone). Use `z.cuid2()` for CUID v2 ([source](https://github.com/colinhacks/zod/pull/5880)).
- **`.merge()` throws when receiver has refinements** (breaking change since 4.4.0).
  Prefer `.extend()` for schema extension ([source](https://github.com/colinhacks/zod/pull/5856)).
- **`z.preprocess()` optionality behavior changed**: code relying on `preprocess` to
  preserve optionality may break. `z.preprocess()` no longer preserves the parent's
  optionality state ([source](https://github.com/colinhacks/zod/pull/5929)).
- **Empty unions no longer crash at construction** (previously threw, now returns
  invalid schema). Behavior change from 4.4.0 ([source](https://github.com/colinhacks/zod/pull/5869)).

**Zod 4.5 breaking changes (hardening — all improve security):**
- **`__proto__` ALWAYS removed** from object/record parsers, schema declaration, and
  record key transforms. The 4.4.0 fix was partial (catchall paths only); 4.5.0
  closes all remaining prototype pollution vectors. This is defense-in-depth — Zod
  now never permits `__proto__` key injection regardless of usage context.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`z.iso.datetime()` requires seconds** — minute-only formats are rejected (RFC 3339
  compliance). Timestamps without seconds now fail validation.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`.min()/.max()/.length()` count Unicode code points** instead of UTF-16 code units.
  Astral/emoji characters are now counted as single characters. Relevant for player
  display name length limits — `"🎮"` is now length 1, not 2.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **Stricter string formats**: `z.ipv6()`, `z.ulid()` (first char restricted to 0-7),
  `z.httpUrl()` (RFC 1035 host length enforced), `z.emoji()` (no exponential backtracking).
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)

**Zod 4.5 features relevant to CryptoDuels:**
- **`z.compile()`** — pre-compiles schemas for 3-9x parse speedup. Use on WS message
  schemas at the hot path (message router). Compiled schemas are reusable and avoid
  repeated interpretation overhead.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`z.validate()`** — fast-path boolean validator, up to 16x faster than `.safeParse()`
  on invalid inputs. Use as a cheap pre-gate before full parse: `if (!schema.validate(data)) return error`
  avoids allocating the full result object for obviously-invalid messages.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`.exactPartial()`** — rejects `undefined` on explicitly-declared optional fields,
  matching TypeScript's `exactOptionalPropertyTypes`. Use on WS message schemas where
  omitted fields should not be explicitly set to `undefined`.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **9x memory reduction per schema** (7.5KB → 784B via lazy method memoization).
  Beneficial when many schemas are loaded (shared package, WS message types).
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **JSON Schema `__proto__` hardening in error formatting** — `formatError`/`treeifyError`
  now use own-property writes when converting to JSON Schema, preventing prototype
  pollution via error formatting on untrusted data.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)

```ts
// Parse at WS message handler entry point
const result = messageSchema.safeParse(rawData);
if (!result.success) {
  ws.send(JSON.stringify({ type: 'error', code: 'INVALID_MESSAGE' }));
  return;
}
const msg = result.data; // typed, validated, unknown keys stripped
```

## Env Var Validation

Validate at process startup — fail fast before the server accepts any connection.
Never log env var values (only key names in error output).

**Vercel "sensitive" flag (post-April 2026 incident)**: Vercel disclosed in April 2026 that non-sensitive env vars were exposed in an internal breach. Always mark secrets (`OPERATOR_PRIVATE_KEY`, `SENTRY_DSN`, `REDIS_TOKEN`, wallet/contract keys) as **Sensitive** in the Vercel dashboard — sensitive vars are encrypted at rest in a separate store and were NOT exposed in the incident.

Pattern: Zod schema with `z.string().regex()` for addresses/keys, `process.exit(1)` on failure, export typed `env` object.

See `references/security-examples.md` → `env-validator.ts` for the full worker + frontend implementation.

## XSS Prevention (Frontend)

React auto-escapes all rendered strings. Dangerous patterns to avoid:

| Pattern | Risk | Safe alternative |
|---------|------|-----------------|
| `dangerouslySetInnerHTML` | Direct XSS | Never use with user data |
| `href="javascript:..."` | JS execution | Validate URLs: only `https://` or `/` |
| Unvalidated URL params in `href` | Open redirect + XSS | `z.string().url().startsWith('https://')` |
| `eval()`, `new Function()` | Code execution | Never |
| Unescaped RNS names in `title` attr | Attribute injection | Render as text nodes only |

The nonce-based CSP blocks any injected `<script>` tags even if one of the above
is accidentally introduced.

## Trusted Types (DOM XSS — Baseline 2026)

**Trusted Types** went **Baseline cross-browser** in Feb 2026 (Chrome/Edge 83+,
Firefox 144+, Safari 18.4+). Browser-enforced safety net: assignments to dangerous
sinks (`innerHTML`, `Document.write`, `script.src`) are blocked unless the value
comes from a registered Trusted Types policy.

**Why it complements nonce CSP**: nonce CSP blocks **injected `<script>` tags**;
Trusted Types blocks **DOM-API-driven XSS** that bypasses CSP. React is compatible
by default; third-party libs may break — Google recommends **report-only rollout**.

**CSP directives** (start as `Content-Security-Policy-Report-Only`):
`trusted-types default react react-dom dompurify; require-trusted-types-for 'script';`

**CryptoDuels gotchas**: Sentry Replay needs its own policy (`sentry-replay`)
in the allow-list. GSAP SplitText may use `innerHTML` — verify in report-only
first. Wagmi/viem are pure TS, no policy needed. DOMPurify is **not** the
sanitizer — Trusted Types only enforces "value passed through a policy"; a
no-op `createHTML` defeats the protection.

See `references/security-examples.md` → `trusted-types.ts` for the DOMPurify policy implementation.

## CSRF for WebSocket

Traditional CSRF does not apply to CryptoDuels WebSocket because:
1. CryptoDuels uses JWT passed in the first WS message body — not cookies
2. Browsers cannot attach custom WS message bodies cross-origin
3. `Origin` header validation (see above) blocks cross-origin upgrade attempts

**Server Actions CSRF null-origin bypass (CVE-2026-27978)**: `origin: null` was treated as "missing" during Server Action CSRF validation, allowing sandboxed iframes to bypass origin checks. Fixed in Next.js 16.1.7+. CryptoDuels uses SIWE/JWT, not Server Actions for state changes, so this does not apply — but verify if any Server Actions are added in the future.

If cookie-based auth is ever added: validate `Origin` AND use a CSRF token in
the first handshake message.

## Security Checklist

| # | Check | Layer |
|---|-------|-------|
| 1 | `proxy.ts` generates nonce per request, CSP set on response | Frontend |
| 2 | All security headers in table above present on HTML responses | Frontend |
| 3 | `next.config.ts` `headers()` covers static routes | Frontend |
| 4 | No `dangerouslySetInnerHTML` with user-controlled data | Frontend |
| 5 | All URL params validated before use in `href` | Frontend |
| 6 | WS upgrade handler rejects unlisted origins via `OriginValidator` | Worker |
| 7 | `maxPayload: 4 * 1024` (4 KB) set on WS server | Worker |
| 8 | Token-bucket rate limit on all message types (per connection) | Worker |
| 9 | IP connection cap: max 3 concurrent connections per IP | Worker |
| 10 | All incoming WS messages parsed through Zod schema | Worker |
| 11 | `.strip()` (not `.passthrough()`) on untrusted message schemas | Worker |
| 12 | Env vars validated at startup with `process.exit(1)` on failure | Worker |
| 13 | `OPERATOR_PRIVATE_KEY` never logged, never in error messages | Worker |
| 14 | No `helmet` dependency — worker is not an Express app | Worker |
| 15 | `pnpm audit` gate in CI pipeline | Both |
| 16 | SIWE nonce consumed on first use (no replay) | Worker |
| 17 | CSP nonce uses `crypto.randomBytes(16)` (≥128 bits) | Frontend |
| 18 | `require-trusted-types-for 'script'` in CSP (start report-only) | Frontend |
| 19 | NO COEP+COOP isolation on `/chess/*` routes (anti-WASM-thread) | Frontend |
| 20 | Vercel preview WS allow-list scoped to staging worker only | Worker |
| 21 | `next-resume` header blocked at reverse proxy/WAF (CVE-2026-27979) | Edge |
| 22 | `ws` dependency pinned to `>=8.21.3` (memory exhaustion DoS fix + permessage-deflate) | Worker |
| 23 | Next.js pinned to `>=16.3.4` (2 CRITICAL RCEs patched + AVIF re-enabled) | Frontend |
| 24 | `i18n.locales` multi-value if single locale → proxy bypass risk (CVE-2026-64642) | Frontend |
| 25 | Next.js `>=16.3.0` for CVE-2025-13465 + `validateRSCRequestHeaders` default on | Frontend |

## Anti-Patterns

See `references/security-examples.md` → `anti-patterns.md` for the full table
(27 entries). Key ones:

- `origin: '*'` — allows any domain; WS hijacking
- **Using ws < 8.21.3** — memory exhaustion DoS via tiny fragments + permessage-deflate attack
- **Using next.js < 16.3.4** — missing 2 CRITICAL RCEs (Windows-hosted servers, Image Optimization AVIF) + AVIF disabled in 16.3.3. Also missing 4 HIGH CVEs from 16.2.11 (Server Actions DoS, proxy bypass, SSRF, SSRF on custom servers)
- **Using next.js < 16.3.0** — missing CVE-2025-13465 (lodash), `validateRSCRequestHeaders` not enabled by default
- `unsafe-inline` in CSP `script-src` — nullifies XSS protection
- `middleware.ts` in Next.js 16 — deprecated, use `proxy.ts`
- `perMessageDeflate: true` on WS — CRIME attack (CVE-2026-1526/1528)
- `.passthrough()` on user input — unknown fields bypass validation
- `X-XSS-Protection: 1` — deprecated, creates new attack vectors
- `cacheComponents` + nonce CSP — incompatible
- `proxy.ts` as auth boundary — CVE-2025-29927: NOT a security boundary
- `helmet` in worker — not Express, dead weight
- `crypto.randomUUID()` for nonces — 122 bits, OWASP minimum 128
- `next-resume` header at edge — DoS vector (CVE-2026-27979), block at proxy/WAF

## Operational Defense (split-out)

The following topics live in `references/operational-defense.md` — load it
**only** when working on these specific concerns:

- **Mock Data Isolation** — `assertMockMode()` at module scope; production
  never loads `__mocks__/`, `fixtures/`, or `MOCK_`/`FAKE_` files.
- **Static Config Freezing** — `Object.freeze()` + `deepFreeze()` for game
  registry, tier config, fee tables, contract addresses.
- **Supply Chain Defense** — pin viem/wagmi/tanto-widget exact (no `^`),
  `pnpm audit --audit-level=high` in CI, Socket.dev, lockfile policy,
  `pnpm why` for transitive audits.
- **`connect-src` Whitelist** — production allow-list (worker WS, Ronin
  gateway, Sentry), dev override rules, additions checklist.
- **DDoS Defense Stack** — Cloudflare edge, per-IP rate limiting, Railway
  auto-scaling.
- **Operational Security (OpSec)** — key sharing/storage rules, hardware
  wallet for mainnet deploys, 2FA, multisig admin ops post-MVP.

## Reference Map

| Skill | When to use |
|-------|-------------|
| `defi-security` | Smart contract security, reentrancy, VRF edge cases |
| `vulnerability-scanner` | Automated scanning, OWASP checklist |
| `siwe-authentication` | SIWE nonce lifecycle, replay prevention |
| `data-validation-patterns` | Full Zod patterns, transform chains, error formatting |
| `zod-4` | Zod 4 breaking changes, new validation patterns |
| `nextjs-rate-limiting-protection` | Next.js-specific rate limiting at the edge/proxy layer |
| `chess-anti-cheat` | Why `/chess/*` MUST stay non-cross-origin-isolated (no COEP) |
| `ws-protocol` | Full WS server setup, heartbeat, SIWE flow |
| `sentry` | Trusted Types policy registration for Sentry Replay |

Full code examples: `references/security-examples.md`

---

## Verified 2026-09-08

- **Next.js 16.3.4** (Sep 1: AVIF Image Optimization re-enabled). 16.3.3 (Aug 25) disabled AVIF due to RCE; 16.3.4 fixes the underlying RCE and re-enables AVIF. **ALL deployments MUST use `>=16.3.4`**. 16.3.0 (Aug 3: major release, CVE-2025-13465, validateRSCRequestHeaders, PPR codepaths removed). [source](https://github.com/vercel/next.js/releases/tag/v16.3.4), [source](https://github.com/vercel/next.js/releases/tag/v16.3.3), [source](https://github.com/vercel/next.js/releases/tag/v16.3.0)
- **ws 8.21.3** (Aug 6: bug fix). Correctly rejects permessage-deflate offers if the incoming `client_max_window_bits` parameter value is smaller than its configured `clientMaxWindowBits`. Pinned to `>=8.21.3`. 8.21.0 (May: remote memory exhaustion DoS fix), 8.21.1 (Jul: empty fragments count fix, tighter defaults). [source](https://github.com/websockets/ws/releases/tag/8.21.3), [source](https://github.com/websockets/ws/releases/tag/8.21.0), [source](https://github.com/websockets/ws/releases/tag/8.21.1)
- **Zod 4.5.4** (Aug 29: stable). Breaking: `__proto__` ALWAYS removed (full prototype pollution hardening, closes 4.4 gap), `z.iso.datetime()` requires seconds, `.min()/.max()/.length()` count Unicode code points, stricter string formats. Features: `z.compile()` (3-9x parse speedup for WS hot paths), `z.validate()` (16x faster boolean pre-gate), `.exactPartial()`, 9x memory reduction, JSON Schema __proto__ hardening in error formatting. All already documented. [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [source](https://github.com/colinhacks/zod/releases/tag/v4.5.4)
- **CSP Level 3 deprecations confirmed** (MDN 2026): `report-uri` → `report-to`, `block-all-mixed-content` deprecated, `X-Frame-Options` superseded by `frame-ancestors`, `Feature-Policy` → `Permissions-Policy`. [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/report-uri), [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/block-all-mixed-content), [Next.js docs 16.3.4](https://nextjs.org/docs/app/guides/content-security-policy)
- **CSP Level 3 new directives confirmed** (MDN 2026): `wasm-unsafe-eval` (WebAssembly), `require-trusted-types-for 'script'` (DOM XSS injection sinks). [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/wasm-unsafe-eval), [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/require-trusted-types-for)
- **CSP dual-headers confirmed** (Next.js 16.3.4): CSP must be set in both `requestHeaders` AND `responseHeaders` in `proxy.ts`. [source](https://nextjs.org/docs/app/guides/content-security-policy)
- **SRI experimental** (Next.js 16.3.x): Available as alternative to nonces. [source](https://nextjs.org/docs/app/guides/content-security-policy)
- **No changes**: OWASP Top 10:2025, Trusted Types (Baseline Feb 2026), PPR + nonce incompatibility (confirmed via 16.3.4 docs), CVE-2026-64641/64642/64645/64649/64644/64646/64643/64648/64647 (still valid from 16.2.11 patch), validateRSCRequestHeaders (default on in 16.3.0+).
