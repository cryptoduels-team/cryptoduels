# Resilience Examples — CryptoDuels Worker

Full reference implementations for the patterns described in `SKILL.md`.

---

## rpc-circuit-breaker.ts

Circuit breaker wrapping viem publicClient — per-subsystem instances.

```typescript
// apps/worker/src/resilience/rpc-circuit-breaker.ts
import {
  circuitBreaker,
  handleAll,
  ConsecutiveBreaker,
  SamplingBreaker,
  BrokenCircuitError,
} from 'cockatiel';

/**
 * Circuit breaker for Ronin RPC read calls.
 * Opens after 5 consecutive failures; tests again after 10s.
 */
export const rpcReadCircuitBreaker = circuitBreaker(handleAll, {
  halfOpenAfter: 10_000,
  breaker: new ConsecutiveBreaker(5),
});

/**
 * Circuit breaker for operator write calls (createDuel, etc.).
 * More sensitive: 3 consecutive failures, 30s recovery.
 */
export const rpcWriteCircuitBreaker = circuitBreaker(handleAll, {
  halfOpenAfter: 30_000,
  breaker: new ConsecutiveBreaker(3),
});

/**
 * Circuit breaker for Redis — sampling-based for high-throughput path.
 * Opens if >20% of requests fail in a 30s window.
 */
export const redisCircuitBreaker = circuitBreaker(handleAll, {
  halfOpenAfter: 15_000,
  breaker: new SamplingBreaker({ threshold: 0.2, duration: 30_000 }),
});

// Telemetry: log circuit state transitions
rpcReadCircuitBreaker.onBreak(() =>
  console.error('[circuit] RPC read circuit OPENED — failing fast'),
);
rpcReadCircuitBreaker.onReset(() =>
  console.info('[circuit] RPC read circuit CLOSED — resuming'),
);
rpcWriteCircuitBreaker.onBreak(() =>
  console.error('[circuit] RPC write circuit OPENED — operator paused'),
);

export { BrokenCircuitError };
```

---

## resilient-rpc.ts

Full composed policy: timeout + retry + circuit breaker + fallback transport.
This is the single export used by all worker code that touches the chain.

```typescript
// apps/worker/src/resilience/resilient-rpc.ts
import {
  wrap,
  circuitBreaker,
  bulkhead,
  retry,
  timeout,
  handleAll,
  ConsecutiveBreaker,
  ExponentialBackoff,
  TimeoutStrategy,
  BulkheadRejectedError,
  BrokenCircuitError,
} from 'cockatiel';
import { createPublicClient, createWalletClient, fallback, http, webSocket } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ronin } from '../chains/ronin'; // your chain definition

// ── Transports ────────────────────────────────────────────────────────────────

/**
 * Fallback transport: tries each RPC in order. Moves to next on failure.
 * Enable `rank: true` for automatic latency-based ordering.
 */
const rpcTransport = fallback(
  [
    http(process.env.RONIN_RPC_URL!),
    http(process.env.RONIN_RPC_FALLBACK_1 ?? ''),
    http(process.env.RONIN_RPC_FALLBACK_2 ?? ''),
  ].filter(t => t),
  { rank: false },  // set true in production for latency ranking
);

export const publicClient = createPublicClient({
  chain: ronin,
  transport: rpcTransport,
});

export const walletClient = createWalletClient({
  chain: ronin,
  transport: http(process.env.RONIN_RPC_URL!), // writes always use primary
  account: privateKeyToAccount(process.env.OPERATOR_PRIVATE_KEY as `0x${string}`),
});

// ── Policies ──────────────────────────────────────────────────────────────────

const cbRead = circuitBreaker(handleAll, {
  halfOpenAfter: 10_000,
  breaker: new ConsecutiveBreaker(5),
});

const cbWrite = circuitBreaker(handleAll, {
  halfOpenAfter: 30_000,
  breaker: new ConsecutiveBreaker(3),
});

const bhRead  = bulkhead(20, 50);   // 20 concurrent reads, 50 queued
const bhWrite = bulkhead(5, 10);    // 5 concurrent writes (operator nonce management)

const retryPolicy = retry(handleAll, {
  maxAttempts: 3,
  backoff: new ExponentialBackoff({ initialDelay: 200, maxDelay: 8_000 }),
});

const timeoutRead  = timeout(10_000, TimeoutStrategy.Cooperative);
const timeoutWrite = timeout(15_000, TimeoutStrategy.Cooperative);

// Composed: CB (outermost) → bulkhead → retry → timeout (innermost)
export const rpcReadPolicy  = wrap(cbRead,  bhRead,  retryPolicy, timeoutRead);
export const rpcWritePolicy = wrap(cbWrite, bhWrite, retryPolicy, timeoutWrite);

// ── Helper wrappers ────────────────────────────────────────────────────────────

/**
 * Execute a read against publicClient with full resilience policy.
 * fn receives the AbortSignal for cooperative cancellation.
 */
export async function rpcRead<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  return rpcReadPolicy.execute(ctx => fn(ctx.signal));
}

/**
 * Execute an operator write with full resilience policy.
 */
export async function rpcWrite<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  return rpcWritePolicy.execute(ctx => fn(ctx.signal));
}

// Usage examples:
//
// const block = await rpcRead(signal =>
//   publicClient.getBlockNumber({ signal })
// );
//
// const hash = await rpcWrite(signal =>
//   walletClient.writeContract({ ...createDuelParams, signal })
// );
```

---

## graceful-shutdown.ts

Full SIGTERM handler with drain sequence. Import once in `apps/worker/src/index.ts`.

```typescript
// apps/worker/src/shutdown/graceful-shutdown.ts
import type { WebSocketServer } from 'ws';
import type { Server } from 'http';
import type { Redis } from 'ioredis';

export interface ShutdownDeps {
  httpServer: Server;
  wsServer: WebSocketServer;
  redis: Redis;
  /** Set of duel IDs currently in-flight (waiting for VRF or tx confirmation) */
  activeDuels: Set<string>;
  /** Pause function for matchmaking queue */
  pauseMatchmaking: () => void;
}

const DRAIN_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 500;

let isShuttingDown = false;

export function registerShutdownHandlers(deps: ShutdownDeps): void {
  const handler = (signal: string) => shutdown(signal, deps);
  process.on('SIGTERM', () => handler('SIGTERM'));
  process.on('SIGINT',  () => handler('SIGINT'));
}

/** Exposed for health check endpoint */
export function getIsShuttingDown(): boolean {
  return isShuttingDown;
}

async function shutdown(signal: string, deps: ShutdownDeps): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  const { httpServer, wsServer, redis, activeDuels, pauseMatchmaking } = deps;
  console.info(`[shutdown] ${signal} received — starting drain`);

  // Step 1: Stop matchmaking (no new duels)
  try {
    pauseMatchmaking();
    console.info('[shutdown] matchmaking paused');
  } catch (err) {
    console.warn('[shutdown] failed to pause matchmaking:', err);
  }

  // Step 2: Wait for in-flight duels to resolve
  const deadline = Date.now() + DRAIN_TIMEOUT_MS;
  while (activeDuels.size > 0 && Date.now() < deadline) {
    console.info(`[shutdown] waiting for ${activeDuels.size} active duel(s)…`);
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
  }
  if (activeDuels.size > 0) {
    console.warn(`[shutdown] ${activeDuels.size} duel(s) still active after drain — proceeding`);
  }

  // Step 3: Close WebSocket connections with 1001 Going Away
  await new Promise<void>(resolve => {
    const clients = Array.from(wsServer.clients);
    if (clients.length === 0) return resolve();

    let closed = 0;
    for (const ws of clients) {
      ws.close(1001, 'Server restarting');
      ws.once('close', () => {
        closed++;
        if (closed === clients.length) resolve();
      });
    }
    // Force resolve after 5s if clients don't ack
    setTimeout(resolve, 5_000);
  });
  console.info('[shutdown] WebSocket connections closed');

  // Step 4: Close WebSocket server
  await new Promise<void>(resolve => wsServer.close(() => resolve()));

  // Step 5: Close HTTP server (stops accepting new connections)
  await new Promise<void>(resolve => httpServer.close(() => resolve()));
  console.info('[shutdown] HTTP server closed');

  // Step 6: Disconnect Redis
  try {
    await redis.quit();
    console.info('[shutdown] Redis disconnected');
  } catch (err) {
    console.warn('[shutdown] Redis disconnect error:', err);
  }

  console.info('[shutdown] clean exit');
  process.exit(0);
}
```

---

## health-endpoint.ts

Liveness + readiness checks. Mount on the worker's HTTP server.

```typescript
// apps/worker/src/health/health-endpoint.ts
import type { IncomingMessage, ServerResponse } from 'http';
import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { getIsShuttingDown } from '../shutdown/graceful-shutdown';

interface HealthDeps {
  redis: Redis;
  publicClient: PublicClient;
}

/** Liveness — is the process alive?
 *  ALWAYS returns 200 if the process is running.
 *  Do NOT check Redis/RPC here — that causes restart loops.
 */
export function livenessHandler(_req: IncomingMessage, res: ServerResponse): void {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'ok', ts: Date.now() }));
}

/** Readiness — can this instance serve traffic?
 *  Returns 503 during shutdown drain or if deps are unreachable.
 */
export async function readinessHandler(
  _req: IncomingMessage,
  res: ServerResponse,
  deps: HealthDeps,
): Promise<void> {
  // Drain mode — tell load balancer to stop routing
  if (getIsShuttingDown()) {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'draining' }));
    return;
  }

  const [redisResult, rpcResult] = await Promise.allSettled([
    deps.redis.ping().then(() => true).catch(() => false),
    deps.publicClient
      .getBlockNumber()
      .then(() => true)
      .catch(() => false),
  ]);

  const redisOk = redisResult.status === 'fulfilled' && redisResult.value;
  const rpcOk   = rpcResult.status === 'fulfilled'   && rpcResult.value;
  const ready   = redisOk && rpcOk;

  res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      status: ready ? 'ready' : 'degraded',
      checks: { redis: redisOk, rpc: rpcOk },
      ts: Date.now(),
    }),
  );
}

// ── Router (plain http, no framework) ────────────────────────────────────────

export function handleHealthRoute(
  req: IncomingMessage,
  res: ServerResponse,
  deps: HealthDeps,
): boolean {
  if (req.url === '/health/live'  && req.method === 'GET') {
    livenessHandler(req, res);
    return true;
  }
  if (req.url === '/health/ready' && req.method === 'GET') {
    void readinessHandler(req, res, deps);
    return true;
  }
  // Legacy alias used by Railway healthcheckPath
  if (req.url === '/health' && req.method === 'GET') {
    livenessHandler(req, res);
    return true;
  }
  return false;
}
```

---

## bulkhead-config.ts

Separate bulkheads per subsystem — prevents one subsystem from starving another.

```typescript
// apps/worker/src/resilience/bulkhead-config.ts
import { bulkhead, BulkheadRejectedError } from 'cockatiel';

/**
 * RPC read bulkhead — 20 concurrent, 50 queued.
 * Sized to stay under Sky Mavis HTTP limit (100 req/s shared across instances).
 */
export const rpcReadBulkhead = bulkhead(20, 50);

/**
 * RPC write bulkhead — tight limit.
 * Operator txs are sequential by nonce; excessive concurrency causes nonce conflicts.
 */
export const rpcWriteBulkhead = bulkhead(5, 10);

/**
 * Redis bulkhead — generous, Redis is fast.
 * Prevents a Redis slowdown from holding connections indefinitely.
 */
export const redisBulkhead = bulkhead(30, 100);

/**
 * WebSocket broadcast bulkhead — per-message, fast fire-and-forget.
 */
export const wsBroadcastBulkhead = bulkhead(50, 200);

/**
 * VRF request bulkhead — VRF requests are expensive (msg.value).
 * One per duel. Tight limit to prevent accidental spamming.
 */
export const vrfRequestBulkhead = bulkhead(3, 5);

export { BulkheadRejectedError };

/**
 * Helper: execute with bulkhead, return null on rejection instead of throwing.
 * Use for non-critical operations (e.g., WS broadcasts).
 */
export async function tryBulkhead<T>(
  bh: ReturnType<typeof bulkhead>,
  fn: () => Promise<T>,
): Promise<T | null> {
  try {
    return await bh.execute(fn);
  } catch (err) {
    if (err instanceof BulkheadRejectedError) return null;
    throw err;
  }
}
```

---

## startup-sequence.ts

Full ordered startup initialization. See `references/lifecycle-management.md` for the complete implementation including `initializeDeps()`, `markReady()`, and checkpoint replay.

Key pattern summary:

```typescript
// apps/worker/src/index.ts
import { initializeDeps, markReady } from './startup/startup-sequence';

async function main(): Promise<void> {
  await initializeDeps(deps); // steps 1–5: env, redis, rpc, nonce, replay
  const wsServer = await startWsServer(); // step 6: bind port
  markReady(); // step 7: health → 200
  registerShutdownHandlers({ ...deps, wsServer });
}
```

Order is critical: never accept WS connections before `markReady()`. Never skip nonce sync — a stale nonce causes all operator txs to fail silently.

---

## health-state-machine.ts

Three-state machine: `starting → ready → draining`. See `references/lifecycle-management.md` for the full implementation.

```typescript
// State transitions
// starting → ready    (init complete, markReady() called)
// ready    → draining (SIGTERM received, shutdown begins)
// draining → (none)   terminal state

import { setHealthState, getHealthState } from './startup/health-state-machine';

// In shutdown handler — first thing:
setHealthState('draining'); // → load balancer stops routing immediately

// Health endpoint returns:
// starting  → 503 { status: 'starting' }
// ready     → 200 { status: 'ready', checks: { redis: true, rpc: true } }
// draining  → 503 { status: 'draining' }
```

Invalid transitions (e.g. `draining → ready`) throw at the call site — programming error, not runtime error.

---

## Error Classification Helper

Use this to decide retry vs fail-fast in custom code:

```typescript
// apps/worker/src/resilience/error-classifier.ts

/** Returns true if the error is likely transient and safe to retry. */
export function isTransientError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;

  const msg = err.message.toLowerCase();

  // Network-level transients
  if (msg.includes('econnrefused'))  return true;
  if (msg.includes('econnreset'))    return true;
  if (msg.includes('etimedout'))     return true;
  if (msg.includes('fetch failed'))  return true;
  if (msg.includes('rate limit') || msg.includes('429')) return true;
  if (msg.includes('timeout'))       return true;

  return false;
}

/** Returns true if retrying would be pointless or dangerous. */
export function isDeterministicError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;

  const msg = err.message.toLowerCase();

  // Contract reverts — deterministic, retry wastes gas
  if (msg.includes('revert'))         return true;
  if (msg.includes('call_exception')) return true;
  if (msg.includes('execution reverted')) return true;

  // Auth / bad request
  if (msg.includes('unauthorized'))  return true;
  if (msg.includes('forbidden'))     return true;
  if (msg.includes('nonce too low')) return true;

  return false;
}
```
