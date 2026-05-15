---
name: security-hardening-app
description: >-
  Application-level security hardening for CryptoDuels. CSP headers
  for Next.js 16 (proxy.ts nonce-based, strict-dynamic), CORS and WebSocket
  origin validation (CSWSH prevention), per-player rate limiting (Redis
  sliding window), HTTP security headers, input sanitization with Zod 4,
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
  updated: "2026-05-15"
  versions:
    nextjs: "16.2.6"
    helmet: "8.1.0"
    zod: "4.x"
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
| WS hijacking (cross-origin) | Worker WS | `Origin` header validation on upgrade |
| CSRF (cookie auth) | Worker HTTP | Not applicable — CryptoDuels uses JWT in first WS message |
| DDoS / message flood | Worker | Redis sliding-window rate limit per player |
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

Set in `proxy.ts` (dynamic routes) and `next.config.mjs` `headers()` (static assets).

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

For the Worker (Express/raw `http`): use `helmet()` with custom CSP disabled
(worker has no HTML). Keep HSTS, nosniff, no-referrer, frameguard.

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
- **CVE-2026-34403** (nginx-ui, Critical): `gorilla/websocket` Upgrader with
  `CheckOrigin` returning `true` unconditionally → attacker page hijacks admin sessions
- **CVE-2026-22689** (Mailpit, High): `CheckOrigin: func() bool { return true }` →
  attacker reads emails of any developer running Mailpit locally
- Pattern: both cases left the upgrader's origin check as a no-op (default in many
  WS libs is permissive). For `ws` (Node.js) this is `verifyClient` and there is
  no library default — you MUST opt in. **Same lesson applies**: never deploy a
  WS server without an explicit origin allow-list.

**CryptoDuels allow-list per environment** — also include Vercel preview deploys
(`*.vercel.app`) for staging tests; production uses only the canonical domain:

```ts
// apps/worker/src/ws/origin-validator.ts
import type { IncomingMessage } from 'http';

// Production: canonical only. Preview/staging: also accept *.vercel.app
// (Vercel preview URLs are unique per deployment, regex is the only safe match).
const VERCEL_PREVIEW = /^https:\/\/cryptoduels-[a-z0-9-]+\.vercel\.app$/;

const STATIC_ALLOWED = new Set(
  process.env.NODE_ENV === 'production'
    ? ['https://cryptoduels.gg']
    : ['https://cryptoduels.gg', 'http://localhost:3000']
);

export function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (typeof origin !== 'string') return false; // reject missing origin
  if (STATIC_ALLOWED.has(origin)) return true;
  // Allow Vercel previews only on the staging worker (NODE_ENV=staging)
  if (process.env.NODE_ENV === 'staging' && VERCEL_PREVIEW.test(origin)) return true;
  return false;
}
```

Wire into `ws` server via `verifyClient`:

```ts
const wss = new WebSocketServer({
  server,
  maxPayload: 64 * 1024, // 64 KB cap
  perMessageDeflate: false, // disable compression — prevents CRIME-style attacks
  verifyClient: ({ req }, cb) => cb(isOriginAllowed(req), 403, 'Forbidden'),
});
```

**Always use `wss://` (TLS 1.2+)** in production — never unencrypted `ws://`.

See `references/security-examples.md` → `ws-origin-validator.ts` for full code.

## Per-Player Rate Limiting (Worker)

Use Redis sorted sets (sliding window) — immune to window-boundary burst attacks
that affect fixed-window counters.

Algorithm: store timestamps as sorted set scores; prune old entries; check count;
add new entry — all in one atomic Lua script (`EVAL`).

Key namespace: `rl:{playerId}:{messageType}`

| Message type | Limit | Window |
|-------------|-------|--------|
| `join_queue` | 3 | 60 s |
| `cancel_queue` | 5 | 60 s |
| Any WS message | 120 | 60 s |
| `ping` | 2 | 30 s |

On limit exceeded: send `{ type: 'error', code: 'RATE_LIMITED' }` then close the connection after 3 violations.

See `references/security-examples.md` → `rate-limiter.ts` for full Lua + Redis implementation.

**Fail-open**: if Redis is unavailable, log the error and allow the message
(availability > brief loss of rate limiting).

**TTL best practice**: Set Redis key TTL to `windowSeconds * 2`. The previous
window's data must survive into the next window for weighted sliding window
calculations. A TTL of twice the window guarantees this.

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

If cookie-based auth is ever added: validate `Origin` AND use a CSRF token in
the first handshake message.

## Security Checklist

| # | Check | Layer |
|---|-------|-------|
| 1 | `proxy.ts` generates nonce per request, CSP set on response | Frontend |
| 2 | All security headers in table above present on HTML responses | Frontend |
| 3 | `next.config.mjs` `headers()` covers static routes | Frontend |
| 4 | No `dangerouslySetInnerHTML` with user-controlled data | Frontend |
| 5 | All URL params validated before use in `href` | Frontend |
| 6 | WS server `verifyClient` rejects unlisted origins | Worker |
| 7 | `maxPayload: 64 * 1024` set on WS server | Worker |
| 8 | Redis sliding-window rate limit on all message types | Worker |
| 9 | All incoming WS messages parsed through Zod schema | Worker |
| 10 | `.strip()` (not `.passthrough()`) on untrusted message schemas | Worker |
| 11 | Env vars validated at startup with `process.exit(1)` on failure | Worker |
| 12 | `OPERATOR_PRIVATE_KEY` never logged, never in error messages | Worker |
| 13 | `helmet()` applied to any HTTP endpoints on the worker | Worker |
| 14 | `npm audit` gate in CI pipeline | Both |
| 15 | SIWE nonce consumed on first use (no replay) | Worker |
| 16 | CSP nonce uses `crypto.randomBytes(16)` (≥128 bits) | Frontend |
| 17 | `require-trusted-types-for 'script'` in CSP (start report-only) | Frontend |
| 18 | NO COEP+COOP isolation on `/chess/*` routes (anti-WASM-thread) | Frontend |
| 19 | Vercel preview WS allow-list scoped to staging worker only | Worker |

## Anti-Patterns

| Anti-Pattern | Why Dangerous |
|-------------|--------------|
| `origin: '*'` on WS or HTTP | Allows any domain to connect |
| Skip `verifyClient` in production | WS hijacking via malicious page |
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
| Unencrypted `ws://` in production | Eavesdropping and MITM — always `wss://` with TLS 1.2+ |
| WS upgrader `verifyClient` returning `true` always | Same root cause as CVE-2026-34403 / CVE-2026-22689 — CSWSH |
| `crypto.randomUUID()` for nonces | 122 bits effective; OWASP minimum is 128. Use `crypto.randomBytes(16)` |
| Trusted Types policy that returns input unchanged | Defeats the whole point — `createHTML` must actually sanitize |
| `Cross-Origin-Embedder-Policy: require-corp` on `/chess/*` | Unlocks `SharedArrayBuffer` → enables threaded Stockfish WASM cheating |
| SRI on Webpack-only when using Turbopack | Next.js 16 default is Turbopack — SRI integration is unsupported there |
| Using `proxy.ts` as the auth boundary | CVE-2025-29927: middleware/proxy is NOT a security boundary — auth MUST live in Route Handlers / Server Actions / DAL |
| Env vars not marked as "Sensitive" on Vercel | Non-sensitive vars were exposed in the April 2026 Vercel breach — always use the Sensitive flag for secrets |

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

## Verified 2026-05-15

- **Next.js 16.2.6** (bump from 16.2.4): Vercel + Next.js disclosed 12 CVEs on May 8, 2026 covering middleware bypass, XSS, SSRF, cache poisoning, and DoS. Upgrade to `16.2.6` (or `15.5.18` on v15). See [Netlify changelog 2026-05-08](https://www.netlify.com/changelog/2026-05-08-react-nextjs-security-vulnerabilities/).
- **CVE-2025-29927** (Next.js middleware bypass): `proxy.ts` is NOT a security boundary — auth must live in Route Handlers/Server Actions/DAL. Added to Anti-Patterns table.
- **Vercel April 2026 incident**: Non-sensitive env vars exposed via third-party OAuth compromise. Sensitive-flagged vars were NOT affected. Action: mark all secrets as Sensitive in Vercel dashboard.
- **Helmet 8.1.0**: No direct CVEs found. API unchanged. Added to metadata versions.
- Trusted Types: **Baseline cross-browser** since Feb 2026 (Chrome/Edge 83+, Firefox 144+, Safari 18.4+). Start in report-only mode.
- CVEs Mar–Apr 2026: CVE-2026-34403 (nginx-ui), CVE-2026-22689 (Mailpit) — both CSWSH from `CheckOrigin: true`. Reinforces our `verifyClient` allow-list.
- OWASP CSP guidance unchanged: nonce + `strict-dynamic` + `object-src 'none'` + `base-uri 'none'` remains gold standard.
- SRI on Turbopack: still NOT supported. Mitigations: pin first-party deps, no third-party scripts loaded directly.
- Sentry CVEs (10.46→10.50.x): out of scope — see `sentry` skill.
