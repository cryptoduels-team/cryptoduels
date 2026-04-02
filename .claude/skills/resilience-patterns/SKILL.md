---
name: worker-resilience
description: >-
  Resilience and lifecycle patterns for CryptoDuels Node.js backend worker.
  Circuit breaker for Ronin RPC (cockatiel or manual), bulkhead isolation,
  timeout with AbortController, retry with exponential backoff + jitter,
  RPC failover (multiple endpoints), graceful degradation strategies,
  health checks (liveness vs readiness), graceful shutdown (SIGTERM,
  drain WS connections, flush nonce queue, save event checkpoint),
  worker lifecycle management (startup order, initialization, draining),
  Railway drainingSeconds integration, and hard-exit watchdog.
  Triggers on circuit breaker, resilience, timeout, retry, backoff,
  fallback, failover, graceful shutdown, SIGTERM, SIGINT, health check,
  liveness, readiness, bulkhead, degrade, AbortController, drain,
  startup, initialization, lifecycle, draining, startup order,
  going away, railway restart, shutdown sequence, nonce flush,
  ws close, event listener cleanup, redis quit, matchmaking drain,
  process exit, signal handler.
trigger: "cuando se implementa tolerancia a fallos, graceful shutdown, inicialización del worker, o drenado de conexiones"
scope: backend
auto_invoke:
  - "Implementing circuit breaker for RPC calls"
  - "Adding timeout and retry logic to external calls"
  - "Setting up graceful shutdown for the worker"
  - "Implementing graceful shutdown for the worker process"
  - "Designing health check endpoints"
  - "Implementing worker startup initialization sequence"
  - "Handling SIGTERM or SIGINT signal registration"
  - "Draining WebSocket connections before restart"
  - "Flushing operator nonce queue on shutdown"
  - "Cleaning up viem event listeners on process exit"
  - "Configuring Railway deploy drain period"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/health*"
    - "**/*circuit*"
    - "**/*retry*"
    - "**/*shutdown*"
    - "**/*resilience*"
    - "**/*startup*"
    - "**/*lifecycle*"
    - "**/*signal*"
    - "**/server.ts"
    - "**/worker.ts"
    - "**/main.ts"
    - "**/index.ts"
  bashPattern:
    - "shutdown"
    - "SIGTERM"
    - "SIGINT"
    - "drain"
    - "graceful"
    - "process.exit"
    - "drainingSeconds"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/lifecycle-management.md` — load only when implementing worker startup sequence, graceful shutdown, or drain logic
> - `references/resilience-examples.md` — load only when needing concrete circuit breaker, retry, or timeout code examples
> - `references/graceful-shutdown.md` — load only when implementing the full shutdown class with WS drain, nonce flush, event checkpoint
> - `references/high-availability.md` — load only when designing HA strategy, degraded modes, RPC fallback chain, or health check tiers
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. Node.js 24 LTS: `AbortSignal` perf mejorado, Permission Model estable. Patrones de resiliencia (circuit breaker, bulkhead, retry) vigentes.

# Worker Resilience — CryptoDuels Worker

## 1. Resilience Stack

Every external call passes through layers from outermost to innermost:

```
Incoming call
      │
      ▼
┌─────────────────┐
│  Circuit Breaker│  ← stops calls when service is known-bad
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│     Bulkhead    │  ← caps concurrency per subsystem
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│      Retry      │  ← retries transient failures with backoff
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│     Timeout     │  ← aborts if too slow (innermost)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│    Fallback     │  ← returns safe default or cached value
└────────┬────────┘
         │
         ▼
  External call
  (RPC / Redis / VRF)
```

**Rule**: Timeout is innermost. Circuit breaker is outermost. `wrap(cb, bulkhead, retry, timeout)` in cockatiel.

---

## 2. CryptoDuels Failure Points

| Dependency | Failure Mode | Impact | Recovery |
|---|---|---|---|
| Ronin RPC HTTP | Timeout / 429 rate limit | Cannot read chain state | Failover to secondary RPC |
| Ronin RPC HTTP | Node sync lag | Stale reads | Read from multiple, compare blocks |
| Ronin WS | Disconnect | Miss events | Reconnect + replay from last block |
| Redis | Connection refused | Cannot share state across pods | In-memory fallback (single-instance only) |
| Redis | Slow commands | Matchmaking stalls | Timeout + reject entry |
| VRF callback | Delayed > 60s | Duel stuck in ACTIVE | Extend deadline, notify players |
| Railway restart | SIGTERM | Open WS connections dropped | Graceful drain (30s) |
| Operator wallet | Nonce conflict | createDuel tx fails | Nonce queue + retry |

---

## 3. Circuit Breaker

**States:**

```
         failure >= threshold
CLOSED ─────────────────────► OPEN
  ▲                             │
  │  success                    │ halfOpenAfter (10s)
  │                             ▼
  └─────────────────────── HALF-OPEN
         test call passes
```

### cockatiel (recommended)

```typescript
import { circuitBreaker, handleAll, ConsecutiveBreaker, BrokenCircuitError } from 'cockatiel';

// Opens after 5 consecutive failures; tests again after 10s
export const rpcCircuitBreaker = circuitBreaker(handleAll, {
  halfOpenAfter: 10_000,
  breaker: new ConsecutiveBreaker(5),
});
```

Use `SamplingBreaker` for high-throughput paths (breaks if >20% of requests fail in 30s window):

```typescript
import { SamplingBreaker } from 'cockatiel';
breaker: new SamplingBreaker({ threshold: 0.2, duration: 30_000 })
```

### CryptoDuels: what to wrap

Wrap **all** `publicClient` and `walletClient` calls — not just reads. VRF request submission and operator `createDuel` calls must both be protected.

Full implementation: `references/resilience-examples.md` → `rpc-circuit-breaker.ts`

---

## 4. Timeout

Use `AbortSignal.timeout()` — cleaner than `Promise.race()` and actually cancels the operation:

```typescript
// RPC calls: 10s. Redis: 5s. Tx confirmation: 30s.
async function callWithTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  return fn(AbortSignal.timeout(ms));
}
```

**viem** supports `signal` in transport options. Pass it through:

```typescript
import { http, createPublicClient } from 'viem';
const client = createPublicClient({
  transport: http(RPC_URL, { timeout: 10_000 }),  // viem native timeout
});
```

**Why not `Promise.race()`**: The losing promise keeps running, consuming resources. `AbortSignal` cancels it at the source.

**Default timeouts for CryptoDuels:**

| Operation | Timeout |
|---|---|
| RPC read (eth_call, getLogs) | 10s |
| Redis get/set | 5s |
| Redis blocking ops | 30s |
| Tx broadcast | 15s |
| Tx confirmation wait | 120s |
| WS message send | 5s |

---

## 5. Retry with Backoff

**Formula** (cockatiel `ExponentialBackoff` uses decorrelated jitter by default):

```
delay = min(initialDelay × 2^attempt + jitter, maxDelay)
```

```typescript
import { retry, handleAll, ExponentialBackoff } from 'cockatiel';

export const rpcRetry = retry(handleAll, {
  maxAttempts: 3,
  backoff: new ExponentialBackoff({ initialDelay: 200, maxDelay: 8_000 }),
});
```

### Error classification — retry vs no-retry

| Error Type | Retry? | Reason |
|---|---|---|
| Network timeout | YES | Transient |
| 429 rate limited | YES | Transient, with longer backoff |
| DNS resolution failure | YES | Transient |
| HTTP 500 / 503 | YES | Transient server error |
| Contract revert (`0x...`) | NO | Deterministic — retry won't fix |
| Nonce too low | NO | Logic error, fix nonce first |
| HTTP 401 / 403 | NO | Auth error |
| `CALL_EXCEPTION` | NO | On-chain logic rejection |
| `BulkheadRejectedError` | NO | Shed load, don't retry |
| `BrokenCircuitError` | NO | Circuit open — fail fast |

---

## 6. RPC Failover

Use viem's `fallback()` transport — tries each in order, moves to next on failure:

```typescript
import { createPublicClient, fallback, http } from 'viem';

export const publicClient = createPublicClient({
  chain: ronin,
  transport: fallback([
    http(process.env.RONIN_RPC_URL!),          // Sky Mavis (primary)
    http(process.env.RONIN_RPC_FALLBACK_1!),   // Chainstack
    http(process.env.RONIN_RPC_FALLBACK_2!),   // dRPC / Moralis
  ]),
});
```

Enable `rank: true` in `fallback()` options for automatic latency-based ordering.

**Endpoint priority for Ronin:**

| Priority | Provider | Note |
|---|---|---|
| 1 | Sky Mavis RPC | Requires API key, highest limits |
| 2 | Chainstack | Dedicated node, paid |
| 3 | dRPC / Moralis | Public fallback |

---

## 7. Bulkhead

Isolate subsystems so a flood of RPC reads doesn't starve operator write slots:

```typescript
import { bulkhead } from 'cockatiel';

// Separate limits per subsystem
export const rpcReadBulkhead   = bulkhead(20, 50);   // 20 concurrent, 50 queued
export const rpcWriteBulkhead  = bulkhead(5,  10);   // operator txs — tight limit
export const redisBulkhead     = bulkhead(30, 100);
export const wsBroadcastBulkhead = bulkhead(50, 200);
```

| Subsystem | Max Concurrent | Reasoning |
|---|---|---|
| RPC reads | 20 | HTTP: 100 req/s limit, share headroom |
| RPC writes (operator) | 5 | Sequential nonce management |
| Redis | 30 | Low-latency ops, generous limit |
| WS broadcasts | 50 | Per-message, fast operations |

---

## 8. Graceful Shutdown

Railway sends `SIGTERM` on redeploy. The worker has `drainingSeconds` to finish.

**Shutdown sequence:**

```
SIGTERM / SIGINT received
      │
      ▼
1. isShuttingDown = true    ← health /readyz → 503 immediately
2. Stop accepting new WS    ← wsServer.close() stops new upgrades
3. Notify WS clients        ← send close frame 1001 "Server restarting"
4. Drain WS connections     ← wait for clients to ack close (max 10s)
5. Pause matchmaking        ← stop popping new pairs; save queue to Redis
6. Flush nonce queue        ← wait for in-flight txs (max 20s); save remainder
7. Unsubscribe event        ← viem watchContractEvent unwatch(); save block
   listeners                   checkpoint to Redis
8. redis.quit()             ← graceful disconnect (not disconnect())
9. httpServer.close()       ← stop HTTP after readyz already returns 503
10. log final state + process.exit(0)
```

**Hard watchdog** (runs in parallel with sequence):
```
setTimeout → process.exit(1)   ← fires at drainingSeconds - 2s if not done
```

Key signal handling:
```typescript
// process.once() — ignore a second signal while draining
process.once('SIGTERM', () => void shutdown('SIGTERM', deps));
process.once('SIGINT',  () => void shutdown('SIGINT', deps));
```

**`railway.toml`** — configure drain time:
```toml
[deploy]
healthcheckPath    = "/healthz"
healthcheckTimeout = 30
restartPolicyType  = "on_failure"
drainingSeconds    = 30
```

**Railway shutdown timeline:**
```
t=0s    SIGTERM → isShuttingDown = true → /readyz returns 503
t=1-28s Worker drains: WS clients, nonce queue, event listeners, Redis
t=28s   Worker calls process.exit(0)  ← hard watchdog fires at t=28s
t=30s   Railway sends SIGKILL (if process still running)
```

Full `GracefulShutdown` class with WS drain, nonce flush, event cleanup: `references/graceful-shutdown.md`

---

## 9. Worker Lifecycle Management

Full detail and code examples: `references/lifecycle-management.md`

### Startup Initialization Order

Dependencies must initialize in strict order. Fail fast on any critical step.

| Step | Action | Failure Behavior |
|---|---|---|
| 1 | Load config — validate all required env vars | `process.exit(1)` immediately |
| 2 | Connect Redis — retry 3×, 1s apart | Fatal if still unreachable |
| 3 | Connect Ronin RPC — verify with `getBlockNumber()` | Fatal if unreachable |
| 4 | Sync nonce counter — `getTransactionCount(operator, 'pending')` | Fatal; cannot send txs |
| 5 | Replay missed events — `getLogs` backfill from last checkpoint block | Log warning on failure, continue |
| 6 | Start WS server — begin accepting connections | Fatal if port bind fails |
| 7 | Set health state → `ready` | Health endpoint returns 200 |

Never accept WS connections before step 7. Never skip step 4 — a stale nonce causes all operator txs to fail.

### Health Check State Machine

| State | Trigger | `/health/ready` response | Accepts new WS? |
|---|---|---|---|
| `starting` | Process launch | 503 | No |
| `ready` | All init steps complete | 200 | Yes |
| `draining` | SIGTERM received | 503 | No |

Transitions: `starting → ready` (init complete) · `ready → draining` (SIGTERM) · no transition back from `draining`.

---

## 10. Health Checks (Liveness vs Readiness)

Two distinct endpoints. Never conflate them.

| Probe | Path | Question | Checks | Failure action |
|---|---|---|---|---|
| Liveness | `GET /healthz` | "Is process alive?" | None (always 200 if running) | Orchestrator restarts pod |
| Readiness | `GET /readyz` | "Can it serve traffic?" | Redis ping + RPC reachable | Orchestrator stops routing |

**Critical**: Do NOT check Redis/RPC in the **liveness** probe. If Redis is down, restarting the worker won't fix it — it just causes a restart loop.

```typescript
// Liveness — always 200 if process is running
app.get('/healthz', (_req, res) => { res.json({ status: 'ok' }); });

// Readiness — checks dependencies
app.get('/readyz', async (_req, res) => {
  if (isShuttingDown) return res.status(503).json({ status: 'draining' });
  const [redisOk, rpcOk] = await Promise.allSettled([
    redis.ping().then(() => true).catch(() => false),
    publicClient.getBlockNumber().then(() => true).catch(() => false),
  ]);
  const ready = redisOk.status === 'fulfilled' && redisOk.value
             && rpcOk.status === 'fulfilled' && rpcOk.value;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'degraded' });
});
```

Railway only supports `healthcheckPath` (liveness). Use `/healthz` there. Use `/readyz` for internal monitoring.

---

## 11. Graceful Degradation

What to do when each dependency is unavailable — keep serving what you can.

| Dependency Down | Immediate Action | User Impact | Never Do |
|---|---|---|---|
| Ronin RPC | Pause matchmaking; keep existing WS open; broadcast "network issue" | No new duels; existing duels wait | Don't disconnect all players |
| Redis | Fall back to in-memory Map (single-instance only); alert ops | Multi-instance state lost | Don't crash; don't silently drop state |
| VRF delayed >60s | Extend timeout; send WS event `duel:waiting_result`; retry VRF request | Players see "waiting" state | Don't resolve with default or cancel silently |
| Railway restart | Drain sequence (section 8) | Brief reconnect for players | Don't drop mid-duel; don't kill instantly |
| Operator wallet empty | Alert immediately; pause new duels; serve existing | No new entries | Don't silently fail txs |

---

## 12. Composing Policies (cockatiel)

`wrap()` applies policies outermost-first. Order matters.

```typescript
import { wrap, circuitBreaker, bulkhead, retry, timeout, handleAll,
         ConsecutiveBreaker, ExponentialBackoff, TimeoutStrategy } from 'cockatiel';

const cbPolicy      = circuitBreaker(handleAll, { halfOpenAfter: 10_000, breaker: new ConsecutiveBreaker(5) });
const bulkPolicy    = bulkhead(20, 50);
const retryPolicy   = retry(handleAll, { maxAttempts: 3, backoff: new ExponentialBackoff() });
const timeoutPolicy = timeout(10_000, TimeoutStrategy.Cooperative);

// Order: circuit breaker (outermost) → bulkhead → retry → timeout (innermost)
export const rpcPolicy = wrap(cbPolicy, bulkPolicy, retryPolicy, timeoutPolicy);

// Usage
const block = await rpcPolicy.execute(signal => publicClient.getBlockNumber());
```

---

## 13. High Availability Design

Full detail: `references/high-availability.md`

CryptoDuels handles **real money** — downtime means stuck duels and locked funds. Every availability decision prioritizes fund safety over feature availability.

### Key Concepts

**RPC fallback chain** — Primary WS → Secondary WS → HTTP polling (2s interval). WS for push-based events; HTTP as degraded fallback. Combine viem `fallback()` (section 6) with WS reconnect from `.claude/skills/on-chain-event-listener`.

**Worker failover** — Railway auto-restart (`restartPolicyType = "on_failure"`) + checkpoint recovery on startup (event replay from last saved block + nonce resync). Single-instance by design — accepts < 30s unavailability over distributed leader election complexity. Cross-ref: `.claude/skills/duel-state-recovery`.

**Health check tiers** — Three levels, not one:

| Tier | Endpoint | Checks |
|---|---|---|
| Liveness | `/healthz` | None (process alive) |
| Readiness | `/readyz` | Redis + RPC + nonce synced |
| Deep health | `/health/detail` | All deps + block height + queue depth + operator RON balance |

**Degraded mode hierarchy** — Four modes, never binary:

| Mode | What works |
|---|---|
| Full service | Everything |
| Read-only | Existing WS open, cached balances; no new duels |
| Maintenance | Only withdrawals (on-chain, no operator needed) |
| Offline | Smart contract `withdraw()` / `cancelDuel()` still work directly |

**Anti-pattern: binary up/down** — Always have intermediate degraded states. A worker that can serve withdrawals but not new duels is vastly better than one that crashes entirely.

---

## 14. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| Retry non-idempotent mutations without dedup | Creates duplicate duels / double charges | Idempotency key on every `createDuel` tx |
| Retry on contract revert | Will always fail, wastes gas | Classify errors; never retry reverts |
| Liveness probe checks Redis/RPC | Causes restart loops when deps are down | Liveness = process-only; readiness = deps |
| No circuit breaker on RPC | One slow endpoint starves the event loop | Always wrap external calls |
| Global catch-all retry | Retries auth failures, 404s, etc. | Use `handleType(NetworkError)` or error filter |
| Timeout without AbortSignal | Underlying call keeps running after timeout fires | Use `AbortSignal.timeout()` or viem `timeout` option |
| Bulkhead too large | Provides false sense of safety; allows overload | Size to actual resource limits |
| Missing `finally` in bulkhead wrapper | Active count never decrements on error | Cockatiel handles this; manual impls must use `finally` |
| Shutdown without draining duels | Active duel left in ACTIVE with no resolution | Track active duels; wait with timeout |
| `process.exit()` before Redis quit | Pub/sub messages lost; inconsistent state | Always `await redis.quit()` before exit |
| No jitter on retry | Thundering herd — all workers retry simultaneously | `ExponentialBackoff` uses decorrelated jitter by default |
| Sharing one circuit breaker across subsystems | Redis failure trips RPC circuit breaker | Separate circuit breakers per subsystem |
| `process.on()` instead of `process.once()` | Handler fires multiple times during shutdown | Use `process.once()` |
| Using WS close code 1000 | Client may not auto-reconnect | Use 1001 Going Away |
| No hard watchdog | Process hangs if a step deadlocks | Always set `setTimeout(process.exit(1), ...)` |
| `redis.disconnect()` on shutdown | Buffered writes lost | Always `redis.quit()` |
| Submitting new txs during drain | Nonce gaps, partial state | Check `!accepting` guard in NonceQueue |

---

## 15. Reference Map

| Topic | Location |
|---|---|
| Full resilience code examples | `references/resilience-examples.md` |
| Startup sequence + health state machine | `references/lifecycle-management.md` |
| Full GracefulShutdown class (WS drain, nonce flush, event cleanup) | `references/graceful-shutdown.md` |
| High availability: RPC fallback, failover, degraded modes, health tiers | `references/high-availability.md` |
| Operator wallet / nonce queue | `.claude/skills/operator-wallet-management` |
| On-chain event listener / WS reconnect | `.claude/skills/on-chain-event-listener` |
| Railway deploy config | `.claude/skills/railway-general-knowledge` |
| WebSocket protocol / matchmaking | `.claude/skills/ws-protocol` |
| cockatiel docs | https://github.com/connor4312/cockatiel |
| viem fallback transport | https://viem.sh/docs/clients/transports/fallback.html |
| AWS backoff+jitter article | https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/ |
