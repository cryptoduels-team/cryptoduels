---
name: resilience-patterns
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
> - `references/library-choice.md` — load only when evaluating cockatiel vs opossum, considering migration, or needing opossum equivalent snippets
> - `references/breaker-and-backoff-detail.md` — load only para CountBreaker, persistencia de estado del breaker, o fórmulas de jitter extendidas
> - `references/advanced-patterns.md` — load only para hedged requests, retry budget, timeout budget propagation, DLQ de WS, o VRF callback retry
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-08-04 (updated 2026-08-18). Node.js 22 active LTS. Cockatiel: npm latest **v4.0.0** (May 2026). GitHub releases solo muestra v2.0.0 — v3/v4 son npm-only sin release tags. Breaking v4: Node `>=22`, ESM-only (`"type": "module"`). Features nuevos: `halfOpenSampling` en circuit breaker, bulkhead queue starvation fix, `structuredClone` para breaker state, AbortSignal propagation en half-open. Cockatiel `CountBreaker`/`breaker.toJSON()` vigentes. **Skynet RPC sunset (Q1 2026)**: priority → Alchemy → Chainstack → dRPC → public. Undici CVE-2026-22036: upgrade ≥ 6.23.0 / 7.18.2 (decompression unbounded). Verificar: `npm ls undici`.

> **viem 2.55.18 — cambios relevantes para CryptoDuels (2026-08-11):**
> - **SIWE RFC 3339 (BREAKING)** — `verifySiweMessage` ahora exige que el campo `expirationTime` y `notBefore` del SIWE message sean strings RFC 3339 válidos (ej: `2026-08-19T10:30:00Z`). Si CryptoDuels construye manualmente el SIWE message con formato no RFC-3339 (ej: `2026-08-19 10:30:00`), `verifySiweMessage` lanzará `SIWE_EXPIRED_INVALID` → auth fallará para todos los jugadores nuevos. **Fix**: usar `new Date().toISOString()` para timestamps SIWE. Source: github.com/wevm/viem/pull/4990.
> - **Operator Fee estimation (BREAKING post-Isthmus)** — `getOperatorFee()` del Gas Price Oracle cambió signature tras upgrade Isthmus de Ronin L2. `viem` 2.55.17 añadió `op: { getOperatorFee() }` como util para estimar fees del operator wallet en L2 OP Stack. **IMPACTO DIRECTO**: la estimación de gas del operator wallet en el worker puede necesitar `op.feesPerGas` adicional. Ver `operator-wallet-management` § 4. Source: github.com/wevm/viem/pull/4290.
> - **simulateCalls asset discovery (mejora de robustez)** — simulateCalls ahora maneja tokens que pueden revertir en modo `staticcall` (detectado via asset discovery post-simulación). **IMPACTO**: si CryptoDuels usa `simulateCalls` para pre-validar USDC approve/deposit, la robustez post-upgrade de USDC mejora automaticamente. Source: github.com/wevm/viem/pull/4997.
> - **Tempo Earn renaming (NULO)** — `recoveryRecipient` → `tempoRefundRecipient`; impacto **NULO** — CryptoDuels no usa Tempo. Source: github.com/wevm/viem/pull/5016.

<!-- TODO-COCKATIEL: Cockatiel v4.0.0 (May 2026) — npm latest; GitHub shows only v2.0.0. Breakings: Node >=22, ESM-only. New: halfOpenSampling (CB), bulkhead fix. APIs ya verificadas como compatibles en skill: circuitBreaker, retry, wrap, ConsecutiveBreaker, SamplingBreaker, timeout(), handleAll siguen vigentes. Migrar dependencia del package.json a ^4.0.0.
  Source: registry.npmjs.org/cockatiel (latest 4.0.0), github.com/connor4312/cockatiel/releases (only v2.0.0), github.com/connor4312/cockatiel/changelog.md (404 — docs in repo root)
  -->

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
breaker: new SamplingBreaker({ threshold: 0.2, duration: 30_000, minimumRps: 5 })
```

> **`minimumRps`** evita falsos trips cuando el tráfico es bajo (madrugada). Sin él, 1 fallo en 1 request en 30s = 100% failure rate → trip. Para CryptoDuels en MVP (tráfico bajo), usar `minimumRps: 2` o quedarse con `ConsecutiveBreaker`.

### Variantes avanzadas y persistencia

`CountBreaker` (ratio sobre últimas N ops, no ventana temporal) y `breaker.toJSON()` + `initialState` para sobrevivir restarts (evita thundering herd post-redeploy contra RPC todavía caída).

> Ver detalle en `references/breaker-and-backoff-detail.md`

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

> **Undici retry interceptor**: `interceptors.retry({ maxRetries: 3, timeoutFactor: 2 })` sobre `Agent`. No hace jitter — capear con cockatiel. **CVE-2026-22036**: upgrade undici ≥ 6.23.0 / 7.18.2 (decompression unbounded). Verificar: `npm ls undici`.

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

Cockatiel `ExponentialBackoff` usa **decorrelated jitter** por defecto (recomendado AWS — rompe lockstep entre clients). Nunca uses retry sin jitter en producción: thundering herd garantizado.

> Fórmulas extendidas (decorrelated/full/equal) y tabla comparativa: `references/breaker-and-backoff-detail.md`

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

> **⚠️ Skynet sunset (completado Q1 2026)**: Sky Mavis dejó de ofrecer Skynet RPC como servicio propio. Migrar a proveedores third-party. El endpoint público de Ronin está rate-limited y NO apto para producción.

Use viem's `fallback()` transport — tries each in order, moves to next on failure:

```typescript
import { createPublicClient, fallback, http } from 'viem';

export const publicClient = createPublicClient({
  chain: ronin,
  transport: fallback([
    http(process.env.RONIN_RPC_PRIMARY!),      // Alchemy (primary — mejor tooling)
    http(process.env.RONIN_RPC_FALLBACK_1!),   // Chainstack (99.99% SLA, multi-cloud)
    http(process.env.RONIN_RPC_FALLBACK_2!),   // dRPC (decentralized, $6/1M flat)
    http('https://api.roninchain.com/rpc'),    // Public — rate-limited, last resort only
  ]),
});
```

Enable `rank: true` in `fallback()` options for automatic latency-based ordering.

**Endpoint priority for Ronin (post-Skynet sunset):**

| Priority | Provider | Note |
|---|---|---|
| 1 | Alchemy | Web3 tooling completo, multi-region |
| 2 | Chainstack | 99.99% SLA, multi-cloud adaptive failover |
| 3 | dRPC | $6/1M flat, decentralized — latencia WS ~2s, solo HTTP fallback |
| 4 | Public RPC | `api.roninchain.com` — solo emergencia, rate-limited |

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

> **ioredis v5.9.1**: `commandTimeout` ahora opt-in (antes default en v5.9.0, causaba timeouts inesperados). Confirmar que no se setee `commandTimeout` en RedisOptions a menos que sea expl\u00edcito. Source: redis/ioredis#2058 → v5.9.1.
>
> **ioredis v5.11.0**: `GCRA` command support nativo. \u00datil para rate limiting granular de WS messages / matchmaking ops. Tambi\u00e9n: array commands, MSETEX, vector sets, TracingChannel. Source: redis/ioredis#2094 → v5.11.0.

---

## 9. p-Limit Concurrency (Scheduling)

Diferente de cockatiel `bulkhead()` — `p-limit` controla task scheduling, no RPC concurrency. \u00datil para: VRF callback processing queue, batch player notifications, WS message fan-out.

```typescript
import pLimit from 'p-limit';

// Max 5 concurrent VRF result processors
const vrfLimit = pLimit(5);

async function processVrfCallback(callback: VrfCallback) {
  return vrfLimit(() => resolveDuel(callback));
}
```

| Feature | p-limit v7.2 → v7.3 | Impacto CryptoDuels |
|---|---|---|
| `rejectOnClear` | Pending promises rechazan con AbortError al `clearQueue()` | \u00datil para drain shutdown: cancelar jobs pendientes en vez de hang |
| `pLimit({ concurrency })` | Object config en vez de posicional | M\u00e1s claro, future-proof para m\u00e1s options |
| `limit.map` detach fix (v7.3.1) | `limit.map` works outside p-limit closure | Correo para batch processing que no use closure pattern |

---

## 10. Graceful Shutdown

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
   + httpServer.closeIdleConnections() ← Node 18.2+: kill keep-alive idle sockets
10. log final state + process.exit(0)
```

> **Node 18.2+ `closeIdleConnections()`** — sin esto, sockets en estado keep-alive idle bloquean `httpServer.close()` indefinidamente. Llamar inmediatamente después de `close()` mata los idle pero permite que requests activos terminen. Es ahora el patrón canónico (alternativa a `http-terminator`).

**Hard watchdog**: `setTimeout(() => process.exit(1), drainingSeconds*1000 - 2000)` corre en paralelo. **Signals**: `process.once('SIGTERM', ...)` (no `.on()` — ignora segunda señal). **`railway.toml`**: `drainingSeconds = 30`, `healthcheckPath = "/healthz"`, `restartPolicyType = "on_failure"`.

Railway timeline: `t=0s` SIGTERM → drain → `t=28s` `process.exit(0)` (watchdog) → `t=30s` SIGKILL si sigue vivo.

Full `GracefulShutdown` class (WS drain, nonce flush, event cleanup) + `railway.toml` ejemplo + signal handlers completos: `references/graceful-shutdown.md`

---

## 11. Worker Lifecycle Management

Init order: **1)** load+validate config (fatal), **2)** connect Redis (3× retry), **3)** verify Ronin RPC (`getBlockNumber()`), **4)** sync operator nonce, **5)** replay missed events from checkpoint (warn, continue), **6)** start WS server, **7)** set state → `ready`. Never accept WS antes de paso 7. Never skip paso 4 (nonce stale → todas las operator tx fallan).

Health states: `starting` → `ready` → `draining` (sin transición de vuelta). `/readyz` devuelve 200 solo en `ready`.

Tablas completas, código de startup secuencial, y `HealthState` enum: `references/lifecycle-management.md`

---

## 12. Health Checks (Liveness vs Readiness)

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

## 13. Graceful Degradation

What to do when each dependency is unavailable — keep serving what you can.

| Dependency Down | Immediate Action | User Impact | Never Do |
|---|---|---|---|
| Ronin RPC | Pause matchmaking; keep existing WS open; broadcast "network issue" | No new duels; existing duels wait | Don't disconnect all players |
| Redis | Fall back to in-memory Map (single-instance only); alert ops | Multi-instance state lost | Don't crash; don't silently drop state |
| VRF delayed >60s | Extend timeout; send WS event `duel:waiting_result`; retry VRF request | Players see "waiting" state | Don't resolve with default or cancel silently |
| Railway restart | Drain sequence (section 10) | Brief reconnect for players | Don't drop mid-duel; don't kill instantly |
| Operator wallet empty | Alert immediately; pause new duels; serve existing | No new entries | Don't silently fail txs |

> **NEVER-PAUSE invariant**: Circuit breaker abierto, modo degradado, y mantenimiento NUNCA bloquean `withdraw()` ni `cancelDuel()`. El jugador los llama on-chain directamente. Ver: `references/high-availability.md` → Degraded Mode Hierarchy.

---

## 14. Composing Policies (cockatiel)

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

## 15. High Availability Design

Full detail: `references/high-availability.md`

CryptoDuels handles **real money** — downtime means stuck duels and locked funds. Every availability decision prioritizes fund safety over feature availability.

### Key Concepts

**RPC fallback chain** — Primary WS → Secondary WS → HTTP polling (2s interval). WS for push-based events; HTTP as degraded fallback. Combine viem `fallback()` (section 6) with WS reconnect from `.opencode/skills/on-chain-event-listener`.

**Worker failover** — Railway auto-restart (`restartPolicyType = "on_failure"`) + checkpoint recovery on startup (event replay from last saved block + nonce resync). Single-instance by design — accepts < 30s unavailability over distributed leader election complexity. Cross-ref: `.opencode/skills/duel-state-recovery`.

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

## 16. Anti-Patterns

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
| No `closeIdleConnections()` after `httpServer.close()` | Keep-alive idle sockets bloquean shutdown forever | Llamar `closeIdleConnections()` justo despu\u00e9s de `close()` |
| WS sin `maxFragments`/`maxBufferedChunks` (ws < 8.21.1) | Tiny-fragment DoS OOM (CVE: remote memory exhaustion) | ws \u2265 8.21.1 reduce defaults y cuenta empty fragments |
| Circuit breaker sin `minimumRps` en SamplingBreaker | Trips falsos en bajo tr\u00e1fico (1 fallo = 100%) | Set `minimumRps: 2-5` en producci\u00f3n de bajo volumen |
| Breaker resetea a CLOSED en cada restart | Thundering herd contra backend roto al boot | Persistir estado con `toJSON()` + restaurar con `initialState` |
| Redis `commandTimeout` default (ioredis < 5.9.1) | Comandos lentos fallan sin aviso | ioredis ≥ 5.9.1: opt-in, confirmar no se setee |
| WS server sin `maxFragments`/`maxBufferedChunks` explicitos (ws 8.21.0) | Tiny-fragment DoS OOM exploitable remotamente | ws ≥ 8.21.1: defaults reducidos, empty fragments cuentan |

---

## 17. Library Choice — cockatiel vs opossum

Default CryptoDuels: **cockatiel** (composición `wrap()`, AbortSignal nativo, TS-first). Opossum (9.0 jun 2025) es alternativa válida si ya usás Prometheus (`opossum-prometheus` plug-and-play). Para composición de policies sobre RPC + Redis + WS, cockatiel sigue ganando.

Comparativa completa, snippets opossum equivalentes y guía de migración: `references/library-choice.md`

---

## 18. Reference Map

| Topic | Location |
|---|---|
| Full resilience code examples | `references/resilience-examples.md` |
| Startup sequence + health state machine | `references/lifecycle-management.md` |
| Full GracefulShutdown class (WS drain, nonce flush, event cleanup) | `references/graceful-shutdown.md` |
| High availability: RPC fallback, failover, degraded modes, health tiers | `references/high-availability.md` |
| Library choice: cockatiel vs opossum, snippets, migration guide | `references/library-choice.md` |
| CountBreaker, breaker state persistence, jitter formulas extendidas | `references/breaker-and-backoff-detail.md` |
| Hedged requests, retry budget, DLQ para WS, VRF callback retry detallado | `references/advanced-patterns.md` |
| Sibling skills | `operator-wallet-management`, `on-chain-event-listener`, `railway-general-knowledge`, `ws-protocol` |
| External docs | cockatiel (github.com/connor4312/cockatiel), opossum (github), undici CVE-2026-22036, AWS backoff+jitter, Node `closeIdleConnections`, Ronin RPC providers, ws DoS fix (websockets/ws 8.21.0-8.21.1), p-limit v7.3.0-7.3.1, ioredis GCRA/iTimeout (redis/ioredis 5.9.1/5.11.0) |
