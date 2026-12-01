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

> **Refresh 2026-11-17 (deep), re-verificado 2026-12-01** — versiones verificadas contra el código, no contra
> la prosa de este doc: `viem` **2.57.16** == pin exacto del worker (latest **2.58.8**, [releases](https://github.com/wevm/viem/releases)), `effect`
> **4.1.4** (latest **4.1.7**, 2026-11-27; 4.1.5/4.1.6/4.1.7 son patch-only, sin breaking core, [releases](https://github.com/Effect-TS/effect/releases)), `ioredis` `^6.0.0` == latest estable **6.1.0** (2026-11-23, sin breaking: [release](https://github.com/redis/ioredis/releases/tag/v6.1.0)), `p-limit` `^7.3.3` == latest **7.3.3**, `ws`
> **^8.23.0** (sobre el piso 8.23.0 del ping-flood DoS), `zod` `^4.6.7`, OTel API `1.10.0` con
> sdk-node/exporter `0.223.0`.
>
> Tres deltas cambian latencia/memoria real aquí:
>
> 1. **`ws` 8.23.0 (2026-11-12)** corrige un DoS de agotamiento de memoria: un peer
>    inunda con Ping frames mientras pausa los reads y el otro acumula los Pong
>    auto-enviados hasta OOM; añade la opción `maxPendingAutoPongs`. Afecta
>    `>=8.0.0 <8.23.0`; el worker pinna **`^8.23.0`** desde el bump del 2026-11-19 con `maxPendingAutoPongs: 10` — un solo cliente hostil ya no tumba el proceso.
> 2. **Effect 4.1.3** es la primera versión donde `Effect.race`, `raceFirst`,
>    `raceAll`, `raceAllFirst` y `timeoutOption` interrumpen al loser al liquidar el
>    race, en vez de esperar al finalizer del padre; hasta 4.1.2 un loser puede
>    terminar después del timeout y su resultado se descarta (#10367, merged
>    2026-11-04). El pin es 4.1.4: **este repo ya está sobre el piso 4.1.3** que arregla esto.
>    `Effect.timeout` sobre RPC (`infra/effect-rpc-layer.ts`, 15 s en
>    `operator/nonce-queue.ts`) no garantiza cortar el intento en el instante del
>    timeout, y el conteo de RPC en vuelo deducido de logs puede quedar por debajo
>    del real ([CHANGELOG 4.1.3](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md),
>    [#10367](https://github.com/Effect-TS/effect/pull/10367)).
> 3. **Redis server 8.10.3 (2026-10-26)** trae el parche de seguridad que fija el
>    piso: heap buffer overflow al propagar `PUBLISH`/`SPUBLISH` >4 GB por el
>    cluster bus — no aplica en single-node, pero fija el piso
>    ([release](https://github.com/redis/redis/releases/tag/8.10.3)). Desde **8.8.0**
>    existe `INCREX` (incremento + expiración en un comando atómico, O(1)), que
>    sustituye el `EVAL` de `matchmaking/lua/atomic-failure-incr.lua` (ese script
>    re-emite el TTL en cada incremento, así que es drop-in). **No** lo es en
>    `operator/volume-cap.ts`, donde el TTL se fija solo en el primer incremento
>    (ventana fija horaria): `INCREX` lo desplazaría en cada llamada y el cap se
>    volvería móvil ([docs](https://redis.io/docs/latest/commands/increx/)); CI ya
>    corre `redis:8.8-alpine`. La estable upstream actual es **8.12.0**
>    (2026-11-22, [release notes](https://raw.githubusercontent.com/redis/redis/8.12/00-RELEASENOTES));
>    su fix de Lua #16203 (patrones profundos fallan controlado con «pattern too
>    complex» en vez de exhaust de stack) no toca nuestros scripts porque
>    `infra/gcra-lua.ts` y `atomic-failure-incr.lua` son puramente aritméticos; solo
>    importa al bumpar el servidor de CI o de despliegue.
>
> OpenTelemetry: el worker carga `sdk-node`/exporter `0.223.0` con API `1.10.0`; la
> línea **3.x** es de `sdk-metrics`, no del `sdk-node` que usamos (latest `0.301.2`).
> Si se migra, los breaks están en el
> [migration guide 3.x](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/3.x/migration-guide.md).
>
> Adaptado de ECC v2.2.3 (`pi/core`, MIT, upstream `affaan-m/ECC` @ c05b2d6).
> Verificado: 2026-12-01 (re-check `effect` latest = 4.1.7,
> [releases](https://github.com/Effect-TS/effect/releases); `viem` latest = 2.58.8,
> [releases](https://github.com/wevm/viem/releases)).

> Critical latency fixes ya presentes en el pin de viem (2.57.16): http transport
> respeta el timeout durante la lectura del body vía `AbortSignal`; fuga de
> suscripciones WebSocket corregida (no se acumulan al reconectar);
> `waitForTransactionReceipt` concurrente ya no hereda las opciones de la primera
> llamada.
> [viem #5200](https://github.com/wevm/viem/pull/5200)
> [viem #5213](https://github.com/wevm/viem/pull/5213)
> [viem #5142](https://github.com/wevm/viem/pull/5142)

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

1. Remove unnecessary round trips (WS client, RPC, Redis pipelines). En Redis
   >= 8.8, `INCREX key BYINT 1 EX <ttl>` hace incremento + expiración en un comando
   atómico O(1) ([docs](https://redis.io/docs/latest/commands/increx/)): sustituye
   el `EVAL` de `matchmaking/lua/atomic-failure-incr.lua`, que ya re-emite el TTL
   en cada incremento; la comparación contra `maxFailures` pasa al cliente y no
   añade round trip. **No** es drop-in en `operator/volume-cap.ts`: allí el TTL se
   fija solo en el primer incremento (ventana fija de 3600 s) y `INCREX` lo
   desplazaría en cada llamada, con lo que el cap de 100 createDuel/hora se vuelve
   móvil y se puede superar espaciando las llamadas. Requiere servidor >= 8.8.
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
- memoria del worker bajo un flood de control frames (Ping sin payload): con `ws`
  8.22.x no hay tope de Pongs pendientes, así que lo que se mide es el rate
  limiter y el heartbeat, no un default del servidor;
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

## Critical Latency Fixes (2026-11-17)

Upstream changes that move our hot path. «En el pin» significa que ya está
instalado y no hay nada que hacer; «ausente» es deuda medible hoy.

### viem — en el pin (2.57.16 >= 2.57.5)

| Fix | Latency impact | Where it matters |
|-----|---------------|------------------|
| HTTP transport timeout via `AbortSignal` | RPC calls in-flight are now cancelled on timeout instead of lingering until body read completes. | `Effect.timeout` with RPC in `resilience-patterns`; `operator-wallet-management` gas estimation; `on-chain-event-listener` polling fallback. |
| WebSocket subscription leak fixed | No more accumulated stale subscriptions after reconnects → lower RPC payload and faster responses on reconnect. | `on-chain-event-listener` (`watchContractEvent`); multi-episode reconnect in duels. |
| `waitForTransactionReceipt` concurrent calls no longer inherit first call's options | Batch reads of multiple tx receipts no longer share stale config. | `saga-orchestration` step verification; `game-result-verification` hook. |

### viem 2.58.x — ausente en el pin (deuda medible)

| Change | Impact | Where it matters |
|--------|--------|------------------|
| 2.58.0 acota la network cache de fees EIP-1559, que crecía por cliente (#5543) | En un worker de vida larga la cache sin tope crece en memoria y degrada con el tiempo la latencia de `prepareTransactionRequest`. | Estimación de gas del operator wallet (`operator-wallet-management`), `resilience-patterns`. |

Pin **2.57.16** exacto en `apps/worker`, `apps/web` y `packages/shared`; la línea
2.57.x lleva parches hasta 2.57.20 (sin breaking). El pin se mantiene porque el fix
del bug de unsubscribe llega en 2.58.1 (#5584) sin confirmación 1:1 del issue
original ([releases](https://github.com/wevm/viem/releases)); el bump es una
decisión de `evaluate-dependency`, no una corrección de latencia urgente.

### ws 8.23.0 — incorporado (pin ^8.23.0 + maxPendingAutoPongs desde el bump del 2026-11-19)

| Change | Impact | Where it matters |
|--------|--------|------------------|
| `maxPendingAutoPongs` + fix del DoS de memoria | Un peer que inunda Pings y no lee hace crecer la cola de Pongs auto-enviados hasta OOM; un socket se come el heap de todo el nodo, así que el daño no es la latencia de ese cliente sino la de los miles que comparten proceso. | `ws/server.ts` (opciones del `WebSocketServer`), `ws/rate-limiter.ts`, `ws/heartbeat.ts`. Mitigación sin actualizar: `autoPong: false` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). |

### Effect 4.1.3 — incorporado (pin 4.1.4 desde el bump del 2026-11-19)

| Change | Impact | Where it matters |
|--------|--------|------------------|
| `race`/`raceFirst`/`raceAll`/`raceAllFirst`/`timeoutOption` interrumpen al loser al liquidar | Hasta 4.1.2 el loser sobrevive un yield del padre: un intento RPC ya «timeouteado» puede seguir vivo, manteniendo socket y `AbortController` sin abortar. No rompe el resultado, pero invalida la contabilidad de RPC en vuelo que se deduce de logs/traces. | `infra/effect-rpc-layer.ts` (timeout + `controller.abort()`), `operator/nonce-queue.ts` (15 s), `events/effect-listener-resilience.ts`. |

**Action**: al aprobar un bump (vía `evaluate-dependency`), el piso `effect >= 4.1.3` ya está cubierto por el pin 4.1.4; los mismos fixes de race-loser llegan también en 4.1.5 ([release notes](https://github.com/Effect-TS/effect/releases/tag/effect%404.1.5), #10796 — loser que resuelve en su primer paso síncrono), alcanzable vía próxima bump minor. 4.1.6 y 4.1.7 no tocan este repo: el worker no usa `@effect/otel` (usa `@opentelemetry/sdk-node`) ni `Effect.Pool`. Repetir las readbacks de la sección Verification para
confirmar el p95/p99 tras cualquier bump.

## Anti-Patterns

- Optimizing one segment (e.g., render) while the dominant cost is RPC or the
  operator nonce queue — always measure per segment first.
- Treating "fast in local dev" as evidence: production hot path includes
  Railway draining, Redis latency, and Ronin RPC variance.
- Collapsing p50/p95/p99 into an average — tail latency is where duels fail.
- Medir solo frames de datos e ignorar los de control: el OOM que mata el nodo
  llega por Ping, no por JSON ([ws 8.23.0](https://github.com/websockets/ws/releases/tag/8.23.0)).
- Asumir que un `Effect.timeout` cortó el trabajo: en `effect` < 4.1.3 el loser puede
  terminar después ([#10367](https://github.com/Effect-TS/effect/pull/10367)); el pin 4.1.4 ya está sobre el piso.
