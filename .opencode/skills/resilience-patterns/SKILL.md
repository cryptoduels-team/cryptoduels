---
name: resilience-patterns
description: >-
  Resilience and lifecycle patterns for CryptoDuels Node.js backend worker.
  Effect-TS (4.0.0-rc.112) as production path for RPC resilience — CircuitBreaker,
  Schedule-based retry with exponential backoff, Effect.timeout, Fiber/interrupt
  for shutdown drain. Bulkhead isolation, AbortSignal timeout, RPC failover
  (multiple endpoints), graceful degradation strategies, health checks
  (liveness vs readiness), graceful shutdown (SIGTERM, drain WS connections,
  flush nonce queue, save event checkpoint), worker lifecycle management
  (startup order, initialization, draining), Railway drainingSeconds integration,
  and hard-exit watchdog. Legacy cockatiel alternative documented for reference.
  Triggers on circuit breaker, resilience, timeout, retry, backoff,
  fallback, failover, graceful shutdown, SIGTERM, SIGINT, health check,
  liveness, readiness, bulkhead, degrade, AbortController, drain,
  startup, initialization, lifecycle, draining, startup order,
  going away, railway restart, shutdown sequence, nonce flush,
  ws close, event listener cleanup, redis quit, matchmaking drain,
  process exit, signal handler, effect, schedule, fiber.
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
> - `references/resilience-examples.md` — load only when needing concrete circuit breaker, retry, or timeout code examples (legacy cockatiel patterns)
> - `references/graceful-shutdown.md` — load only when implementing the full shutdown class with WS drain, nonce flush, event checkpoint
> - `references/high-availability.md` — load only when designing HA strategy, degraded modes, RPC fallback chain, or health check tiers
> - `references/library-choice.md` — load only when evaluating cockatiel vs opossum, considering migration, or needing opossum equivalent snippets (legacy reference)
> - `references/breaker-and-backoff-detail.md` — load only para CountBreaker, persistencia de estado del breaker, o fórmulas de jitter extendidas
> - `references/advanced-patterns.md` — load only para hedged requests, retry budget, timeout budget propagation, DLQ de WS, o VRF callback retry
>
> **Production path**: Effect-TS `4.0.0-rc.112` — see section 3. The references files contain legacy cockatiel patterns retained for reference.

> Verificado: 2026-09-08. **Effect-TS 4.0.0-rc.112** (production RPC resilience — `effect` pin in worker package.json). Cockatiel **ELIMINADO** del worker (no está en package.json) — skill lo mantiene como referencia/alternativa. ws: npm latest **v8.21.3** (Aug 2026). CVE-2026-22036 (undici) y ws DoS (tiny-fragment OOM) ya cubiertos en skill. **Skynet RPC sunset (Q1 2026)**: priority → Alchemy → Chainstack → dRPC → public. ioredis v6 stable: RESP3 por defecto, `replyMapping: "resp3"`, blockingTimeout opt-in, Diagnostics Channel telemetry.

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

## 3. Effect-TS Production Path (RPC Resilience)

> **Production status**: The worker migrated from hand-rolled resilience to Effect-TS `4.0.0-rc.112` for all RPC resilience (ADR 0009). Cockatiel was removed from `package.json`. The three Effect modules replace legacy `circuit-breaker.ts`, `retry.ts`, and `tx-limiter.ts`.

**Design principle**: Plain functions + `Effect.Ref` + `Effect.Schedule` — no Layer/Service (YAGNI single consumer). Typed errors via `Data.TaggedError` for exhaustive match in saga compensation.

### Architecture

```
Caller (saga, listener, operator)
      │
      ▼
┌─────────────────────────────┐
│  effect-rpc-layer.ts       │  ← wraps PublicClient.request
│  CB (Ref) + Retry (Schedule)│     CB → Retry → Timeout pipeline
│  + Timeout (Effect.timeout) │     CB state tracked per-client via WeakMap
└─────────────────────────────┘

┌─────────────────────────────┐
│  effect-circuit-breaker.ts  │  ← reusable CB for saga, listener, operator
│  CLOSED → OPEN → HALF_OPEN  │     Data.TaggedError: CircuitOpenFailure
│  Ref-based state machine    │     Auto-transition on read
└─────────────────────────────┘

┌─────────────────────────────┐
│  effect-retry.ts            │  ← retry with Schedule.exponential
│  Schedule.upTo for bounds   │     isRetryableError() as classification
│  Fiber.join for fake-timer  │     RetryExhaustedError on exhaustion
└─────────────────────────────┘
```

### Key Effect APIs used

| API | CryptoDuels usage | Source |
|-----|-------------------|--------|
| `Effect.retry({ while, schedule })` | RPC retry with exponential backoff; operator tx retry; listener reconnect | [Effect retry](https://github.com/effect-ts/effect/blob/main/packages/effect/src/Effect.ts) |
| `Schedule.exponential(base).pipe(Schedule.upTo({ times }))` | Bounded exponential backoff for RPC and operator retries | [Schedule](https://github.com/effect-ts/effect/blob/main/packages/effect/src/Schedule.ts) |
| `Effect.timeout(Duration.millis(ms))` | RPC call timeout (10s), operator tx timeout (15s), listener poll timeout (30s) | [timeoutOrElse](https://github.com/effect-ts/effect/blob/main/packages/effect/src/internal/effect.ts) |
| `Effect.catchCause` | Map Effect `Cause` to typed domain errors (RpcCircuitOpenError, RpcTimeoutError) | Effect core |
| `Effect.tapError` | Per-attempt observability — log warnings on retry, log errors on operator retry | Effect core |
| `Ref.makeUnsafe` / `Ref.update` / `Ref.get` | Mutable circuit breaker state machine (CLOSED/OPEN/HALF_OPEN) | Effect core |
| `Data.TaggedError` | Typed errors: `CircuitOpenFailure`, `RpcTimeoutError`, `RetryExhaustedError`, etc. | Effect core |
| `Effect.runFork` + `Fiber.join` | Eager fork for fake-timer compatibility in tests | Effect core |
| `Cause.squash` | Extract error from Effect Cause for mapping to domain errors | Effect core |
| `AbortSignal.any()` | Merge fiber signal + per-call controller + caller signal for transport abort | Node 22+ / viem |
| `Pool.use` (rc.112) | Scope-free pool for connection pooling (no `Scope.provide` needed) | [PR #7402](https://github.com/Effect-TS/effect/pull/7402) |
| `SchemaBinary` (rc.112) | Compact binary codec derived from Schema for RPC serialization | [PR #7366](https://github.com/Effect-TS/effect/pull/7366) |

### effect-rpc-layer.ts — the main entry point

```typescript
// apps/worker/src/infra/effect-rpc-layer.ts
import { wrapWithResilience, getCircuitState } from './effect-rpc-layer.js';

// Wraps publicClient with CB + retry + timeout
const resilientClient = wrapWithResilience(publicClient, {
  circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
  retry: { maxRetries: 3, baseDelayMs: 200, maxDelayMs: 10_000 },
  timeoutMs: 10_000,
});

// Check CB state for health endpoints
const state = getCircuitState(resilientClient); // 'CLOSED' | 'OPEN' | 'HALF_OPEN' | 'unknown'
```

**Defaults** (same as old cockatiel config):
- CB failure threshold: 5 consecutive failures → OPEN
- CB reset timeout: 30s → HALF_OPEN
- CB half-open max: 2 probe calls
- Retry: 3 attempts, exponential backoff 200ms base, 10s max
- Timeout: 10s

### Error classification (isRetryableError)

Centralized in `error-classification.ts`. The `effect-retry.ts` module uses it as the sole classification point (GGA rule G4-3):

| Error | Retryable? | Classification |
|-------|-----------|----------------|
| `ECONNRESET`, `ETIMEDOUT`, `ECONNREFUSED` | YES | Transient network |
| `rate limit`, `-32005`, `-32009` | YES | Transient RPC |
| `timeout`, `socket hang up` | YES | Transient |
| `execution reverted`, `ContractFunctionExecutionError` | NO | Deterministic |
| `insufficient funds` | NO | Deterministic |
| `nonce too low`, `replacement underpriced` | NO | Nonce logic |

### Fiber/interrupt for shutdown

Effect-timeouts and retries are fiber-based. When the worker receives SIGTERM, `Fiber.interrupt` cancels in-flight Effect pipelines at the fiber level — underlying fetch requests receive the abort signal via `AbortSignal.any()` merge. This replaces manual `AbortController` wiring.

```typescript
// Shutdown integration: Effect fibers are interrupted on SIGTERM
// The RPC layer threads fiberSignal into fetch via buildFetchOpts():
const signals = [fiberSignal, controllerSignal, callerSignal].filter(Boolean);
const merged = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
// fiberSignal comes from Effect.tryPromise's fiber context
```

### Where Effect-TS is used in the worker

| Module | Path | Purpose |
|--------|------|---------|
| `effect-rpc-layer.ts` | `src/infra/` | RPC CB + retry + timeout wrapping `PublicClient.request` |
| `effect-circuit-breaker.ts` | `src/infra/` | Reusable CB for saga, listener, operator |
| `effect-retry.ts` | `src/infra/` | Generic retry with `Schedule.exponential` |
| `effect-listener-resilience.ts` | `src/events/` | Event listener CB + reconnect retry + checkpoint |
| `effect-operator-resilience.ts` | `src/operator/` | Operator tx retry + timeout + simulate pre-send |
| `effect-logger.ts` | `src/infra/` | Effect-native structured logger |

### Legacy infrastructure deleted

The following were removed in favor of Effect-TS:
- `src/infra/circuit-breaker.ts` → replaced by `effect-circuit-breaker.ts`
- `src/infra/retry.ts` → replaced by `effect-retry.ts`
- `src/infra/tx-limiter.ts` → removed (sequential nonce queue handles concurrency)
- cockatiel dependency → removed from `package.json`

> `backoff.ts` and `jitter.ts` still exist as standalone utilities but are not imported by any production code — candidates for deletion (YAGNI).

---

## 4. Circuit Breaker (cockatiel — legacy alternative)

> **Note**: cockatiel was removed from the worker's `package.json`. The production path uses Effect-TS (section 3). Cockatiel patterns documented here for reference and alternative implementations.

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

## 5. Timeout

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

## 6. Retry with Backoff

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

## 7. RPC Failover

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

## 8. Bulkhead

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

**RPC fallback chain** — Primary WS → Secondary WS → HTTP polling (2s interval). WS for push-based events; HTTP as degraded fallback. Combine viem `fallback()` (section 7) with WS reconnect from `.opencode/skills/on-chain-event-listener`.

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
| WS sin `maxFragments`/`maxBufferedChunks` (ws < 8.21.3) | Tiny-fragment DoS OOM (CVE: remote memory exhaustion) | ws ≥ 8.21.3 reduce defaults y cuenta empty fragments |
| Circuit breaker sin `minimumRps` en SamplingBreaker | Trips falsos en bajo tr\u00e1fico (1 fallo = 100%) | Set `minimumRps: 2-5` en producci\u00f3n de bajo volumen |
| Breaker resetea a CLOSED en cada restart | Thundering herd contra backend roto al boot | Persistir estado con `toJSON()` + restaurar con `initialState` |
| Redis `commandTimeout` default (ioredis < 5.9.1) | Comandos lentos fallan sin aviso | ioredis ≥ 5.9.1: opt-in, confirmar no se setee |
| WS server sin `maxFragments`/`maxBufferedChunks` explicitos (ws 8.21.3) | Tiny-fragment DoS OOM exploitable remotamente | ws ≥ 8.21.3: defaults reducidos, empty fragments cuentan |

---

## 17. Library Choice — cockatiel vs opossum

Default CryptoDuels: **cockatiel** (composición `wrap()`, AbortSignal nativo, TS-first). Opossum (9.0 jun 2025) es alternativa válida si ya usás Prometheus (`opossum-prometheus` plug-and-play). Para composición de policies sobre RPC + Redis + WS, cockatiel sigue ganando.

Comparativa completa, snippets opossum equivalentes y guía de migración: `references/library-choice.md`

---

## 18. Reference Map

| Topic | Location |
|---|---|
| **Effect-TS RPC resilience (production)** | `apps/worker/src/infra/effect-rpc-layer.ts` — CB + retry + timeout wrapping `PublicClient.request` |
| **Effect-TS circuit breaker (reusable)** | `apps/worker/src/infra/effect-circuit-breaker.ts` — Ref-based CB state machine |
| **Effect-TS retry** | `apps/worker/src/infra/effect-retry.ts` — `Schedule.exponential` + `isRetryableError` |
| **Effect-TS listener resilience** | `apps/worker/src/events/effect-listener-resilience.ts` — event CB + reconnect + checkpoint |
| **Effect-TS operator resilience** | `apps/worker/src/operator/effect-operator-resilience.ts` — operator tx retry + timeout + simulate |
| Error classification (sole source) | `apps/worker/src/infra/error-classification.ts` — `isRetryableError()` |
| Full resilience code examples (cockatiel legacy) | `references/resilience-examples.md` |
| Startup sequence + health state machine | `references/lifecycle-management.md` |
| Full GracefulShutdown class (WS drain, nonce flush, event cleanup) | `references/graceful-shutdown.md` |
| High availability: RPC fallback, failover, degraded modes, health tiers | `references/high-availability.md` |
| Library choice: cockatiel vs opossum, snippets, migration guide | `references/library-choice.md` |
| CountBreaker, breaker state persistence, jitter formulas extendidas | `references/breaker-and-backoff-detail.md` |
| Hedged requests, retry budget, DLQ para WS, VRF callback retry detallado | `references/advanced-patterns.md` |
| Sibling skills | `operator-wallet-management`, `on-chain-event-listener`, `railway-general-knowledge`, `ws-protocol` |
| External docs | Effect-TS (effect.website, github.com/Effect-TS/effect), cockatiel (github.com/connor4312/cockatiel — legacy), opossum (github), undici CVE-2026-22036, AWS backoff+jitter, Node `closeIdleConnections`, Ronin RPC providers, ws DoS fix (websockets/ws 8.21.0-8.21.3), p-limit v7.3.0-7.3.1, ioredis GCRA/iTimeout (redis/ioredis 5.9.1/5.11.0) |
