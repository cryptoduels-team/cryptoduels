---
name: security-hardening-app
description: >-
  Application-level security hardening for CryptoDuels. CSP headers
  for Next.js 16 (proxy.ts nonce-based, strict-dynamic), CORS and WebSocket
  origin validation (CSWSH prevention), per-connection token-bucket rate limiting,
  HTTP security headers, input sanitization with Zod 4 (4.4 prototype pollution fix),
  env var validation at startup, XSS/CSRF prevention, supply chain defense,
  OWASP Top 10:2025 alignment, and security checklist for worker + frontend.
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
  updated: "2026-06-18"
  versions:
    nextjs: "16.2.9"
    zod: "4.4"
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

**CryptoDuels-specific directives:**
- `connect-src`: must allow `wss://ws.cryptoduels.gg` (worker) + Ronin RPC + WalletConnect relay
- `script-src`: nonce + `strict-dynamic`; no `unsafe-inline`; `'unsafe-eval'` in dev only
- `style-src`: nonce in production; `'unsafe-inline'` in dev (HMR injects styles without nonce)
- `frame-ancestors 'none'`: no embedding
- `upgrade-insecure-requests` in production only

**Security boundary clarification**: `proxy.ts` is the right place for nonce generation and security headers, but it is **not** a security boundary — it runs at the edge before routing, and can be bypassed. Actual auth/authorization checks MUST live in Route Handlers, Server Actions, and your Data Access Layer. See CVE-2025-29927 (middleware bypass) for the canonical failure mode.

**Known caveats (Next.js 16.2):**
- `cacheComponents` is **incompatible** with nonce-based CSP (inline `<head>` scripts lose nonce)
- PPR (Partial Prerendering) is incompatible with nonces (static shell has no nonce)
- SRI is Webpack-only, not supported with Turbopack (default in Next.js 16)
- All pages using nonces must be dynamically rendered (no ISR/SSG)

**Nonce entropy (mandatory)**: MDN + OWASP require **minimum 128 bits** of CSPRNG
output. `crypto.randomBytes(16).toString('base64')` is the canonical pattern.
`crypto.randomUUID()` produces 122 effective bits — borderline acceptable, but
prefer `randomBytes(16)` for explicit 128-bit guarantee. NEVER reuse a nonce
across requests (OWASP WSTG explicitly tests for this).

**CSP Level 1/2 fallback**: Adding `'unsafe-inline' https:` after nonce + `strict-dynamic` is ignored by Level 3 browsers (nonce takes precedence) but provides a fallback for legacy browsers. OWASP confirms this does not weaken modern-browser protection. CryptoDuels opts out — Saigon/mainnet players use modern wallets/browsers.

Key pattern — generate nonce in `proxy.ts`, pass via `x-nonce` request header
so Server Components can read it via `(await headers()).get('x-nonce')`:

```ts
// src/proxy.ts
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { buildCsp } from '@/security/csp-config';

export function proxy(request: NextRequest) {
  // 16 bytes = 128 bits CSPRNG (OWASP minimum) — preferred over crypto.randomUUID()
  const nonce = crypto.randomBytes(16).toString('base64');
  const csp = buildCsp(nonce);

  const reqHeaders = new Headers(request.headers);
  reqHeaders.set('x-nonce', nonce);
  reqHeaders.set('Content-Security-Policy', csp);

  const res = NextResponse.next({ request: { headers: reqHeaders } });
  res.headers.set('Content-Security-Policy', csp);
  addSecurityHeaders(res.headers);
  return res;
}
```

**CSP rollout strategy**: Deploy `Content-Security-Policy-Report-Only` first
to detect violations in production traffic without blocking. Once clean, switch
to enforcing `Content-Security-Policy`.

See `references/security-examples.md` → `csp-config.ts` for the full policy builder.

## HTTP Security Headers

Set in `proxy.ts` (dynamic routes) and `next.config.ts` `headers()` (static assets).

| Header | Value | Why |
|--------|-------|-----|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` | Force HTTPS |
| `X-Content-Type-Options` | `nosniff` | Block MIME sniffing |
| `X-Frame-Options` | `DENY` | Clickjacking fallback (CSP is primary) |
| `X-XSS-Protection` | `0` | Disabled — deprecated, rely on CSP instead |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Limit referrer leakage |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), unload=()` | Disable unneeded APIs; `unload=()` enables bfcache |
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

**Zod 4.4 prototype pollution fix**: `handleCatchall()` in `looseObject`/`passthrough`/`catchall` paths now skips `__proto__` keys from JSON input. Before 4.4, `JSON.parse('{"__proto__":{"isAdmin":true}}')` in a catchall would replace the result object's prototype. Ensure you're on Zod `>=4.4.0`.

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

```ts
// apps/worker/src/config/env.ts
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  RONIN_RPC_URL: z.string().url(),
  RONIN_WS_URL: z.string().url(),
  OPERATOR_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  VAULT_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  USDC_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  VRF_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  SENTRY_DSN: z.string().url().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const missing = parsed.error.errors.map(e => e.path.join('.')).join(', ');
  console.error(`[startup] Missing/invalid env vars: ${missing}`);
  process.exit(1);
}

export const env = parsed.data;
```

See `references/security-examples.md` → `env-validator.ts` for the frontend
(`apps/web`) version with `NEXT_PUBLIC_` vars.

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
Firefox 144+, Safari 18.4+). It's a browser-enforced safety net: any assignment
to dangerous sinks (`innerHTML`, `Document.write`, `script.src`, etc.) is
blocked unless the value comes from a registered Trusted Types policy.

**Why it complements nonce CSP**: nonce CSP blocks **injected `<script>` tags**;
Trusted Types blocks **DOM-API-driven XSS** that bypasses CSP. React wraps
`innerHTML` internally and is compatible by default; third-party libs may
break, so Google recommends a **report-only rollout** first.

**CSP directives** (start as `Content-Security-Policy-Report-Only`):

```
trusted-types default react react-dom dompurify;
require-trusted-types-for 'script';
```

**DOMPurify policy** (canonical for user-controlled HTML — RNS names, future
profile bios, chat in chess if added):

```ts
// apps/web/src/security/trusted-types.ts
import DOMPurify from 'dompurify';

if (typeof window !== 'undefined' && window.trustedTypes?.createPolicy) {
  window.trustedTypes.createPolicy('dompurify', {
    createHTML: (input: string) => DOMPurify.sanitize(input),
  });
}
// Usage: element.innerHTML = policy.createHTML(userBio) — raw strings throw
```

**CryptoDuels gotchas**: Sentry Replay needs its own policy (`sentry-replay`)
in the allow-list. GSAP SplitText may use `innerHTML` — verify in report-only
first. Wagmi/viem are pure TS, no policy needed. DOMPurify is **not** the
sanitizer — Trusted Types only enforces "value passed through a policy"; a
no-op `createHTML` defeats the protection.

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

## Anti-Patterns

| Anti-Pattern | Why Dangerous |
|-------------|--------------|
| `origin: '*'` on WS or HTTP | Allows any domain to connect |
| Skip origin validation in WS upgrade handler | WS hijacking via malicious page |
| Fixed-window rate limiting | Boundary burst doubles effective limit |
| `process.env.SECRET` used without validation | Silent `undefined` causes runtime crash or bypass |
| Logging `OPERATOR_PRIVATE_KEY` on error | Key leakage in log aggregators |
| `dangerouslySetInnerHTML` with RNS names | XSS through user-controlled blockchain data |
| `unsafe-inline` in CSP `script-src` | Nullifies XSS protection entirely |
| Using `middleware.ts` in Next.js 16 | Deprecated — use `proxy.ts` |
| No `maxPayload` on WS server | Message flood exhausts memory |
| `perMessageDeflate: true` on WS | CRIME-style compression side-channel attack |
| `.passthrough()` on user input schemas | Unknown fields bypass validation |
| Hardcoding RPC URL with API key in code | Key in git history |
| `X-XSS-Protection: 1` | Deprecated, creates new attack vectors — set to `0` |
| `cacheComponents` + nonce CSP | Inline `<head>` scripts lose nonce — incompatible |
| `'unsafe-eval'` in production CSP | Opens script injection; use `'wasm-unsafe-eval'` for WebAssembly only |
| Unencrypted plain WebSocket in production | Eavesdropping and MITM — always `wss://` with TLS 1.2+ |
| WS upgrader origin check disabled or missing | Same root cause as CVE-2026-34403 / CVE-2026-22689 — CSWSH |
| `crypto.randomUUID()` for nonces | 122 bits effective; OWASP minimum is 128. Use `crypto.randomBytes(16)` |
| Trusted Types policy that returns input unchanged | Defeats the whole point — `createHTML` must actually sanitize |
| `Cross-Origin-Embedder-Policy: require-corp` on `/chess/*` | Unlocks `SharedArrayBuffer` → enables threaded Stockfish WASM cheating |
| SRI on Webpack-only when using Turbopack | Next.js 16 default is Turbopack — SRI integration is unsupported there |
| Using `proxy.ts` as the auth boundary | CVE-2025-29927: middleware/proxy is NOT a security boundary — auth MUST live in Route Handlers / Server Actions / DAL |
| Env vars not marked as "Sensitive" on Vercel | Non-sensitive vars were exposed in the April 2026 Vercel breach — always use the Sensitive flag for secrets |
| Adding `helmet` to the worker | Worker uses raw `http`, no Express. Helmet is an Express middleware — it won't apply and adds dead weight |
| Wrong message type names in rate limiter config | Rate limits silently fall through to `_default` bucket. Use `queue:join`, `queue:leave`, `duel:choose` |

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

## Verified 2026-06-18

**Version bumps:**
- **Next.js 16.2.6 → 16.2.9**: Additional patch between May security release (16.2.6) and current. Still on the patched v16 branch. Pin to 16.2.9+.
- **Zod 4.x → 4.4**: Prototype pollution fix in catchall paths (GHSA: `__proto__` key in `looseObject`/`passthrough` bypasses prototype guard). Also stricter URL validation (`z.httpUrl()` rejects malformed URLs), base64 whitespace rejection, CUID v1 deprecated.

**New CVEs (post-2026-05-22):**
- **CVE-2026-44574** (High): Next.js middleware/proxy bypass via dynamic route parameter injection. Affects `>=16.0.0, <16.2.5`. Patched in 16.2.5+. Reinforces that `proxy.ts` is NOT an auth boundary.
- **CVE-2026-44572** (Medium): Middleware/proxy redirect cache poisoning via `x-nextjs-data` header. Affects `>=16.0.0, <16.2.5`. CDN-cached 3xx responses become broken.
- **CVE-2026-27978** (Medium): Server Actions CSRF bypass via `origin: null`. Fixed in 16.1.7+. CryptoDuels not affected (uses SIWE/JWT, not Server Actions).

**No changes to:**
- OWASP Top 10:2025 confirmed as current (released early 2026). Rankings: A01 Broken Access Control, A02 Security Misconfiguration, A03 Software Supply Chain Failures (new), A04 Cryptographic Failures, A05 Injection, A06 Insecure Design, A07 Authentication Failures, A08 Software/Data Integrity Failures, A09 Security Logging/Alerting, A10 Mishandling of Exceptional Conditions (new).
- Helmet: worker is not Express — no helmet dependency needed. Anti-pattern confirmed.
- Trusted Types: Baseline cross-browser since Feb 2026, unchanged.
- OWASP CSP guidance: nonce + `strict-dynamic` + `object-src 'none'` + `base-uri 'none'` unchanged.
- SRI on Turbopack: still NOT supported.
