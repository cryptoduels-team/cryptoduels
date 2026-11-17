# Lifecycle Management — CryptoDuels Worker

Full reference implementations for worker startup, health state machine, and lifecycle patterns described in `SKILL.md` section 11.

---

## startup-sequence.ts

Ordered dependency initialization with fail-fast behavior. Import and call `runWorker()` from `apps/worker/src/index.ts`.

```typescript
// apps/worker/src/startup/startup-sequence.ts
import type { Redis } from 'ioredis';
import type { PublicClient, WalletClient } from 'viem';
import { setHealthState } from './health-state-machine';

export interface WorkerDeps {
  redis: Redis;
  publicClient: PublicClient;
  walletClient: WalletClient;
  operatorAddress: `0x${string}`;
}

/** Steps are executed in order. A fatal step aborts the process. */
async function step(
  name: string,
  fn: () => Promise<void>,
  fatal = true,
): Promise<void> {
  const t0 = Date.now();
  try {
    await fn();
    console.info(`[startup] ✓ ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    if (fatal) {
      console.error(`[startup] ✗ ${name} — FATAL`, err);
      process.exit(1);
    } else {
      console.warn(`[startup] ⚠ ${name} — non-fatal, continuing`, err);
    }
  }
}

/**
 * Initialize all worker dependencies in order.
 * The health state starts as 'starting' and is set to 'ready' at the end.
 *
 * Steps:
 * 1. Validate env vars
 * 2. Connect Redis
 * 3. Connect Ronin RPC
 * 4. Sync nonce counter
 * 5. Replay missed events
 * 6. (caller starts WS server after this function returns)
 * 7. Set health → ready
 */
export async function initializeDeps(deps: WorkerDeps): Promise<void> {
  // Step 1: Env vars — validated at module load, but assert here for clarity
  await step('validate env vars', async () => {
    const required = [
      'RONIN_RPC_URL',
      'OPERATOR_PRIVATE_KEY',
      'VAULT_ADDRESS',
      'USDC_ADDRESS',
      'VRF_ADDRESS',
    ];
    const missing = required.filter(k => !process.env[k]);
    if (missing.length > 0) {
      throw new Error(`Missing required env vars: ${missing.join(', ')}`);
    }
  });

  // Step 2: Redis
  await step('connect Redis', async () => {
    await deps.redis.ping();
    console.info('[startup] Redis OK');
  });

  // Step 3: Ronin RPC
  await step('connect Ronin RPC', async () => {
    const block = await deps.publicClient.getBlockNumber();
    console.info(`[startup] Ronin RPC OK — block ${block}`);
  });

  // Step 4: Sync nonce (fatal — cannot send any txs without it)
  await step('sync nonce counter', async () => {
    const nonce = await deps.publicClient.getTransactionCount({
      address: deps.operatorAddress,
      blockTag: 'pending',
    });
    // Store in nonce manager (import from operator-wallet-management skill)
    process.env._OPERATOR_NONCE_INIT = String(nonce);
    console.info(`[startup] Nonce synced — next: ${nonce}`);
  });

  // Step 5: Replay missed events (non-fatal — logs warning, continues)
  await step(
    'replay missed events',
    async () => {
      const checkpoint = await loadCheckpoint(deps.redis);
      if (!checkpoint) {
        console.info('[startup] No checkpoint found — starting from current block');
        return;
      }
      const currentBlock = await deps.publicClient.getBlockNumber();
      const fromBlock = BigInt(checkpoint.lastBlock) + 1n;
      if (fromBlock > currentBlock) {
        console.info('[startup] No missed blocks since checkpoint');
        return;
      }
      console.info(
        `[startup] Replaying events from block ${fromBlock} to ${currentBlock}`,
      );
      // getLogs backfill — import your event listener here
      // await replayVaultEvents({ fromBlock, toBlock: currentBlock, publicClient });
    },
    false, // non-fatal
  );
}

/** Call this AFTER the WS server has been bound and is accepting connections. */
export function markReady(): void {
  setHealthState('ready');
  console.info('[startup] Worker ready — accepting connections');
}

// ── Helpers ────────────────────────────────────────────────────────────────────

interface Checkpoint {
  lastBlock: number;
}

async function loadCheckpoint(redis: Redis): Promise<Checkpoint | null> {
  const raw = await redis.get('worker:checkpoint');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Checkpoint;
  } catch {
    return null;
  }
}
```

### Usage in index.ts

```typescript
// apps/worker/src/index.ts (excerpt)
import { initializeDeps, markReady } from './startup/startup-sequence';
import { registerShutdownHandlers } from './shutdown/graceful-shutdown';

async function main(): Promise<void> {
  // Build deps (redis, publicClient, walletClient)…
  await initializeDeps(deps);

  // Step 6: Start WS server (fatal — exits if port bind fails)
  const wsServer = await startWsServer();

  // Step 7: Mark ready
  markReady();

  registerShutdownHandlers({ ...deps, wsServer, activeDuels, pauseMatchmaking });
}

main().catch(err => {
  console.error('[main] Unhandled startup error', err);
  process.exit(1);
});
```

---

## health-state-machine.ts

Three-state health machine: `starting → ready → draining`. Export the state getter for the health endpoint.

```typescript
// apps/worker/src/startup/health-state-machine.ts

export type HealthState = 'starting' | 'ready' | 'draining';

let currentState: HealthState = 'starting';

const VALID_TRANSITIONS: Record<HealthState, HealthState[]> = {
  starting: ['ready'],
  ready:    ['draining'],
  draining: [],  // terminal — no recovery from draining
};

/**
 * Transition the health state.
 * Throws if the transition is invalid — this is a programming error, not a runtime error.
 */
export function setHealthState(next: HealthState): void {
  const allowed = VALID_TRANSITIONS[currentState];
  if (!allowed.includes(next)) {
    throw new Error(
      `Invalid health transition: ${currentState} → ${next}. Allowed: ${allowed.join(', ') || 'none'}`,
    );
  }
  const prev = currentState;
  currentState = next;
  console.info(`[health] state: ${prev} → ${next}`);
}

export function getHealthState(): HealthState {
  return currentState;
}

// ── HTTP handler ──────────────────────────────────────────────────────────────

import type { IncomingMessage, ServerResponse } from 'http';
import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';

interface HealthDeps {
  redis: Redis;
  publicClient: PublicClient;
}

/**
 * GET /health/ready
 *
 * - `starting`  → 503 { status: 'starting' }
 * - `ready`     → 200 { status: 'ready', checks: { redis, rpc } }
 * - `draining`  → 503 { status: 'draining' }
 */
export async function readinessHandler(
  _req: IncomingMessage,
  res: ServerResponse,
  deps: HealthDeps,
): Promise<void> {
  const state = getHealthState();

  if (state === 'starting' || state === 'draining') {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: state, ts: Date.now() }));
    return;
  }

  // state === 'ready' — verify deps are still reachable
  const [redisResult, rpcResult] = await Promise.allSettled([
    deps.redis.ping().then(() => true).catch(() => false),
    deps.publicClient.getBlockNumber().then(() => true).catch(() => false),
  ]);

  const redisOk = redisResult.status === 'fulfilled' && redisResult.value;
  const rpcOk   = rpcResult.status   === 'fulfilled' && rpcResult.value;
  const healthy = redisOk && rpcOk;

  res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      status: healthy ? 'ready' : 'degraded',
      checks: { redis: redisOk, rpc: rpcOk },
      ts: Date.now(),
    }),
  );
}

/**
 * GET /health/live  (liveness — always 200 if process is running)
 */
export function livenessHandler(_req: IncomingMessage, res: ServerResponse): void {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'ok', ts: Date.now() }));
}
```

### Integration with shutdown

In `graceful-shutdown.ts`, call `setHealthState('draining')` as the first step so the load balancer stops routing immediately:

```typescript
import { setHealthState } from '../startup/health-state-machine';

async function shutdown(signal: string, deps: ShutdownDeps): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  setHealthState('draining');  // ← immediately returns 503 to load balancer
  console.info(`[shutdown] ${signal} received — draining`);
  // … rest of drain sequence
}
```

---

## Railway config reference (`.railway/railway.ts`)

Este repo no tiene `railway.toml`: la config vive en `.railway/railway.ts` (deploy config generada).

```ts
// .railway/railway.ts (extracto)
start: 'node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/index.js',
healthcheck: "/healthz",
healthcheckTimeout: 60,
deploy: { drainingSeconds: 30, restartPolicyType: "ALWAYS" },
```

`drainingSeconds = 30` is the window between Railway sending `SIGTERM` and `SIGKILL`. The worker sets its internal drain deadline to `(config.drainingSeconds - 2) * 1000` = `28s` (`apps/worker/src/bootstrap.ts:346`) so `process.exit(0)` fires before the forced kill. `DRAINING_SECONDS` can override it per environment (`apps/worker/src/config/env-validator.ts`).
