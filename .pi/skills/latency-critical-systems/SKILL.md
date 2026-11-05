---
name: latency-critical-systems
description: >
  Optimize and verify latency-sensitive systems — realtime game flows, market
  data, streaming agents, queues, and caches — by tracking p50/p95/p99 latency,
  freshness age, and queue depth, mapping hot paths, and running live readbacks.
trigger: "latencia, hot path, p95, p99, throughput, freshness, realtime, queue depth, optimizar velocidad"
scope: backend
auto_invoke:
  - "optimizar latencia de duelo o notificacion WS"
  - "diagnosticar p95/p99 o queue depth"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Latency Critical Systems

> **Refresh 2026-11-05 (deep)** — viem latest es **2.57.16** (2026-11-03); el repo resuelve `2.56.7`. Para latencia, lo que importa: `2.57.13` corrige el fallback `eth_getLogs` de `watchEvent` colgándose cuando el bloque actual excede los límites del RPC (block range, log count, response size) (#5279) ([release](https://github.com/wevm/viem/releases/tag/viem@2.57.13)); el transport HTTP reintenta respetando `Retry-After` y deja de reintentar en JSON-RPC `-32601`/`-32004`, lo que evita retries inútiles en el circuit breaker (#5288, #5392). Effect-TS latest es **4.1.2** (2026-11-02); el pin del worker sigue en `4.0.0-rc.115`. La migración rc→stable renombra `FiberRef` → `Context.Reference` y `Services` → `Context.Service` ([migration guide](https://effect.website/docs/migration)) y el fiber runtime reescrito da ~5× throughput con ~86% menos heap — el coste de `Effect.fork` por request deja de ser un factor en el hot path ([blog 4.0](https://effect.website/blog/releases/effect/40)). OpenTelemetry JS: SDK **3.0.0** (2026-10-20) y **3.1.0** (2026-11-05), API `1.10.0`, SemConv `v1.44.0`; mínimo Node 22.15.0 (compatible con el 24 del repo). Breaking de 3.0 si se instrumenta el worker directo: `AsyncHooksContextManager` eliminado → `AsyncLocalStorageContextManager`; `TracerProvider.forceFlushTimeoutMillis` → `forceFlush({ timeoutMillis })`; `@opentelemetry/api-logs` eliminado (logs en `@opentelemetry/api`); propagador/exporter Jaeger y shims OpenTracing/OpenCensus eliminados ([migration guide](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/3.x/migration-guide.md)).
>
> Verificado: 2026-10-19 — Adapted from ECC v2.2.3 (`pi/core`, MIT, upstream `affaan-m/ECC` @ c05b2d6).

> Critical latency fixes (viem 2.57.5, Effect-TS 4.0 rc.115→STABLE path):
> viem http transport now respects timeout during body read via `AbortSignal`
> (`Effect.timeout` + RPC hot paths break correctly); WebSocket subscription leak
> fixed (prevents accumulation across reconnects); `waitForTransactionReceipt`
> concurrent calls no longer inherit first call's options. Effect-TS `race()`
> losers interrupted, making timeout cancel in-flight work predictably.
> [viem #5200](https://github.com/wevm/viem/pull/5200)
> [viem #5213](https://github.com/wevm/viem/pull/5213)
> [viem #5142](https://github.com/wevm/viem/pull/5142)
> [Effect-TS #8607](https://github.com/Effect-TS/effect/pull/8607)

Use this skill when the user cares about realtime behavior, hot paths, streaming
freshness, or execution speed. Engineering-focused: it does not authorize live
trading, bypass of validation, or customer-impacting deploys.

## Split The Metrics

Do not collapse everything into "fast." Track separately (map to our SLIs in
`observability-sli-slo`):

- p50, p95, and p99 latency;
- throughput;
- freshness age (event → user-visible state);
- queue depth (matchmaking, operator tx nonce queue);
- cache hit rate (TanStack Query, worker Redis);
- provider/RPC response time (Ronin RPC failover);
- browser render time (INP, `core-web-vitals`);
- correctness under load;
- failure and retry behavior.

## Map The Hot Path

Write the path from player action to final visible state, then measure each
segment separately. CryptoDuels duel hot path:

```text
player action (client)
-> WebSocket (worker, SIWE session)
-> worker domain logic (matchmaking queue / duel state, Redis)
-> operator wallet tx (nonce queue, EIP-1559)
-> Ronin RPC + VRF callback (GameResolver)
-> DuelResolved event (on-chain listener)
-> worker WS notifyPlayers + outbox
-> client render (React 19 / Framer Motion result animation)
```

## Optimization Order

1. Remove unnecessary round trips (WS client, RPC, Redis pipelines).
2. Cache stable reads with freshness metadata (`caching-strategies`).
3. Batch small calls and writes (`redis-patterns` pipelines).
4. Move compute closer to the data or the user.
5. Split hot and cold paths (deposit/withdraw vs in-duel actions).
6. Apply backpressure before queues grow unbounded (`matchmaking-engine`,
   `ws-protocol` backpressure rules).
7. Use streaming only when it improves freshness or user experience.
8. Add canaries for stale data, degraded providers, and bad cache state
   (`resilience-patterns`, `monitoring-observability`).

## Verification

Use live readbacks when a deployed surface exists:

- WS round-trip timing (client action → notifyPlayers);
- RPC/provider freshness timestamps and block lag;
- matchmaking queue and operator nonce queue state;
- Redis cache state (stale keys, TTL correctness);
- browser verification for actual UI freshness (`qa-visual`, `core-web-vitals`);
- logs around retries and degraded mode (`logging-best-practices`).

For fund-adjacent paths (deposit, withdraw, duel resolution), also verify
accounting invariants, operator tx success rate, and kill-switch behavior
(`observability-sli-slo`, `incident-response`) before calling the path ready.

## Guardrails

- Do not optimize latency by dropping required validation (Zod boundaries,
  SIWE auth, `data-validation-patterns`).
- Do not hide stale data behind fast cache hits — never show unverified duel
  results as final (`game-result-verification` state machine).
- Do not claim millisecond behavior from client labels without measurement.
- Do not run live orders, destructive migrations, or customer-impacting deploys
  without an explicit approval gate (`deployment-strategies`).
- Keep secrets and private payloads out of logs and benchmark artifacts.

## Critical Latency Fixes (2026-10-19)

The following upstream changes directly impact CryptoDuels hot-path latency
and must be accounted for in latency audits and optimization decisions.

### viem 2.57.5

| Fix | Latency impact | Where it matters |
|-----|---------------|------------------|
| HTTP transport timeout via `AbortSignal` | RPC calls in-flight are now cancelled on timeout instead of lingering until body read completes. | `Effect.timeout` with RPC in `resilience-patterns`; `operator-wallet-management` gas estimation; `on-chain-event-listener` polling fallback. |
| WebSocket subscription leak fixed | No more accumulated stale subscriptions after reconnects → lower RPC payload and faster responses on reconnect. | `on-chain-event-listener` (`watchContractEvent`); multi-episode reconnect in duels. |
| `waitForTransactionReceipt` concurrent calls no longer inherit first call's options | Batch reads of multiple tx receipts no longer share stale config. | `saga-orchestration` step verification; `game-result-verification` hook. |

### Effect-TS 4.0 rc.115→STABLE path

| Change | Latency impact | Where it matters |
|--------|---------------|------------------|
| `race()` losers interrupted | Timeout() now cancels in-flight work immediately instead of leaking fibers. | `resilience-patterns` (`CircuitBreaker`, `Schedule` retry); shutdown latency during Railway `drainingSeconds=30`. |

**Action**: After upgrading to viem 2.57.x (when approved via `evaluate-dependency`), re-run latency readbacks from the Verification section to confirm the p95/p99 improvement. For the Effect-TS race fix, verify that shutdown logs show `interrupted` on timeout losers.

## Anti-Patterns

- Optimizing one segment (e.g., render) while the dominant cost is RPC or the
  operator nonce queue — always measure per segment first.
- Treating "fast in local dev" as evidence: production hot path includes
  Railway draining, Redis latency, and Ronin RPC variance.
- Collapsing p50/p95/p99 into an average — tail latency is where duels fail.
