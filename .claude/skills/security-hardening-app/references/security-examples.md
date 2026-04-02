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
