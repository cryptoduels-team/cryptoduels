---

name: security-hardening-app
description: >-
  Application-level security hardening for CryptoDuels. CSP headers
  for Next.js 16 (proxy.ts nonce-based, strict-dynamic, dual headers,
  CSP Level 3 deprecations/new directives), CORS and WebSocket
  origin validation (CSWSH prevention), per-connection token-bucket rate limiting,
  HTTP security headers, input sanitization with Zod 4.6 (full __proto__ removal,
  Unicode code point counting, stricter string formats, z.compile()/z.validate()
  for WS hot paths, .exactPartial(), JSON Schema __proto__ hardening),
  env var validation at startup, XSS/CSRF prevention, supply chain defense,
  OWASP Top 10:2025 alignment, Next.js Nov 2026 security release (v16.4.5) — 7 moderate
  advisories (use cache, Cache Components, Edge cookie exposure, Image Optimization,
  self-hosted pipelining), SSRF in Image Optimization (LOW — static branding only),
  GHSA-vcvr-r3jv-pc5j RCE in next/og, and security checklist.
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
  updated: "2026-11-17"
  versions: # semántica mixta: nextjs = npm latest; ws = pin del repo (^8.23.0, lockfile 8.23.0)
    nextjs: "16.4.6"
    ws: "8.23.0"
    zod: "4.6.7"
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
Nonce por petición, `strict-dynamic`, directivas deprecadas y cabeceras duales:
ver `references/csp-headers.md`.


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

**ws 8.22.2 (2026-11-08)** — BUG FIXES ([source](https://github.com/websockets/ws/releases)):
- **Fixed userinfo percent-decoding** in URL — was incorrectly decoding userinfo from the URL string.
- **No longer mutates `url.URL` objects** from http/https modules — prevents side-effects when reusing URL objects.
- No new CVEs. The known CVEs from earlier (GHSA-96hv-2xvq-fx4p, GHSA-58qx-3vcg-4xpx from May 2026) remain covered.

**ws 8.23.0 (2026-11-12)** — SECURITY FIX ([source](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr), [release](https://github.com/websockets/ws/releases/tag/8.23.0)):
- **GHSA-37g9-w4hg-h9qr — Memory exhaustion DoS via unbounded automatic pong responses** ([source](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)). An unauthenticated peer can flood the server with WebSocket Close frames, causing the server to respond with automatic Pong frames without limit. In vulnerable versions, this consumes memory linearly with the number of connections — a low-bandwidth DoS that can bring the server down by exhausting RAM.
- Vulnerable: `>= 8.0.0 < 8.23.0` (includes all of CryptoDuels' 8.21.x and 8.22.x range).
- Fixed: `8.23.0` (and older LTS branches: 5.2.8, 6.2.7, 7.5.14).
- **Mitigation**: `maxPendingAutoPongs` — limits the pending auto-pong queue (default de la librería: 60; el repo fija 10). This caps the memory blow-up even if the attack path exists.
- **CryptoDuels: MITIGADO 2026-11-19** (commit 7cd517fc4) — `apps/worker` pinnea `ws ^8.23.0` y `ws/server.ts` fija `maxPendingAutoPongs: 10` (default de la librería: 60). The `OriginValidator` + `maxPayload: 4 * 1024` already limits attack surface, but the auto-pong DoS is connection-level (not payload-based) and bypasses `maxPayload` entirely — el cap de auto-pongs es la defensa específica de este vector.

**CryptoDuels action items:**
- Ensure `ws` dependency pinned to `>=8.23.0` (memory exhaustion DoS via fragments + auto-pong + permessage-deflate fixes)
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
Esquemas, coerción de límites y `safeParse`: ver `references/input-sanitization-zod.md`.


## Env Var Validation

Validate at process startup — fail fast before the server accepts any connection.
Never log env var values (only key names in error output).

**Vercel "sensitive" flag (post-April 2026 incident)**: Vercel disclosed in April 2026 that non-sensitive env vars were exposed in an internal breach. Always mark secrets (`OPERATOR_PRIVATE_KEY`, `ERROR_TRACKING_DSN` (si se usa), `REDIS_TOKEN`, wallet/contract keys) as **Sensitive** in the Vercel dashboard — sensitive vars are encrypted at rest in a separate store and were NOT exposed in the incident.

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

**CryptoDuels gotchas**: Si se adopta error tracking con replay, necesita su propia policy (ej: `error-replay`)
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

## HTML no confiable y subrecursos
setHTML/Sanitizer frente a innerHTML, y SRI en scripts de CDN:
ver `references/untrusted-html-and-subresources.md`.

## Reference material

El contenido de profundidad de este documento vive en [`references/security-checklist.md`](references/security-checklist.md): Security Checklist, Anti-Patterns, Operational Defense (split-out), Reference Map, Verified 2026-09-08.
