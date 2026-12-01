---
name: resilience-patterns
description: >-
  Resilience and lifecycle patterns for CryptoDuels Node.js backend worker. Effect-TS
  (repo pin 4.1.4 exact; floor 4.1.3; latest 4.1.7) for RPC resilience
  — CircuitBreaker, Schedule-based retry with backoff,
  Effect.timeout, Fiber/interrupt for shutdown drain. Bulkhead isolation, AbortSignal timeout,
  RPC failover (multiple endpoints), graceful degradation strategies, health checks (liveness
  vs readiness), graceful shutdown (SIGTERM, drain WS connections, flush nonce queue, save event
  checkpoint, flush OTLP logs), Railway drainingSeconds integration, hard-exit watchdog.
  Triggers on circuit breaker, resilience, timeout, retry, backoff, fallback, failover,
  graceful shutdown, SIGTERM, SIGINT, health check, liveness, readiness, bulkhead, degrade,
  AbortController, drain, startup, initialization, lifecycle, draining, startup order, going
  away, railway restart, shutdown sequence, nonce flush, ws close, event listener cleanup,
  redis quit, matchmaking drain, process exit, signal handler, effect, schedule, fiber.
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
> **Production path**: Effect-TS `4.1.4` (exact pin, `apps/worker/package.json`) — see section 3. Latest stable is `4.1.7` (2026-11-27, patch-only, sin breaking — [releases](https://github.com/Effect-TS/effect/releases), [CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)) con no breaking changes between 4.0 and 4.1.7 to `CircuitBreaker`, `Schedule`, `Effect.timeout`, `Fiber` or `Layer`/`Ref`. **Piso declarado: `4.1.3`** — `Effect.race`/`raceFirst`/`raceAll` solo terminan el loser (y conservan su resultado si llega tarde) desde [#10367](https://github.com/Effect-TS/effect/pull/10367); con el pin 4.1.4 el piso está cubierto y la defensa `controller.abort()` queda como defense-in-depth (§3.1). Worker-relevant breakings rc→4.0 for reference: `Effect.race` interruption (#8607), `Effect.cached`/`RcRef` (#8719), `Queue.takeN`/`takers` (#8619), `Schema.brand` (#8580). The references files contain legacy cockatiel patterns retained for reference.

> **Effect-TS v4 RC: CERO dependencias externas** — reemplazó NodeRedis (ioredis) por node-redis dentro de los paquetes platform de effect, reduciendo install size y attack surface. Source: [Effect v4 RC August Recap](https://www.effect.website/blog/effect-v4-rc-august-recap).

> **Refresh 2026-12-01** — `effect` latest real **4.1.7** (2026-11-27; 4.1.6 el 26-nov; todas patch, sin breaking de core API — [releases](https://github.com/Effect-TS/effect/releases)). Relevante para el worker: 4.1.6 añade cola OTLP **bounded configurable** (`maxQueueSize`, `onDrop`, `maxBatchSize`) en los módulos `OtlpLogger`/`OtlpTracer` ([#10887](https://github.com/Effect-TS/effect/pull/10887)) — si el flush de OTLP en shutdown (§3) usa algún día el exporter de Effect en vez del worker thread de pino, la cola ya no es sin límite; 4.1.6 también corrige #10819 (fibras forked interrumpidas antes de empezar ejecutaban su effect) y #10567 (`ConfigProvider.fromEnv()` captura env en la primera lookup — sin impacto: el worker valida env en `src/config/env-validator.ts`, no con Effect Config). 4.1.7 corrige `Pool.get` colgado tras acquisition fallido ([#10988](https://github.com/Effect-TS/effect/pull/10988)) — aplica a cualquier uso de `Pool.use` (§3). **Floor 4.1.3 confirmado** por #10367 (4.1.3) + #10796 (4.1.5), ya documentado arriba, sin cambio. Seguridad: GHSA-38f7-945m-qr2g (ALS contamination) solo alcanza `effect <3.20.0`; sin advisories en effect 4.x ([advisory](https://github.com/advisories/GHSA-38f7-945m-qr2g)). Node 24: maintenance desde 2026-10-20, EOL 2028-04-30; Node 26 es Active LTS ([schedule](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json)). **Sin acción sobre el pin 4.1.4.**
>
> **Refresh 2026-11-24** — Pins reales verificados en `apps/worker/package.json`: `effect 4.1.4` (exact), `ws ^8.23.0` (el DoS de Ping-flood quedó **cubierto**: `^8.23.0` satisface el advisory de 8.23.0 — las notas "pin 8.22.2 expuesto" de este doc son históricas), `viem 2.57.16`. `effect` latest estable **4.1.5** (2026-11-20, patch-only): [#10796](https://github.com/Effect-TS/effect/pull/10796) cierra el hueco de `raceAll`/`raceAllFirst` donde el loser que resolvía la carrera en su primer paso síncrono no se interrumpía — refuerza la garantía de corte del piso 4.1.3 ([#10367](https://github.com/Effect-TS/effect/pull/10367)); [#10585](https://github.com/Effect-TS/effect/pull/10585) corrige que una fibra interrumpida podía perder su exit (finalizer) si un hijo no paraba de inmediato — relevante para el drain de SIGTERM (§3 Fiber/interrupt). [#10737](https://github.com/Effect-TS/effect/pull/10737) y [#10606](https://github.com/Effect-TS/effect/pull/10606) (orden de entrega al cerrar `Queue`; expiración de `Cache` con reloj custom) no aplican: el worker no usa `Cache` ni `Queue` en el camino de resiliencia. Sin acción sobre el pin 4.1.4.
>
> **Refresh 2026-11-17 (deep)** — `effect` latest estable **4.1.4** (2026-11-11), pin del worker **4.1.4**: sin breaking en el camino de resiliencia (CB/Schedule/`Effect.timeout`/Fiber/Layer/Ref). Aportes del 4.1.x que sí tocan esta skill: `CircuitBreaker.execute({ onRejection: "allow" })` ([#10142](https://github.com/Effect-TS/effect/pull/10142)) deja correr las llamadas rechazadas sin registrarlas — justo lo que un probe de readiness necesita cuando el breaker está OPEN; los callbacks de `CircuitBreaker.classify` reciben `{ probe: true }` ([#10169](https://github.com/Effect-TS/effect/pull/10169)) para poder reabrir desde HALF_OPEN contando el probe como fallo. Los módulos durables `Workflow`/`DurableQueue`/`PersistedQueue` existen en 4.1.x pero **no están adoptados**: el estado del worker vive en Redis (ADR-0009). `ws`: latest **8.23.0** (2026-11-12) cierra un DoS de agotamiento de memoria por flood de Ping (`maxPendingAutoPongs`); afecta a `>=8.0.0 <8.23.0` y el pin del worker es **8.22.2**, así que está expuesto ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). `viem`: latest **2.58.0**, pin **2.57.16**, sin breaking entre ambos; 2.57.18 añade `signal` a `waitForTransactionReceipt` ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.18)). Node `v24.22.1` (2026-10-21) es security release con 10 CVEs, incluidos Brotli RCE `CVE-2026-111497` y bypass de hostname TLS `CVE-2026-105483`/`CVE-2026-106069`: piso de runtime `>=24.22.1` ([security release](https://github.com/nodejs/nodejs.org/blob/main/apps/site/pages/en/blog/vulnerability/october-2026-security-releases.md)). OTel JS estable **3.1.1** (2026-11-09) exige `@opentelemetry/api >= 1.10.0` (3.1.0 rompe con api 1.9.x en install) y elimina `AsyncHooksContextManager` ([releases](https://github.com/open-telemetry/opentelemetry-js/releases)); el worker sigue en la línea experimental `0.223.0`.
>
> Verificado: 2026-12-01 (effect latest real 4.1.7; pin 4.1.4 sin cambio). Verificado: 2026-11-24 (pins: `effect 4.1.4`, `ws ^8.23.0`, `viem 2.57.16`). Verificado: 2026-11-17. Pins reales en `apps/worker/package.json`: `effect 4.1.4`, `viem 2.57.16`, `ws ^8.23.0` (ver refresh 2026-11-24), `pino ^10.4.0`, `pino-opentelemetry-transport ^4.0.2`, `ioredis ^6.0.0`, `@opentelemetry/* 0.223.0` (api 1.10.0), `zod ^4.6.7`, `p-limit ^7.3.3`. Cockatiel **ELIMINADO** del worker (no en package.json) — la skill lo mantiene como referencia/alternativa. **Skynet RPC sunset (Q1 2026)**: priority → Alchemy → Chainstack → dRPC → public. ioredis v6 stable: RESP3 por defecto, `replyMapping: "resp3"`, blockingTimeout opt-in. OTLP → Axiom: `flushLogger()` vive en `src/logger.ts:367` y se llama en `src/shutdown.ts:84,95` para vaciar el transport worker thread antes de `process.exit`; el reporter de fallos OTLP es rate-limited (`src/logger.ts:156`). `isTimeoutCause()` usa el brand público `Cause.isTimeoutError` (`src/infra/effect-rpc-layer.ts`) — el duck-typing sobre el `_tag` privado está rechazado. Health endpoints `/healthz` (liveness), `/readyz` (readiness con deps + estado draining), `/metricsz`, `/sloz`, `/activityz`, `/internal/rate-limit` en `src/health/server.ts`.

> **viem 2.55.18 — cambios relevantes para CryptoDuels (2026-08-11):**
> - **SIWE RFC 3339 (BREAKING)** — `verifySiweMessage` ahora exige que el campo `expirationTime` y `notBefore` del SIWE message sean strings RFC 3339 válidos (ej: `2026-08-19T10:30:00Z`). Si CryptoDuels construye manualmente el SIWE message con formato no RFC-3339 (ej: `2026-08-19 10:30:00`), `verifySiweMessage` lanzará `SIWE_EXPIRED_INVALID` → auth fallará para todos los jugadores nuevos. **Fix**: usar `new Date().toISOString()` para timestamps SIWE. Fuente: [PR #4990](https://github.com/wevm/viem/pull/4990).
> - **Operator Fee estimation (BREAKING post-Isthmus)** — `getOperatorFee()` del Gas Price Oracle cambió signature tras upgrade Isthmus de Ronin L2. `viem` 2.55.17 añadió `op: { getOperatorFee() }` como util para estimar fees del operator wallet en L2 OP Stack. **IMPACTO DIRECTO**: la estimación de gas del operator wallet en el worker puede necesitar `op.feesPerGas` adicional. Ver `operator-wallet-management` § 4. Fuente: [PR #4290](https://github.com/wevm/viem/pull/4290).
> - **simulateCalls asset discovery (mejora de robustez)** — simulateCalls ahora maneja tokens que pueden revertir en modo `staticcall` (detectado via asset discovery post-simulación). **IMPACTO**: si CryptoDuels usa `simulateCalls` para pre-validar USDC approve/deposit, la robustez post-upgrade de USDC mejora automaticamente. Fuente: [PR #4997](https://github.com/wevm/viem/pull/4997).
> - **Tempo Earn renaming (NULO)** — `recoveryRecipient` → `tempoRefundRecipient`; impacto **NULO** — CryptoDuels no usa Tempo. Fuente: [PR #5016](https://github.com/wevm/viem/pull/5016).

> **viem 2.57 — cambios relevantes para CryptoDuels (2026-10):**
> - **WebSocket/IPC subscription leak** (2.57.5) — fix de leak de suscripciones WS/IPC a Ronin RPC. **IMPACTO DIRECTO**: previene leaks de suscripciones WS que podrían degradar resilience pattern de reconnect a largo plazo. Fuente: [PR #5213](https://github.com/wevm/viem/pull/5213).
> - **HTTP transport timeout fix** (2.57.5) — timeout ahora aplica durante body read con AbortSignal. **IMPACTO DIRECTO**: `Effect.timeout()` + viem RPC calls ahora cancelan correctamente el body read. Refuerza §5 (timeout como capa innermost). Fuente: [PR #5200](https://github.com/wevm/viem/pull/5200).
> - **waitForTransactionReceipt lost replacement tx** (2.57.5) — fix de pérdida de tx reemplazadas (RBF). **IMPACTO DIRECTO**: operator wallet RBF flow (replace-by-fee) ahora recupera correctamente txs reemplazadas. Fuente: [PR #5192](https://github.com/wevm/viem/pull/5192).
> - Pin actual `viem 2.57.16`; latest `2.58.0` sin breaking entre ambos. Para subir: `pnpm up viem` ([releases](https://github.com/wevm/viem/releases)).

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
| Redis | Connection refused | Cannot share state across pods | Fail-closed: pub/sub publish no-ops while degraded (`src/infra/pubsub.ts`), matchmaking stops pairing. Never a local-only state that diverges across instances. |
| Redis | Slow commands | Matchmaking stalls | Timeout + reject entry |
| VRF callback | Delayed > 60s | Duel stuck in ACTIVE | Extend deadline, notify players |
| Railway restart | SIGTERM | Open WS connections dropped | Graceful drain (30s) |
| WS client | Ping flood | Memory exhaustion (ws < 8.23.0 `maxPendingAutoPongs`) | Cubierto: el pin `^8.23.0` incluye `maxPendingAutoPongs`; alternativa `autoPong: false` + rate limit + heartbeat |
| Operator wallet | Nonce conflict | createDuel tx fails | Nonce queue + retry |

---

## 3. Effect-TS Production Path (RPC Resilience)

> **Production status**: The worker runs Effect-TS `4.1.4` (exact pin) for all RPC resilience (ADR 0009). Cockatiel was removed from `package.json`. The three Effect modules replace legacy `circuit-breaker.ts`, `retry.ts`, and `tx-limiter.ts`. **Upgrade floor `4.1.3`** for correct `race` loser termination ([#10367](https://github.com/Effect-TS/effect/pull/10367)) — the pin `4.1.4` already satisfies it; below the floor, the explicit `controller.abort()` in `createResilientRequest` is what keeps a timed-out fetch from surviving the caller.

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

### §3.1 Effect 4.0.x / 4.1.x Breaking Changes — Worker Impact

> **Policy**: repo pin is `4.1.4` (exact); patch upgrades within 4.1.x need no code changes. The worker's resilience code (`effect-rpc-layer.ts`, `effect-circuit-breaker.ts`, `effect-retry.ts`, `effect-listener-resilience.ts`, `effect-operator-resilience.ts`) has been verified against it. The worker never calls `Effect.race` directly (grep over `apps/worker/src`, tests excluded) — the race semantics below reach it only through `Effect.timeout` internals, which is why the floor and the explicit abort both matter.

| Change | PR | Worker Impact | Mitigation |
|--------|----|---------------|------------|
| **Perdedores interrumpidos en `Effect.race` / `raceFirst` / `raceAll` / `raceAllFirst`** — previously losers kept running, now they are interrupted at resolution/interruption time | [#8607](https://github.com/Effect-TS/effect/pull/8607) | **LOW — beneficial**. The worker uses `Effect.timeout()` which internally races against an interrupt. | Superseded by #10367 below — read the floor note, not this row, when pinning a version. |
| **`Effect.race` / `raceFirst` / `raceAll` terminan el loser correctamente y no pierden su resultado si termina tarde** (4.1.3) | [#10367](https://github.com/Effect-TS/effect/pull/10367) | **RESUELTO — el bump al 2026-11-19 (5db72912b) dejó el pin en `4.1.4`**, sobre el piso. La defensa `setTimeout(() => controller.abort(), timeoutMs + 100)` en `effect-rpc-layer.ts` se mantiene como defense-in-depth: removerla ya no re-abre orphaned fetches, pero el abort explícito sigue siendo el camino del repo. | Sin acción pendiente; el piso está cubierto (4.1.4 ≥ 4.1.3). |
| **`CircuitBreaker.execute({ onRejection: "allow" })`** (4.1.1) — rejected calls run without being recorded by the breaker | [#10142](https://github.com/Effect-TS/effect/pull/10142) | **LOW, and it is the missing lever for `/readyz`** — see §3.2. The repo's `Ref`-based `checkCB` rejects before the call, so health probes never reach the RPC. | When migrating to Effect's `CircuitBreaker`, mark health probes `onRejection: "allow"`. |
| **`CircuitBreaker.classify` callbacks reciben `{ probe: true }`** (4.1.1) — un classifier puede contar el probe como fallo y reabrir desde HALF_OPEN | [#10169](https://github.com/Effect-TS/effect/pull/10169) | **NONE today** — the repo uses `isFailure: () => boolean` on its own `Ref` machine (`src/infra/effect-circuit-breaker.ts`), with no probe flag. | No action. Relevant only after adopting Effect's `CircuitBreaker`. |
| **`Effect.cached` / `Effect.cachedWithTTL` / `Effect.cachedInvalidateWithTTL` / `Cache` / `ScopedCache` / `RcRef` / `RcMap` — interrupcion tratada como abandono** | [#8719](https://github.com/Effect-TS/effect/pull/8719) | **NONE** — CryptoDuels worker does NOT use `cached`, `Cache`, `RcRef`, or `RcMap` in any resilience path. | No action needed. |
| **`Queue.takeN` — now permanece suspendido hasta tener el batch completo** | [#8619](https://github.com/Effect-TS/effect/pull/8619) | **NONE** — worker does NOT use `Queue.takeN`. Uses `Effect.Ref` for state machines instead. | No action needed. |
| **`Queue.State.takers` — ahora contiene entradas `Queue.Taker`; llamar `entry.resume(...)` en vez de invocar la entrada como funcion** | [#8619](https://github.com/Effect-TS/effect/pull/8619) | **NONE** — same as above. No queue consumer code in resilience layer. | No action needed. |
| **`Schema.brand` restringido a un unico brand identifier; `Schema.fromBrand` requiere la key unica del constructor** | [#8580](https://github.com/Effect-TS/effect/pull/8580) | **NONE** — worker does NOT use `Schema.brand` in resilience code. | No action needed. |
| **Fix infinite atom rebuilds** — late reads of uninitialized deps causan loops (4.0.5) | [#9105](https://github.com/Effect-TS/effect/pull/9105) | **NONE** — worker does NOT use Context con late dependencies en resilience paths. | No action needed. |
| **Fix AsyncResult.all failures** — errors no propagados correctamente (4.0.5) | [#9110](https://github.com/Effect-TS/effect/pull/9110) | **NONE** — worker does NOT use `AsyncResult.all` en resilience code. | No action needed. |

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
| Socket pull-based | `.reader`/`.writer` scoped streams; `Effect.retry` para reconnect; reemplaza push-based model (STABLE en v4.0, rc.112 → no cambios) | [Socket API](https://github.com/Effect-TS/effect/blob/main/packages/effect/src/Socket.ts) |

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
|--------|------|------|
| `effect-rpc-layer.ts` | `src/infra/` | RPC CB + retry + timeout wrapping `PublicClient.request` |
| `effect-circuit-breaker.ts` | `src/infra/` | Reusable CB for saga, listener, operator |
| `effect-retry.ts` | `src/infra/` | Generic retry with `Schedule.exponential` |
| `effect-listener-resilience.ts` | `src/events/` | Event listener CB + reconnect retry + checkpoint |
| `effect-operator-resilience.ts` | `src/operator/` | Operator tx retry + timeout + simulate pre-send |
| `effect-logger.ts` | `src/infra/` | Effect-native structured logger (lazy `Effect<void>`) |
| `cb-state-machine.ts` | `src/infra/` | Ref-based CB state machine (CLOSED/OPEN/HALF_OPEN) |

### §3.2 Breaker: readiness y rutas de fondos

`/readyz` llama `publicClient.getBlockNumber()` sobre el cliente **ya envuelto** por `wrapWithResilience` (`src/operator/clients.ts:210`), así que con el breaker OPEN el probe devuelve 503 sin haber medido el RPC (`handleReadiness` en `src/health/server.ts`). Ese 503 describe nuestro breaker, no la dependencia: la instancia queda fuera de rotación estando sana, y reiniciarla no arregla un outage de RPC — solo multiplica la reconexión de miles de clientes. Regla: **los health probes corren fuera del breaker**. En Effect 4.1.x se resuelve con `onRejection: "allow"` ([#10142](https://github.com/Effect-TS/effect/pull/10142)); con el `Ref`-based `checkCB` del repo, pasando al health server un cliente sin envolver.

Invariante (no negociable): un breaker abierto **nunca** bloquea `withdraw()` ni `cancelDuel()`. Son transacciones que firma el jugador, no el worker, y no se pausan en ninguna degradación. Si el operador está degradado se degrada el matchmaking, no la salida de fondos.

### Shutdown logging with OTLP transport

pino `^10.4.0` + `pino-opentelemetry-transport` `^4.0.2` writes structured logs via an OTLP worker thread to Axiom (`src/infra/otel-logs.ts`; transport built in `src/logger.ts:158-163`). On shutdown, the transport's internal queue must be flushed before `process.exit` or the last seconds of logs (exactly the ones needed for post-mortem) are lost. pino 10.4.0 also hardens transport loading against prototype pollution and sanitizes `NODE_OPTIONS` ([releases](https://github.com/pinojs/pino/releases)).

Implementation: `src/shutdown.ts` calls `flushLogger()` in both the success path (line 84) and the error path (line 95) of `runGracefulShutdown()`. `flushLogger()` is defined in `src/logger.ts:367` — calls `baseLogger.flush()`. Logging failures never break the caller (`src/logger.ts:345,361` — rate-limited `warnOtlpFailure`, built at `src/logger.ts:156`). The `shutdown.ts` module is idempotent via `createShutdownHandler()` — first signal runs the full sequence, later signals return immediately (`src/shutdown.ts:27`).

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

> **Undici retry interceptor**: `interceptors.retry({ maxRetries: 3, timeoutFactor: 2 })` sobre `Agent`. No hace jitter — capear con cockatiel. **CVE-2026-22036**: upgrade undici ≥ 6.23.0 / 7.18.2 (decompression unbounded). Verificar: `pnpm why undici`.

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
>
> **ioredis v6.1.0 (estable, 2026-11-23)**: smart client handoffs para maintenance (`maintNotifications`, redis/ioredis#2165) — relevante para el failover/degradación de Redis del worker; health check de sharded subscribers (#2268); fix decode RESP3 doubles como Number (#2150); credenciales redactadas en errores (#2231); fixes de reconnect/retry. Sin breaking. El pin `^6.0.0` del worker resuelve a 6.1.0 en el próximo install. Source: [v6.1.0 release](https://github.com/redis/ioredis/releases/tag/v6.1.0). Advisory CVE-2026-93435 (redis-parser <=3.0.0) **NO aplica**: redis-parser no es dependencia de ioredis.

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

**Shutdown sequence** (real order, `src/bootstrap.ts:345-395`):

```
SIGTERM / SIGINT received        ← process.once, bootstrap.ts:398-399
      │
      ▼
1. healthServer.setState('draining')  ← /readyz responde 503 "draining" antes de tocar nada
2. Stop producers                     ← reaper, matchmaking tick, pending sweep, balance monitor,
                                        pong bootstrap, chess resolver/manager, bot timers
3. sessions.closeAll(SERVER_SHUTDOWN) ← close frame a todos; no se espera ack
4. nonceQueue.drain(20_000)           ← espera tx en vuelo; lo aún no enviado se rechaza
                                        (nunca se firmó, no se pierden fondos)
5. eventListener.stop()               ← unwatch; el checkpoint de bloque vive en Redis
6. stopAllBulkheads(10_000)           ← drena in-flight RPC ANTES de cerrar WS: rechaza, no cuelga
7. disconnectRedis()                  ← quit() por cliente (subscriber + client), allSettled
8. wsServer.close() → healthServer.close() → httpServer.closeIdleConnections()
9. shutdownTelemetry()                ← último productor de spans; exporta el batch final
```

> **Node 18.2+ `closeIdleConnections()`** — sin esto, sockets en estado keep-alive idle bloquean `httpServer.close()` indefinidamente. Llamarlo justo después de `close()` mata los idle y deja terminar los requests activos (`src/bootstrap.ts:388`).

**Hard watchdog**: `runGracefulShutdown` arma `setTimeout(exit(1), timeoutMs)` y lo desarma solo si los pasos resuelven; el caller pasa `(config.drainingSeconds - 2) * 1000` (`bootstrap.ts:346`) y el timeout se clampa a `MIN_SHUTDOWN_TIMEOUT_MS = 1_000` para que un valor no positivo no dispare el exit antes del primer paso (`src/shutdown.ts`). **Signals**: `process.once` — una segunda señal durante el drain se ignora (no se reinicia la secuencia). **Config de deploy**: `.railway/railway.ts:58` → `drainingSeconds: 30`, `healthcheck: "/healthz"`, `healthcheckTimeout: 60`, `restartPolicyType: "ALWAYS"` (no `on_failure`). `DRAINING_SECONDS` puede sobreescribirlo por env (`src/config/env-validator.ts`).

**Watchdog vs tx en vuelo**: el drain son 28s y varias esperas de receipt van por encima (`waitForTransactionReceipt` con `timeout: 30_000` en `duel-reaper-attempts.ts:85,207` y `120_000` en `vrf/oracle-service.ts:195`). Si un receipt no llega antes del watchdog, la espera queda huérfana y muere con el proceso. Arreglo correcto: pasar `signal` a `waitForTransactionReceipt` (viem **2.57.18+**, no está en el pin 2.57.16 — [release](https://github.com/wevm/viem/releases/tag/viem%402.57.18)) o bajar esos timeouts por debajo del drain; nunca alargar el drain más allá de `drainingSeconds - 2`.

Railway timeline: `t=0s` SIGTERM → drain → `process.exit(0)` cuando los pasos terminan → `t=28s` watchdog `exit(1)` si el drain se colgó → `t=30s` SIGKILL si el proceso sigue vivo.

Full `GracefulShutdown` class (WS drain, nonce flush, event cleanup) + ejemplos de signal handlers: `references/graceful-shutdown.md`

---

## Reference material

El contenido de profundidad de este documento vive en [`references/11-worker-lifecycle-management.md`](references/11-worker-lifecycle-management.md): 11. Worker Lifecycle Management, 12. Health Checks (Liveness vs Readiness), 13. Graceful Degradation, 14. Composing Policies (cockatiel), 15. High Availability Design, 16. Anti-Patterns, 17. Library Choice — cockatiel vs opossum, 18. Reference Map.
