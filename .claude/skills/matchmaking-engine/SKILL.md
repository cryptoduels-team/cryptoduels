---
name: matchmaking-engine
description: >-
  Matchmaking engine for CryptoDuels P2P duels. Per-gameType+tier queues backed
  by Redis sorted sets, FIFO fair pairing, atomic pair extraction via Lua,
  instant-mode bucket (gameType=undefined), per-player Lua-atomic add,
  disconnect grace period and reconnect restoration, max-wait per-player
  setTimeout with re-arm, double-match prevention via mm:induel Set,
  clearDuel pair invariant, bot consent flow, operator createDuel transition
  with rollback, and queue depth / wait-time monitoring.
trigger: "cuando se implementa o modifica el motor de matchmaking o colas de duelos"
scope: backend
auto_invoke:
  - "Implementing or modifying matchmaking queue logic"
  - "Adding or changing duel pairing algorithm"
  - "Handling player disconnect/reconnect in queue"
  - "Preventing double-match or double-join races"
  - "Creating or resolving queue timeout logic"
  - "Transitioning from queue state to active duel"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/matchmaking/**"
    - "**/queue/**"
    - "**/pairing/**"
    - "**/*matchmaking*"
    - "**/*pairing*"
    - "**/*queue-manager*"
  bashPattern:
    - "matchmaking"
    - "queue"
    - "pairing"
    - "join-queue"
    - "leave-queue"
  priority: 90
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/matchmaking-examples.md` — §1-9: ioredis client setup, Lua/defineCommand, ZMPOP multi-tier, composite score, chess SBMM, pub/sub, ZREMRANGEBYSCORE, testing patterns, Redis encoding. Load when implementing core pairing or queue infrastructure.
> - `references/matchmaking-examples-lifecycle.md` — §11-15: bot fallback (Redis Hash variant), join/leave, reconnect/grace, queue stats, sources. Load when implementing bot consent, queue lifecycle ops, or stats reporting.
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. ioredis v5.4.0 (ESM named import: `import { Redis } from 'ioredis'`). Redis 8.8 GA (lanzado 2026-05-25). Best practice 2026: `commandTimeout: 3000` en cliente. `ZPOPMIN` nativo desde Redis 5.0 (count param desde 6.2). `ZRANGEBYSCORE` deprecado en Redis 6.2 → usar `ZRANGE key min max BYSCORE`. `ZMPOP` desde Redis 7.0 permite pop atómico de múltiples sorted sets en una sola llamada. Redis 8.8 añade `INCREX` (rate-limit atómico), Array nativo y `COUNT` aggregator en `ZUNION`/`ZINTER`. Redis 8.6 redujo memoria en sorted sets (unified score/value struct). Cross-check contra `apps/worker/src/matchmaking/**` — código real implementado.

# Matchmaking Engine — CryptoDuels Worker

## 1. Core Invariants

- One player can be in **at most one queue** at any time.
- Two players are only paired if **both** are atomically removed from the same tier queue in a single Lua operation.
- Matching atomically marks both players in `mm:induel` Set — no concurrent tick or worker instance can re-pair them.
- `clearDuel` MUST release **both** sides of the pair atomically (`atomicClearDuel` Lua) — releasing only one leaves the partner stuck in `mm:induel` forever.
- A `createDuel` failure must **re-queue both players** (or notify them to retry if they disconnected).
- Never use the words bet, gamble, or wager — use **duel, challenge, entry fee, prize pool**.

## 2. Queue Data Model

**Key schema** (prefix: `mm`):

| Key | Type | Purpose |
|-----|------|---------|
| `mm:queue:{tierId}:{gameType}` | Sorted Set | Queue per tier+game (score = joinedAt ms) |
| `mm:player:{address}` | Hash | `{ tierId, gameType, joinedAt }` — only while queued |
| `mm:induel` | Set | Addresses currently matched/in-duel |
| `mm:duel:{address}` | Hash | `{ partner, tierId, gameType }` — only while in duel |
| `mm:grace:{address}` | String (JSON) | Grace period after disconnect (TTL = 15s) |

**tierId is an index** (e.g., 1, 2, 3), NOT a USDC micro-unit amount. See `docs/ECONOMY.md` and `packages/shared/src/constants/tiers.ts`.

**gameType**: `undefined` maps to the shared **instant bucket** (`'instant'` suffix in the key). Both players land in the same queue; a concrete game is picked once at pair time (`pickRandomInstantGame()`). Do NOT assign per-player — that caused ~67% no-match (engram #1681).

## 3. Pairing Algorithm — FIFO Atomic

**Rule**: Match the two oldest (lowest score) players in the same queue. Use `atomic-pair.lua` loaded via `readFileSync` at module init — registered once per Redis client via `defineCommand` (EVALSHA caching + NOSCRIPT fallback).

The Lua script (`lua/atomic-pair.lua`):
1. `ZPOPMIN queue 2` — pops two oldest entries (re-adds single entry if queue had < 2)
2. `SADD mm:induel addr1 addr2` — atomically gates multi-instance double-pair

Returns `[addr1, score1, addr2, score2]` or `[]`.

`atomicPair(queueKey, induelKey)` is registered via `defineCommand` in `redis-queue.ts`. See `references/matchmaking-examples.md §2` for the full `defineCommand` + TypeScript pattern.

**Why Lua?** `ZPOPMIN key 2` in a single command is atomic in Redis 6.2+. The SADD into `mm:induel` is bundled in the same script — preventing a second worker from re-pairing between pop and set.

## 4. Lua-Atomic Player Add

There is **no per-player SETNX lock**. Double-join prevention is done by `atomicAddPlayer` Lua (3 keys):

```
KEYS[1] = mm:player:{addr}    (Hash)
KEYS[2] = mm:induel           (Set)
KEYS[3] = mm:queue:{t}:{g}    (Sorted Set)
```

In a single round-trip: checks `EXISTS playerKey` (already in queue) and `SISMEMBER induelKey` (already in duel), then atomically `ZADD + HSET + EXPIRE`. Returns `[1, position]` on success, `[0, errorCode]` on failure.

**In-memory variant** (`MatchmakingQueue`): uses a `matchedPlayers: Set<string>` and `inDuel: Map<string, DuelEntry>` to gate `addPlayer`. Both variants implement `IMatchmakingQueue`.

## 5. Queue Join / Leave

See `references/matchmaking-examples-lifecycle.md` for full TypeScript code. Rules:

- **Join**: atomic Lua check prevents ALREADY_IN_QUEUE / ALREADY_IN_DUEL races. `mm:player:{addr}` has a **crash-recovery TTL of 600s** — 10× the default queue timeout. This cleans up orphaned keys when the worker crashes between `addPlayer` and `removePlayer` (the lost `setTimeout` would otherwise leave `mm:player` forever). The sorted set queue has **no TTL** — adding one would cascade-remove other active players.
- **Leave**: pipeline `ZREM + DEL mm:player`. On disconnect: also `SET mm:grace:{addr}` with 15s TTL (same pipeline — atomic).
- **Idempotency**: `addPlayer` returns `ALREADY_IN_QUEUE` on duplicate join — callers should surface this cleanly, not throw.

## 6. Disconnect Handling & Grace Period (15s)

On WS `close` event, do NOT immediately remove from queue.

- `removePlayer(address, disconnect=true)` → pipeline `ZREM + DEL mm:player + SET mm:grace` (15s TTL).
- On reconnect: `addPlayer` checks `mm:grace:{addr}`. If tier+gameType match → restores original `joinedAt` for FIFO position preservation.
- **Clock-skew detection** (GAP-9): if `now < queue[0].joinedAt`, insert at tail instead of original index to prevent ordering corruption.
- **Different tier+gameType on reconnect**: grace ignored, fresh entry created.

For in-memory queue: uses `gracePeriod: Map<string, GracePeriodEntry>` with `setTimeout` (15s). On reconnect: `splice(originalIndex, 0, entry)` to restore FIFO position.

`restorePlayerContext()` sends `QUEUE_RESTORED` or `DUEL_ACTIVE` on reconnect.

## 7. Max Queue Timeout — Per-Player setTimeout

Timeouts are NOT tick-based scans. Each player gets their own `setTimeout` when they join:

```typescript
// queue-timeout.ts
startQueueTimeout(address, onTimeout, timeoutMs); // idempotent per address
cancelQueueTimeout(address);                       // on match, leave, or disconnect
```

**Re-arm**: if the `onTimeout` callback throws, the timer re-arms up to `MAX_REARM_RETRIES = 3` times before calling the `exhaustionHandler`. This prevents players from being stuck in limbo after transient Redis errors.

**Tier timeouts** (milliseconds, guideline — verify against `config`):

| Tier | Timeout |
|------|---------|
| Low volume | ~30-60s |
| High value | ~90-120s |

After timeout fires: `leaveQueue` → notify `queue:timeout` → offer bot if `botConsentEnabled`.

## 8. Queue → Duel Transition

Critical path. **Una pairing failure NUNCA debe dejar jugadores locked.**

Flujo conceptual (`executeBotMatch` / `createDuelSaga`):

1. `atomicPair()` → si null, return (no hay 2 jugadores)
2. Ambos están en `mm:induel` tras el pop Lua — no es necesario lock adicional
3. Try:
   - Double-check `inDuel` on-chain para AMBOS jugadores (defense in depth)
   - Si alguno ya está en duelo → re-queue al otro, NO al que ya está en duelo
   - Submit `operator.createDuel()` con `idempotencyKey = createDuel:${a1}:${a2}:${tier}:${ts}`
   - **Escribir Redis state PRIMERO** (`mm:duel:{addr}` para ambos), DESPUÉS notificar via WS
4. Catch: re-queue ambos jugadores, notify `MATCH_FAILED` a ambos
5. Finally: `clearDuel(addr)` → `atomicClearDuel` Lua libera AMBOS lados del par

**Reglas no negociables:**
- `clearDuel` usa `atomicClearDuel` Lua — lee `mm:duel:{addr}.partner`, elimina ambas entradas de `mm:induel` en una sola llamada
- Idempotency key incluye timestamp para deduplicar retries del mismo intento
- Notify WS DESPUÉS de escribir Redis state — evita race en reconnect
- El par siempre se libera por el lado que termina (compensación o éxito) — el partner queda limpio

Ver `references/matchmaking-examples.md` §1-2 para implementación completa.

## 9. Double-Match Prevention

Three layers — defense in depth:

| Layer | Mechanism | Where |
|---|---|---|
| 1 | `atomicAddPlayer` Lua: EXISTS + SISMEMBER check | `redis-queue.ts`: `addPlayer` |
| 2 | Atomic ZPOPMIN + SADD induel (Lua) | `lua/atomic-pair.lua`: `atomicPair` — player aparece en exactamente un par |
| 3 | On-chain `inDuel` mapping | Smart contract: reverts duplicate `createDuel` |

The atomic ZPOPMIN+SADD is the strongest: once a player is popped and added to `mm:induel`, no concurrent tick or worker instance can re-pair them.

**Idempotency key on operator tx**: Include `addr1:addr2:tierUsdc:timestamp` para deduplicar submissions en retry tras network timeout.

## 10. Matchmaking — Event-Driven (no tick global)

No hay `setInterval` global de matchmaking. El emparejamiento ocurre:

1. **En `addPlayer`** (tras un join exitoso): el caller llama `tryMatch` inmediatamente si hay ≥ 2 jugadores.
2. **En `executeBotMatch`**: el bot se une al queue y llama `tryMatch` inmediatamente.
3. **Compensación**: `onCompensationRequeue` en `create-duel-saga.ts` llama `scheduleBotMatch` cuando el saga falla.

`tryMatch(tierId, gameType)` → `atomicPair` Lua → si par encontrado → `createDuelSaga`.

**cancelQueueTimeout** se llama en ambos jugadores del par inmediatamente tras un match exitoso.

## 11. Monitoring & Observability

Metrics to track per queue:
- `depth` — current queue length (alert if > 50 for popular tiers): `mm:queue:{tierId}:{game}` ZCARD
- `maxWaitMs` — age of oldest entry: `ZRANGE key 0 0 WITHSCORES`
- `matchRate` — pairs created per minute
- `timeoutRate` — players removed for timeout per minute

Structured log obligatorio en cada transición (mandatado por `MATCHMAKING-CONSTITUTION.md` §5):
```
{ action: 'matchmaking_phase', phase, playerA, playerB, tierId, gameType, latencyMs }
```
Alert if `latencyMs` de `locks_acquired → tx_submitted` supera 300ms.

Ver `references/matchmaking-examples-lifecycle.md` para código completo de `updateQueueStats`.

## 12. Decision Matrix

| Scenario | Queue Strategy |
|---|---|
| Single Redis instance, single worker | `ZPOPMIN` nativo (Redis 6.2+/8.x) + Lua SADD |
| Multi-worker Railway replicas | Same — `mm:induel` Set es la barrera atómica cross-worker |
| Redis Cluster (sharded) | Use hash tag: `mm:{queue:coinflip:1}` to pin to one shard |
| No Redis (local dev) | `MatchmakingQueue` in-memory (`Map` + `Set`) — misma interface `IMatchmakingQueue` |
| High-value tiers with low volume | Increase timeout; bot consent flow ofrece oponente bot tras timeout |
| Multi-tier scan en una llamada (Redis 7.0+) | `ZMPOP n key1 ... keyN MIN COUNT 2` — ver `references/matchmaking-examples.md §3` |
| Rate-limit de join por jugador (Redis 8.8+) | `INCREX mm:ratelimit:{addr}:joins 1 EX 60` — atómico: incr + expiry en una llamada; fallback a pipeline `INCR`+`EXPIRE` si Redis <8.8 |
| Detectar hot queues (Redis 8.6+) | `HOTKEYS` command para identificar sorted sets con acceso anómalo |
| Skill-based para chess (post-MVP) | Glicko-2 bucket en queue key: `mm:queue:{tier}:chess-bucket-3` (NO aplica a coinflip/dados — 50/50, sin habilidad) |
| Latency-aware (region) | NO aplica a CryptoDuels MVP: duelos son async (VRF callback ~3-5s) |

## 13. Common Pitfalls

| Pitfall | Problem | Fix |
|---|---|---|
| `ZRANGE` + `ZREM` (two commands) | Not atomic — concurrent tick grabs same player | Use Lua `atomic-pair.lua` |
| `clearDuel` solo un lado | Partner queda en `mm:induel` para siempre | Usar `atomicClearDuel` Lua — libera ambos |
| Re-queue without clearing player hash | Player aparece en `ALREADY_IN_QUEUE` para siempre | `DEL mm:player:{addr}` antes de `ZADD` en re-queue |
| gameType asignado por jugador (instant) | ~67% no-match (engram #1681) | Resolver gameType una vez al emparejar (`pickRandomInstantGame()`) |
| No crash-recovery TTL en `mm:player` | Crash orphana el key — jugador atascado para siempre | `EXPIRE mm:player:{addr} 600` en `atomicAddPlayer` |
| Bot consent: Redis vs in-memory | Inconsistencia entre doc y código | Bot consent usa `Map<string, ConsentEntry>` en memoria (ver `bot-consent.ts`) |
| Grace period timer no cancelado en reconnect | Player removido después de reconectar | `removePlayer` cancela grace existente; `addPlayer` borra `mm:grace` key |
| Notifying players before Redis state is written | Race: player recibe DUEL_CREATED, reconecta, no encuentra estado | Escribir `mm:duel:{addr}` ANTES de WS notification |
| `redis.eval()` raw en cada llamada | Sin EVALSHA caching | Usar `redis.defineCommand()` — ioredis cachea SHA1 con fallback `EVAL` en `NOSCRIPT` |
| `ZRANGEBYSCORE` (legacy) en código nuevo | Deprecado desde Redis 6.2 | Usar `ZRANGE key min max BYSCORE` |
| Olvidar `commandTimeout` en cliente ioredis | Una llamada lenta bloquea el matchmaking | Configurar `new Redis({ commandTimeout: 3000 })` |

## 14. Queue Depth Communication to Frontend

The frontend needs real-time queue depth and estimated wait time.

**Redis data:**
- Queue depth: `ZCARD mm:queue:{tierId}:{gameType}`
- Recent match rate: `INCREX matchmaking:matches:{tierId}:{game}:minute:{timestamp} 1 EX 300` (Redis 8.8+ — atómico, deduplicado; fallback: `INCR` + `EXPIRE` en pipeline si Redis < 8.8)

**WS message**: `{ type: 'matchmaking_stats', data: { tierId, gameType, queueDepth, estimatedWaitSeconds, recentMatches } }` — añadir a `packages/shared/src/types/message.ts`.

**Push strategy:**
1. Send stats immediately when player joins queue (initial snapshot)
2. Broadcast updated stats every 5 seconds to all players in the same queue
3. On match (pair extracted), broadcast updated depth to remaining queue members

**Estimated wait**: `avgMatchTimeSeconds = 300 / max(recentMatches, 1)` → `estimatedWait = avg * (position / 2)`.

## 15. Anti-Starvation — Liveness garantizada

**Regla**: nadie espera indefinidamente (invariante #6 de `MATCHMAKING-CONSTITUTION.md`).

Escalada: join → `startQueueTimeout` armado → timeout → `leaveQueue` + `queue:timeout` → si `botConsentEnabled`: `offerBotMatch` (Property #8).

**Lo que NO aplica**: expanding skill range ni priority boost por espera — FIFO estricto es invariante #1, dos jugadores del mismo tier son siempre compatibles, no hay "calidad de match" que relajar.

**Tiers de bajo volumen**: aumentar timeout en config. No sacrificar atomicidad.

## 16. Bot Fallback con Consentimiento

> **Fuente de verdad**: `docs/MATCHMAKING-CONSTITUTION.md` §1 propiedad #8. Esta sección es guía táctica.

**Invariante no negociable**: un humano NUNCA es emparejado contra un bot sin haberlo aceptado explícitamente.

**Implementación real** (`bot-consent.ts`): módulo-level `Map<string, ConsentEntry>` con `setTimeout.unref()`. No usa Redis para el offer — es estado en memoria del worker.

**Flujo**: `QUEUE_TIMEOUT` → `offerBotMatch(humanAddress, tierId, gameType, deps)` (elimina jugador del queue atómicamente, envía `queue:bot_offered`, arma silence timer) → `queue:bot_accepted` → `deps.onAccept()` → `executeBotMatch` | `queue:leave` → `declineBotMatch()` | silencio → `onSilenceTimeout` → `queue:left`.

**Wire messages**: `queue:bot_offered` `{ tier, gameType, timeoutMs }` / `queue:bot_accepted` / `queue:leave`.

**Reglas clave:**
- `offerBotMatch` es idempotente — segunda llamada mientras hay offer pendiente es no-op.
- `botAddress` = EOA operator-controlled (`config.botAddress`). Nunca dirección cero.
- `cancelAllOffers()` en graceful shutdown.
- Tests: `bot-consent.test.ts`, `bot-consent-wiring.test.ts`, `matchmaking-invariants.property.test.ts::INV-Consent`.

Ver `references/matchmaking-examples-lifecycle.md §11` para implementación legacy de Redis Hash (referencia histórica).

## 17. Latency Budget

SLOs del worker (confirmación on-chain Ronin ~3-5s no controlable):

| Fase | SLO |
|---|---|
| `queue:join` → `ZADD` confirmado | < 10ms |
| `addPlayer` → `tryMatch` | < 50ms |
| `atomicPair` → `createDuel` submitted | < 200ms |
| `DuelCreated` → `match:found` WS | < 20ms |

**Total percibido (p99)**: ≤ **6 segundos** (dominado por Ronin block time).

**Observabilidad**: log `{ action: 'matchmaking_phase', phase, playerA, playerB, tierId, gameType, latencyMs }` en cada transición. Alerta si `locks_acquired → tx_submitted` supera 300ms.

## 18. ioredis Client — Opciones de Resiliencia (2026)

Ver `references/matchmaking-examples.md §1` para setup completo. Opciones clave:

| Opción | Valor recomendado |
|--------|------------------|
| `commandTimeout` | `3_000` |
| `maxRetriesPerRequest` | `3` |
| `reconnectOnError` | `(err) => err.message.includes('READONLY') ? 2 : false` |
| `socketTimeout` | `30_000` |

**Sentinel** (HA production): `new Redis({ sentinels: [...], name: 'mymaster', failoverDetector: true })`. Compatible con `ZPOPMIN` y Lua scripts.

**ioredis vs node-redis (2026)**: ioredis sigue siendo la elección sólida para clustering, Sentinel, y estabilidad probada. `node-redis` tiene soporte más rápido para features cutting-edge de Redis 8.x (ej. `INCREX`, Array nativo). Si CryptoDuels necesita `INCREX` nativo sin polyfill de pipeline, evaluar migración. Para MVP y Railway single-instance: ioredis es suficiente. Ver: [ioredis.org](https://ioredis.org).

## 19. Cross-References

| Topic | Skill / Resource |
|---|---|
| Lua atomicity, concurrency | `concurrency-patterns` |
| WebSocket server, message protocol | `ws-protocol` |
| Operator tx retry, nonce queue | `operator-wallet-management` |
| Retry, circuit breaker on `createDuel` | `resilience-patterns` |
| Idempotency keys for tx dedup | `idempotency-patterns` |
| Redis data structure patterns | `redis-patterns` |
| Tier amounts (USDC values + IDs) | `docs/ECONOMY.md`, `packages/shared/src/constants/tiers.ts` |
| On-chain `inDuel` invariant | `docs/SPEC.md` → Vault contract |
| Bot fallback design decisions | `docs/MATCHMAKING-CONSTITUTION.md` §1 prop. #8, §13 |
| Latency budget & observability | `docs/MATCHMAKING-CONSTITUTION.md` §5 |
| Instant bucket root cause | engram #1681 |
| Pair invariant (clearDuel) | `redis-queue.ts` `atomicClearDuel` Lua, PR #172 / GAP-D / CONC.2 |
