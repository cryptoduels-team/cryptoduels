---
name: resilience-patterns
description: >-
  Resilience patterns for CryptoDuels Node.js backend worker.
  Circuit breaker for Ronin RPC (cockatiel or manual), bulkhead isolation,
  timeout with AbortController, retry with exponential backoff + jitter,
  RPC failover (multiple endpoints), graceful degradation strategies,
  health checks (liveness vs readiness), graceful shutdown (SIGTERM,
  drain WS connections, finish in-flight duels), and worker lifecycle
  management (startup, initialization, draining).
  Triggers on circuit breaker, resilience, timeout, retry, backoff,
  fallback, failover, graceful shutdown, SIGTERM, health check,
  liveness, readiness, bulkhead, degrade, AbortController,
  startup, initialization, lifecycle, draining, startup order.
trigger: "cuando se implementa tolerancia a fallos, graceful shutdown, o inicialización del worker"
scope: backend
auto_invoke:
  - "Implementing circuit breaker for RPC calls"
  - "Adding timeout and retry logic to external calls"
  - "Setting up graceful shutdown for the worker"
  - "Designing health check endpoints"
  - "Implementing worker startup initialization sequence"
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
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/lifecycle-management.md` — load only when implementing worker startup sequence, graceful shutdown, or drain logic
> - `references/resilience-examples.md` — load only when needing concrete circuit breaker, retry, or timeout code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Resilience Patterns — CryptoDuels Worker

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

- **Closed**: Normal. All calls pass through.
- **Open**: All calls fail fast with `BrokenCircuitError`. No upstream traffic.
- **Half-open**: One test call allowed. Success → Closed. Failure → Open again.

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

Default: `initialDelay=128ms`, `maxDelay=30s`, `exponent=2`.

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
import { ronin } from './chains/ronin';

export const publicClient = createPublicClient({
  chain: ronin,
  transport: fallback([
    http(process.env.RONIN_RPC_URL!),          // Sky Mavis (primary)
    http(process.env.RONIN_RPC_FALLBACK_1!),   // Chainstack
    http(process.env.RONIN_RPC_FALLBACK_2!),   // dRPC / Moralis
  ]),
});
```

**Endpoint priority for Ronin:**

| Priority | Provider | Note |
|---|---|---|
| 1 | Sky Mavis RPC | Requires API key, highest limits |
| 2 | Chainstack | Dedicated node, paid |
| 3 | dRPC / Moralis | Public fallback |

Enable `rank: true` in `fallback()` options for automatic latency-based ordering (measures each endpoint and prefers the fastest stable one).

Full example: `references/resilience-examples.md` → `resilient-rpc.ts`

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

`bulkhead(maxConcurrent, maxQueue)` — exceeding queue throws `BulkheadRejectedError`.

**Sizing guide:**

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
SIGTERM received
      │
      ▼
1. Set isShuttingDown = true → health check returns 503
2. Stop accepting new WS connections
3. Pause matchmaking queue (stop popping new pairs)
4. Wait for in-flight duels to resolve (max 30s)
5. Close all WS connections with code 1001 "Going Away"
6. server.close() → stop HTTP
7. Redis disconnect
8. process.exit(0)
```

```typescript
let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[shutdown] ${signal} received — draining`);

  matchmakingQueue.pause();

  // Wait for active duels, max 30s
  const deadline = Date.now() + 30_000;
  while (activeDuels.size > 0 && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 500));
  }

  // Close WS connections with 1001 Going Away
  for (const ws of wsServer.clients) {
    ws.close(1001, 'Server restarting');
  }

  await new Promise<void>(resolve => wsServer.close(() => resolve()));
  await new Promise<void>(resolve => httpServer.close(() => resolve()));
  await redis.quit();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
```

**`railway.toml`** — configure drain time:
```toml
[deploy]
healthcheckPath = "/health"
healthcheckTimeout = 30
restartPolicyType = "on_failure"
```

Full implementation: `references/resilience-examples.md` → `graceful-shutdown.ts`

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

### Railway `drainingSeconds`

```toml
# railway.toml
[deploy]
drainingSeconds = 30
healthcheckPath = "/health"
```

Railway sends `SIGTERM`, then waits `drainingSeconds` before sending `SIGKILL`. The worker uses this window to drain WS connections and finish in-flight duels. After 30s, Railway force-kills the process regardless. Set the drain deadline in shutdown logic to `drainingSeconds - 2s` to ensure a clean `process.exit(0)` before the kill.

Full code: `references/lifecycle-management.md` → `startup-sequence.ts`, `health-state-machine.ts`

---

## 10. Health Checks (Liveness vs Readiness)

Two distinct endpoints. Never conflate them.

| Probe | Path | Question | Checks | Failure action |
|---|---|---|---|---|
| Liveness | `GET /health/live` | "Is process alive?" | None (always 200 if running) | Orchestrator restarts pod |
| Readiness | `GET /health/ready` | "Can it serve traffic?" | Redis ping + RPC reachable | Orchestrator stops routing |

**Critical**: Do NOT check Redis/RPC in the **liveness** probe. If Redis is down, restarting the worker won't fix it — it just causes a restart loop.

```typescript
// Liveness — always 200 if process is running
app.get('/health/live', (_req, res) => {
  res.json({ status: 'ok' });
});

// Readiness — checks dependencies
app.get('/health/ready', async (_req, res) => {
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

Railway only supports `healthcheckPath` (liveness). Use `/health/live` there. Deploy readiness checks via internal monitoring (Sentry, Better Stack).

Full implementation: `references/resilience-examples.md` → `health-endpoint.ts`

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

**Why this order:**
- Timeout innermost: limits single-attempt duration.
- Retry wraps timeout: retries failed/timed-out attempts.
- Bulkhead wraps retry: caps total concurrent chains.
- Circuit breaker outermost: skips the whole stack when service is known-bad.

---

## 13. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| Retry non-idempotent mutations without dedup | Creates duplicate duels / double charges | Idempotency key on every `createDuel` tx |
| Retry on contract revert | Will always fail, wastes gas | Classify errors; never retry reverts |
| Liveness probe checks Redis/RPC | Causes restart loops when deps are down | Liveness = process-only; readiness = deps |
| No circuit breaker on RPC | One slow endpoint starves the event loop | Always wrap external calls |
| Global catch-all retry | Retries auth failures, 404s, etc. | Use `handleType(NetworkError)` or error filter |
| Timeout without AbortSignal | Underlying call keeps running after timeout fires | Use `AbortSignal.timeout()` or viem `timeout` option |
| Bulkhead too large | Provides false sense of safety; allows overload | Size to actual resource limits (DB conns, RPC quota) |
| Missing `finally` in bulkhead wrapper | Active count never decrements on error | Cockatiel handles this; manual impls must use `finally` |
| Shutdown without draining duels | Active duel left in ACTIVE with no resolution | Track active duels; wait with timeout |
| `process.exit()` before Redis quit | Pub/sub messages lost; inconsistent state | Always `await redis.quit()` before exit |
| No jitter on retry | Thundering herd — all workers retry simultaneously | `ExponentialBackoff` uses decorrelated jitter by default |
| Sharing one circuit breaker across subsystems | Redis failure trips RPC circuit breaker | Separate circuit breakers per subsystem |

---

## 14. Reference Map

| Topic | Location |
|---|---|
| Full code examples | `references/resilience-examples.md` |
| Startup sequence + health state machine | `references/lifecycle-management.md` |
| Operator wallet / nonce queue | `.claude/skills/operator-wallet-management` |
| On-chain event listener / WS reconnect | `.claude/skills/evm-event-listener` |
| Railway deploy config | `.claude/skills/railway-general-knowledge` (if available) |
| WebSocket protocol / matchmaking | `.claude/skills/ws-protocol` (if available) |
| cockatiel docs | https://github.com/connor4312/cockatiel |
| viem fallback transport | https://viem.sh/docs/clients/transports/fallback.html |
| AWS backoff+jitter article | https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/ |
