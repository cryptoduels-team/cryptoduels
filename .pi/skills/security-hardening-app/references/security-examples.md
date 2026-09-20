# Security Examples — Full Code

Complete, production-ready implementations for CryptoDuels.

---

## 1. `csp-config.ts` — CSP Policy Builder

> **Actual implementation:** `apps/web/src/lib/csp-config.ts` — parameterized `buildCsp(isProd, isIntegration, wsUrl)` returning `{ nonce, cspHeader, trustedTypesReportOnly }`.
> The doc below shows an older inline-approach variant. The actual code delegates `connect-src` building to `src/lib/csp.ts` (`buildConnectSrcExtra`).

```ts
// apps/web/src/lib/csp-config.ts

const WORKER_WS_ORIGIN = process.env.NEXT_PUBLIC_WS_URL
  ? new URL(process.env.NEXT_PUBLIC_WS_URL).origin
  : 'wss://ws.cryptoduels.gg';

const RONIN_RPC_ORIGIN = 'https://api.roninchain.com';
// const ERROR_TRACKING_ORIGIN = "https://error-tracking.example.com"; // Solo si se adopta
const IS_PROD = process.env.NODE_ENV === 'production';

export function buildCsp(nonce: string): string {
  const directives: string[] = [
    "default-src 'self'",
    // Scripts: nonce-based + strict-dynamic (trust is propagated to child scripts)
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${IS_PROD ? '' : " 'unsafe-eval'"}`,
    // Styles: nonce in production; unsafe-inline in dev (HMR injects styles without nonce)
    `style-src 'self' ${IS_PROD ? `'nonce-${nonce}'` : "'unsafe-inline'"}`,
    // Images: self + blob (wallet QR codes) + data (icons)
    "img-src 'self' blob: data: https:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // No iframes — prevents clickjacking
    "frame-ancestors 'none'",
    // Worker WS connection + Ronin RPC + error tracking (si se adopta)
    `connect-src 'self' ${WORKER_WS_ORIGIN} ${RONIN_RPC_ORIGIN} /* error tracking origin si se adopta */`,
    // No plugins
    "worker-src 'self' blob:",
    // Enforce HTTPS in production
    ...(IS_PROD ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}
```

Usage in `src/proxy.ts`: call `buildCsp(nonce)` and set on both request
(for Server Components to read `x-nonce`) and response headers.

---

## 2. `security-headers.ts` — Next.js Config Static Headers

```ts
// apps/web/src/security/security-headers.ts
// Used in next.config.mjs headers() for static asset routes

import type { Header } from 'next/dist/lib/load-custom-routes';

export const SECURITY_HEADERS: Header['headers'] = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains; preload',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-XSS-Protection',
    // Explicitly disabled — deprecated header, rely on CSP instead
    value: '0',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), payment=(), geolocation=(), usb=()',
  },
  {
    key: 'Cross-Origin-Opener-Policy',
    value: 'same-origin',
  },
  {
    key: 'Cross-Origin-Resource-Policy',
    value: 'same-origin',
  },
];
```

In `next.config.mjs`:

```js
import { SECURITY_HEADERS } from './src/security/security-headers.js';

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
        // CSP is NOT here — it's set dynamically in proxy.ts with nonce
      },
    ];
  },
};

export default nextConfig;
```

---

## 3. `ws-origin-validator.ts` — WebSocket Origin Validation

```ts
// apps/worker/src/ws/origin-validator.ts
import type { IncomingMessage } from 'http';
import { WebSocketServer } from 'ws';
import type { Server } from 'http';
import { env } from '@/config/env';

const ALLOWED_ORIGINS: ReadonlySet<string> = new Set(
  env.NODE_ENV === 'production'
    ? ['https://cryptoduels.gg']
    : ['https://cryptoduels.gg', 'http://localhost:3000']
);

/**
 * Returns true if the request Origin is in the allowed list.
 * Missing Origin header is rejected — legitimate browsers always send it.
 */
export function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (typeof origin !== 'string') return false;
  return ALLOWED_ORIGINS.has(origin);
}

/**
 * Wire into ws.Server via verifyClient.
 * Also sets maxPayload to prevent message flood.
 */
export function createSecureWsServer(httpServer: Server): WebSocketServer {
  return new WebSocketServer({
    server: httpServer,
    maxPayload: 64 * 1024, // 64 KB — sufficient for all CryptoDuels messages
    perMessageDeflate: false, // disable compression — prevents CRIME-style attacks
    verifyClient: ({ req }, callback) => {
      if (isOriginAllowed(req)) {
        callback(true);
      } else {
        const origin = req.headers.origin ?? '(missing)';
        console.warn(`[ws] Rejected connection from origin: ${origin}`);
        callback(false, 403, 'Forbidden');
      }
    },
  });
}
```

---

## 4. `rate-limiter.ts` — Redis Sliding Window Per-Player

```ts
// apps/worker/src/ws/rate-limiter.ts
import type { Redis } from 'ioredis';

interface RateLimitOptions {
  /** Max requests allowed in window */
  limit: number;
  /** Window size in seconds */
  windowSecs: number;
}

// Lua script for atomic sliding window check.
// Returns 1 if allowed, 0 if rate limited.
const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local id = ARGV[4]
local cutoff = now - window

redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= limit then
  return 0
end
redis.call('ZADD', key, now, id)
redis.call('EXPIRE', key, window)
return 1
`;

export class RateLimiter {
  constructor(private readonly redis: Redis) {}

  async check(
    playerId: string,
    messageType: string,
    opts: RateLimitOptions
  ): Promise<boolean> {
    const key = `rl:${playerId}:${messageType}`;
    const now = Date.now();
    const id = `${now}:${Math.random().toString(36).slice(2)}`;

    try {
      const result = await this.redis.eval(
        SLIDING_WINDOW_SCRIPT,
        1,
        key,
        String(now),
        String(opts.windowSecs * 1000), // convert to ms
        String(opts.limit),
        id
      ) as number;
      return result === 1;
    } catch (err) {
      // Fail open — availability > brief loss of rate limiting
      console.error('[rate-limiter] Redis error, allowing request:', err);
      return true;
    }
  }
}

// Per-message-type limits for CryptoDuels
export const MESSAGE_RATE_LIMITS: Record<string, RateLimitOptions> = {
  join_queue:    { limit: 3,   windowSecs: 60 },
  cancel_queue:  { limit: 5,   windowSecs: 60 },
  ping:          { limit: 2,   windowSecs: 30 },
  // Default catch-all: 120 messages per 60 seconds
  '*':           { limit: 120, windowSecs: 60 },
};
```

Usage in WS message handler:

```ts
const allowed = await rateLimiter.check(
  player.id,
  msg.type,
  MESSAGE_RATE_LIMITS[msg.type] ?? MESSAGE_RATE_LIMITS['*']
);
if (!allowed) {
  ws.send(JSON.stringify({ type: 'error', code: 'RATE_LIMITED' }));
  player.violations++;
  if (player.violations >= 3) ws.close(1008, 'Rate limit exceeded');
  return;
}
```

---

## 5. `env-validator.ts` — Startup Env Validation

### Worker (`apps/worker/src/config/env.ts`)

```ts
import { z } from 'zod';

const ETH_ADDRESS = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'Invalid Ethereum address');
const PRIVATE_KEY = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'Invalid private key (must be 0x + 64 hex chars)');

const workerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  RONIN_RPC_URL: z.string().url(),
  RONIN_WS_URL: z.string().url(),
  OPERATOR_PRIVATE_KEY: PRIVATE_KEY,
  VAULT_ADDRESS: ETH_ADDRESS,
  USDC_ADDRESS: ETH_ADDRESS,
  VRF_ADDRESS: ETH_ADDRESS,
  ERROR_TRACKING_DSN: z.string().url().optional(), // Solo si se adopta error tracking
  REDIS_URL: z.string().url().optional(), // optional: falls back to in-memory limiter
});

const parsed = workerEnvSchema.safeParse(process.env);

if (!parsed.success) {
  // Log key names only — NEVER log values
  const missing = parsed.error.errors
    .map(e => `${e.path.join('.')}: ${e.message}`)
    .join('\n  ');
  console.error(`[startup] Invalid environment configuration:\n  ${missing}`);
  process.exit(1);
}

export const env = parsed.data;
```

### Frontend (`apps/web/src/config/env.ts`)

```ts
import { z } from 'zod';

const ETH_ADDRESS = z.string().regex(/^0x[0-9a-fA-F]{40}$/);

const webEnvSchema = z.object({
  NEXT_PUBLIC_WS_URL: z.string().url(),
  NEXT_PUBLIC_CHAIN_ID: z.coerce.number().int().positive(),
  NEXT_PUBLIC_USDC_ADDRESS: ETH_ADDRESS,
  NEXT_PUBLIC_VAULT_ADDRESS: ETH_ADDRESS,
  // ERROR_TRACKING_DSN is server-only (no NEXT_PUBLIC_ prefix)
  ERROR_TRACKING_DSN: z.string().url().optional(), // Solo si se adopta error tracking
});

const parsed = webEnvSchema.safeParse({
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
  NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
  NEXT_PUBLIC_USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS,
  NEXT_PUBLIC_VAULT_ADDRESS: process.env.NEXT_PUBLIC_VAULT_ADDRESS,
  ERROR_TRACKING_DSN: process.env.ERROR_TRACKING_DSN,
});

if (!parsed.success) {
  const missing = parsed.error.errors.map(e => e.path.join('.')).join(', ');
  throw new Error(`[config] Missing/invalid env vars: ${missing}`);
}

export const clientEnv = parsed.data;
```

Import `clientEnv` in modules instead of reading `process.env` directly.
This guarantees type safety and validation at the module level.

---

## 6. Anti-Patterns — Full Table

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
| Zod < 4.4 in catchall paths | Prototype pollution via `__proto__` key in looseObject/passthrough |
| Zod < 4.4 CUID handler | CVE-2026-6991: SQL injection in CUID data type regexes.ts |

---

## 7. `trusted-types.ts` — DOMPurify Trusted Types Policy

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

CSP directives (start as `Content-Security-Policy-Report-Only`):

```
trusted-types default react react-dom dompurify; // error-replay solo si se adopta error tracking con replay capability
require-trusted-types-for 'script';
```

**CryptoDuels gotchas**: Si se adopta error tracking con replay, necesita su propia policy (ej: `error-replay`)
in the allow-list. GSAP SplitText may use `innerHTML` — verify in report-only
first. Wagmi/viem are pure TS, no policy needed. DOMPurify is **not** the
sanitizer — Trusted Types only enforces "value passed through a policy"; a
no-op `createHTML` defeats the protection.
