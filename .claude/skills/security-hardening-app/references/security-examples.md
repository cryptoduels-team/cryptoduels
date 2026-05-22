# Security Examples — Full Code

Complete, production-ready implementations for CryptoDuels.

---

## 1. `csp-config.ts` — CSP Policy Builder

```ts
// apps/web/src/security/csp-config.ts

const WORKER_WS_ORIGIN = process.env.NEXT_PUBLIC_WS_URL
  ? new URL(process.env.NEXT_PUBLIC_WS_URL).origin
  : 'wss://ws.cryptoduels.gg';

const RONIN_RPC_ORIGIN = 'https://api.roninchain.com';
const RONIN_SENTRY = 'https://o*.ingest.sentry.io';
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
    // Worker WS connection + Ronin RPC + Sentry
    `connect-src 'self' ${WORKER_WS_ORIGIN} ${RONIN_RPC_ORIGIN} ${RONIN_SENTRY}`,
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
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), unload=()',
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

## 4. `rate-limiter.ts` — In-Memory Token Bucket Per-Connection

**Actual implementation** (`apps/worker/src/ws/rate-limiter.ts`): in-memory token
bucket stored in `WeakMap<WebSocket, Map<string, TokenBucket>>`. Automatic GC cleanup
when the socket is collected. No Redis dependency.

Message type names must match the WS protocol exactly: `queue:join`, `queue:leave`,
`duel:choose` (not `join_queue`/`cancel_queue`).

```ts
// apps/worker/src/ws/rate-limiter.ts (abridged — see actual file for full impl)
import type { WebSocket } from 'ws';

const RATE_LIMITS: Record<string, { capacity: number; refillRate: number }> = {
  'queue:join':  { capacity: 3, refillRate: 1 },
  'queue:leave': { capacity: 3, refillRate: 1 },
  'duel:choose': { capacity: 2, refillRate: 1 },
  _default:      { capacity: 10, refillRate: 5 },
};

// Global: 60 messages/min per connection, checked after per-type
const GLOBAL_LIMIT = { capacity: 60, refillRate: 1 };
export const MAX_VIOLATIONS = 3;

const bucketsBySocket = new WeakMap<WebSocket, Map<string, TokenBucket>>();

export function checkRateLimit(ws: WebSocket, messageType: string): boolean {
  // 1. Check per-type bucket
  // 2. Only if passed, consume global bucket
  // Returns false if either bucket is exhausted
}
```

Usage in WS message handler:

```ts
if (!checkRateLimit(ws, msg.type)) {
  ws.send(JSON.stringify({ type: 'error', code: 'RATE_LIMITED' }));
  ws.rateLimitViolations++;
  if (ws.rateLimitViolations >= MAX_VIOLATIONS) ws.close(4003, 'Rate limit exceeded');
  return;
}
```

**When to use Redis sliding window instead**: if you need limits that survive
reconnection (e.g., global daily duel count per wallet), use the Redis sliding window
pattern. Key: `rl:{playerId}:{messageType}`, TTL: `windowSeconds * 2`.
See the original Redis pattern in git history if needed.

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
  SENTRY_DSN: z.string().url().optional(),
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
  // SENTRY_DSN is server-only (no NEXT_PUBLIC_ prefix)
  SENTRY_DSN: z.string().url().optional(),
});

const parsed = webEnvSchema.safeParse({
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
  NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
  NEXT_PUBLIC_USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS,
  NEXT_PUBLIC_VAULT_ADDRESS: process.env.NEXT_PUBLIC_VAULT_ADDRESS,
  SENTRY_DSN: process.env.SENTRY_DSN,
});

if (!parsed.success) {
  const missing = parsed.error.errors.map(e => e.path.join('.')).join(', ');
  throw new Error(`[config] Missing/invalid env vars: ${missing}`);
}

export const clientEnv = parsed.data;
```

Import `clientEnv` in modules instead of reading `process.env` directly.
This guarantees type safety and validation at the module level.
