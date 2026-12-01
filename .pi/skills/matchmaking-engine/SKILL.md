---
name: matchmaking-engine
description: >-
  Matchmaking engine for CryptoDuels P2P duels. Per-tier+game queues on Redis
  sorted sets, FIFO pairing in one Lua script that pops the pair and writes the
  in-duel mark, duel hash and pending proposal atomically, per-player mutex
  (SETNX + compare-and-delete) around join, Redis-backed 15s disconnect grace
  with FIFO restore, per-tier max-wait timers plus stale-entry expiry, pending
  sweeper for unsigned pairings, createDuel saga with atomic requeue and on-chain
  inDuel pre-check, bounded tick concurrency (p-limit 7.3.3), fail-closed
  pubsub guard (implemented, wire `pubsubDegraded` before multi-instance), and
  SLO congestion alerts. Cross-worker pub/sub module (`infra/pubsub.ts`),
  ioredis 6.0.0 RESP3, GCRA rate limiting.
  Triggers on matchmaking, queue, pairing, duel creation, join-queue,
  leave-queue, tier queue, ZADD, ZPOPMIN, GCRA, rate-limit, ioredis multi-worker,
  pub/sub, congestion, fail-closed, Redis outage.
trigger: "cuando se implementa o modifica el motor de matchmaking o colas de duelos"
scope: backend
auto_invoke:
  - "Implementing or modifying matchmaking queue logic"
  - "Adding or changing duel pairing algorithm"
  - "Handling player disconnect/reconnect in queue"
  - "Preventing double-match or double-join races"
  - "Creating or resolving queue timeout logic"
  - "Transitioning from queue state to active duel"
  - "Setting up cross-worker pub/sub or congestion alerts"
  - "Implementing fail-closed Redis degradation"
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
    - "gcra"
    - "rate-limit"
    - "ioredis"
    - "pubsub"
    - "congestion"
    - "fail-closed"
    - "Redis"
  priority: 90
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/matchmaking-examples.md` — load only when implementing concrete queue or pairing code
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-11-17** — Deltas de la familia "Concurrencia y Redis" que tocan las colas: `ioredis` stable `6.0.0` == pin del worker; `6.1.0-beta.1` (sharded pub/sub `ssubscribe`/`spublish`, Smart client handoffs) sigue beta y NO se adopta ([registry](https://registry.npmjs.org/ioredis)). `p-limit` `7.3.3` == pin; `limit.map(items, fn, { concurrency })` NO existe — el tercer argumento se ignora en silencio y manda el límite de la instancia ([index.d.ts](https://github.com/sindresorhus/p-limit/blob/main/index.d.ts)). Redis server `8.10.3` fija el piso (parche de heap overflow al propagar `PUBLISH`/`SPUBLISH` >4 GB por el cluster bus; single-node no llega ahí) ([release](https://github.com/redis/redis/releases/tag/8.10.3)); `8.12` sigue RC. Redis 8.8+ ya trae `INCREX` ([docs](https://redis.io/docs/latest/commands/increx/)) y 8.10 `MAXCOUNT`/`MAXSIZE` en `XREAD`/`XREADGROUP` ([what's new](https://redis.io/docs/latest/develop/whats-new/8-10/)). `ws 8.22.2` (pin del worker) es vulnerable a flood de Ping con `maxPendingAutoPongs`; fixed en `8.23.0` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). `ioredis-mock` está deprecated/unmaintained: tests con factories `vi.fn()` + testcontainers ([registry](https://registry.npmjs.org/ioredis-mock)). Los `SUNIONCARD`/`SDIFFCARD` de 8.10 NO aplican: las colas son ZSET, no Sets — no los introduzcas ([8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)).
>
> **Refresh 2026-11-05 (deep)** — Deltas que tocan las colas de matchmaking: Redis 8.8 añade agregador `COUNT` a `ZUNION`/`ZINTER`/`ZUNIONSTORE`/`ZINTERSTORE` (útil para profundidad agregada de cola por tier sin traer los miembros) y `INCREX` como window counter nativo para el rate limit de `join-queue`, sustituyendo el patrón `INCR`+`EXPIRE` en Lua ([what's new 8.8](https://redis.io/docs/latest/develop/whats-new/8-8/), [INCREX](https://redis.io/docs/latest/commands/increx/)). Redis 8.10 añade `SUNIONCARD`/`SDIFFCARD` (cardinalidad sin materializar el set), `LMOVEM`/`BLMOVEM` (mover múltiples elementos entre listas de forma atómica), compact hashes (~3-5× menos memoria para hashes con schema compartido, aplicable al estado de cola por jugador) y `XREAD`/`XREADGROUP` con `MAXCOUNT`/`MAXSIZE` ([what's new 8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)). ioredis `v6.1.0-beta.1` (2026-10-12) es **beta**: añade sharded pub/sub (`SUNSUBSCRIBE` sin argumentos) y rol de nodo configurable para subscribers en cluster — relevante para el fan-out cross-worker, pero no adoptar hasta stable ([release](https://github.com/redis/ioredis/releases/tag/v6.1.0-beta.1)). Confirmado que `EVAL`/`EVALSHA` **no** están deprecados: la extracción atómica de pareja vía Lua sigue siendo válida ([release notes 8.10](https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/redisce/redisos-8.10-release-notes/)).
>
> Verificado: 2026-10-05. ioredis v6.0.0 (2026-07-31). RESP3 by default, `protocol: 2` para RESP2 legacy. `replyMapping: "legacy"` (default) mantiene shapes v5/RESP2. `replyMapping: "resp3"` retorna RESP3 shapes. Node.js 20+ requerido. Redis 8.10 GA (8.10.3 — parche de seguridad sobre 8.10.2). `ZPOPMIN` nativo con count desde Redis 6.2 — pero el pairing NO puede usar solo el comando: exige el script de §3. `ZMPOP` multi-key desde Redis 7.0. `BZMPOP` (blocking) desde Redis 7.0 — alternativa a setInterval (§10). `HEXPIRE` per-field TTL desde Redis 8 / ioredis v5.10 (§18). `ZRANGEBYSCORE` es el nombre legacy (sigue válido, no deprecado); `ZRANGE key min max BYSCORE` es la forma moderna del mismo comando. `scaleReads` auto-routing desde ioredis v5.9. Pub/Sub en RESP3 permite comandos regulares mientras subscribed, `redis.mode` permanece `"normal"` (§21). v6: `LMOVEM`/`BLMOVEM` (#2144), `himport` managed fieldsets (#2159), `stringNumbers: true` (#2136). Refresh ago 2026: §3 native ZPOPMIN, §10 BZMPOP, §13 new pitfalls, §18 v6 RESP3, §19 GCRA + p-limit v7.3, §21 ioredis v6 RESP3 + pub/sub, §22 cross-worker pub/sub + SLO + fail-closed.

# Matchmaking Engine — CryptoDuels Worker

## 1. Core Invariants

- One player can be in **at most one queue** at any time.
- Two players are only paired if **both** are atomically removed from the same tier queue in a single operation — the pop, `induel` marks and pending proposal share one Lua execution.
- A pair that reaches `createDuelSaga` holds **no player locks**: the mutex covers the join command only; pair exclusivity comes from the atomic script.
- A `createDuel` failure re-queues **both** players as a pair, after the receipt-check guard confirms the tx did not land.
- Never use the words bet, gamble, or wager — use **duel, challenge, entry fee, prize pool**.

## 2. Queue Data Model

Keys come from `redis-queue-keys.ts` (`PREFIX = 'cryptoduels:mm'`). Never inline a key literal: the Lua scripts, the orchestrator, the sweeper and the tests all read the same builders, which is what keeps the key shape in sync.

```
cryptoduels:mm:queue:{tierId}:{gameSuffix}  ZSET    score = joinedAt (ms), member = lowercase address
cryptoduels:mm:player:{address}             HASH    tierId, gameType, joinedAt       TTL 600s + 0..3s jitter
cryptoduels:mm:induel                      SET     address whose pairing/duel is live
cryptoduels:mm:duel:{address}              HASH    partner, tierId, gameType        (written by the pairing Lua)
cryptoduels:mm:grace:{address}              STRING  JSON { tierId, gameType, joinedAt }  TTL 15s
cryptoduels:mm:pending:{address}            HASH    partner, tierId, gameType, role (creator|joiner), roleSince  TTL 90s
cryptoduels:mm:pending:sweep                ZSET    addr1:addr2:tier:game:p1Score:p2Score, score = proposal expiry
```

Examples (tier ids are the whole-USDC tier, **not** 6-decimal units):
```
cryptoduels:mm:queue:1:instant    # Tier 1 USDC, instant bucket (gameType resolved per pair)
cryptoduels:mm:queue:1:0          # Tier 1 USDC, coinflip only bucket
cryptoduels:mm:queue:50:2         # Tier 50 USDC, dice bucket
```

`queueGameSuffix(gameType)` maps `undefined` → `'instant'` and every explicit game to its numeric id; `parseStoredGameType` reverses it (`instant-game-picker.ts`). The PLAYER hash stores the suffix, not the enum name.

The grace key is written by `atomic-remove.lua` on disconnect and consumed by `addPlayer`; the pending hash is the proposal window between pairing and `DuelCreated` (§8). `mm:duel:{addr}` deliberately means "you are in a duel" — only a proposal, never the duel hash, may exist before `DuelCreated` (ADR-0026).

### 2b. On-chain entry (ADR-0036) — the layer the Redis model does not cover

The queue has **two** layers and §2 models only one. Redis is position and pairing; the chain is the money commitment: `enterQueue(uint8 gameType, uint8 tierId)` locks the stake in escrow and `queueEntryOf(player)` returns `{ amount, expiresAt, tier, gameType }`, zeros when there is none (`contracts/contracts/CryptoDuelsVaultQueue.sol:78`, view at `:269`). One TTL, `QUEUE_TTL = 600` — ten minutes (`:35`), and it is **not** renewed by calling `enterQueue` again: with a live entry that call reverts `AlreadyQueued` (`:96`, error declared `:57`). Renewal is a separate call, `renewEntry()` (`:161-169`, event `QueueRenewed` at `:54`). `QUEUE_TTL` is also **not** the 600s+jitter TTL of `cryptoduels:mm:player:{addr}`, which is crash-recovery hygiene. The two layers expire on their own.

**Known asymmetry — the bot verifies the entry, the human does not:**

- Bot: `readQueueEntry` reads `queueEntryOf(botAddress)` and treats `amount === 0n` as "no entry" (`apps/worker/src/matchmaking/bot-enter-queue.ts:84-97`). It does **not** compare tier/gameType on the preflight snapshot: it signs, and an `AlreadyQueued` revert re-reads the entry and matches the full (tier, gameType) key before failing closed — never announces a pairing it cannot settle (`:161-174`, catch at `:251-270`). Liveness **on the preflight** is decided by `isReadyFor` on chain time, never by the worker clock (`:131-147`); the residual sits in the `AlreadyQueued` catch, which does compare against `Date.now()` (`:260-264`, `Date.now()` at `:262`), and the two skew directions are not the same: an **advanced** clock judges the re-read entry expired and fails closed (`ok: false`); a **lagging** clock can judge live an entry that expired between the revert and the re-read and return `ok: true` for the same pairing — the `createDuelFromQueue` on-chain call then reverts `NotReady` (`contracts/contracts/CryptoDuelsVaultQueue.sol:206-207`), the final fail-safe: no funds are lost, but the announced pairing can be a failed one (preflight on `isReadyFor` uses chain time, never `Date.now()`).
- Human: `doJoinQueue` checks `balances(player)` (S7) and `inDuel` only after `ALREADY_IN_DUEL`; it does **not** read `queueEntryOf` (`apps/worker/src/ws/commands/join-queue.ts:123-151`, inDuel re-check at `:155-163`). A human can sit in the Redis queue with no live on-chain entry.

**What watches it**: the frontend S5 gate (with no live entry it does not send `queue:join` — `apps/web/src/matchmaking/ui/LiveMatchmaking.tsx:225-246` — and bounces to `/lobby` at `:266`) and the contract as final authority when the duel is built (`isReadyFor`, `CryptoDuelsVaultQueue.sol:275`). The worker does not repair the gap: if the frontend lies, `createDuelFromQueue` fails (`CryptoDuelsVaultQueue.sol:195`, guards `NotReady` at `:205-207`) — `createDuel` is the operator route and has no such guard. Before adding a `queueEntryOf` in `doJoinQueue`, count that it is one `eth_call` per join — the frontend gate already covers the normal case.

## 3. Pairing Algorithm — FIFO Atomic

**Rule**: match the two oldest (lowest score) players in the same queue. Pairing is `atomic-pair.lua` — loaded from disk in `redis-queue-lua.ts` and registered as `atomicPair` via `defineCommand` in `redis-queue-commands.ts` (2 KEYS, 8 ARGV). `RedisMatchmakingQueue.tryMatch(tierId, gameType)` is the only caller.

In **one** script execution it:

1. `ZPOPMIN queue 2`; if fewer than 2 members, re-add the single popped member and return `{}` (safe to call every tick).
2. `SADD induel addr1 addr2` — both are now blocked from `ALREADY_IN_DUEL` on any concurrent join.
3. `DEL player:{addr}` for both — neither is queued anymore.
4. `HSET duel:{addr}` `partner`/`tierId`/`gameType` for both (instant mode resolves the game **before** the call, once per pair).
5. Writes the pending proposal for both (`role` = `creator` for the longer-waiting player, `roleSince` = their queue score) plus the sweep entry scored by expiry.
6. Returns `[addr1, score1, addr2, score2]`; `score1 < score2`, so addr1 waited longer — that ordering **is** the FIFO tiebreak, derived from the pop, not recomputed.

Returns `{ player1, player2, tierId, gameType }` (`MatchResult`) or `null`.

**Why the whole script and not a bare pop**: `ZPOPMIN key 2` is atomic *by itself*, but the pairing is not — a bare pop leaves the player "in a duel" with no `induel` mark, no duel hash and no proposal, and the old Lua-then-JS-pipeline split could leave `PLAYER_KEY` alive after the sorted-set entry vanished (`isInQueue` lied, `tryMatch` returned null forever — bugfix/atomic-pair-atomicity). Application code calling `redis.zpopmin(key, 2)` to pair players is a REJECT for that reason; the atomicity needed here spans 5 key families, so it belongs in one script.

`defineCommand` is what makes this cheap: ioredis caches the SHA1 after the first call and uses `EVALSHA`, falling back to `EVAL` on `NOSCRIPT` (SCRIPT FLUSH / restarted Redis). Registration is idempotent per client via a `WeakSet`, so every constructor can call `ensureCommandsRegistered()`.

Ver `references/matchmaking-examples.md` para el patron `defineCommand` completo con tipos TypeScript.

## 4. Per-Player Mutex

Prevent double-join: a player presses "join" twice before the first write completes. The implementation is `PlayerMutex` in `apps/worker/src/infra/player-mutex.ts` — a single-key Redis lock, **not** Redlock (single-node Railway; TTL releases on crash).

```typescript
// infra/player-mutex.ts — LOCK_PREFIX = 'lock:player:'
const DEFAULT_TTL_MS = 10_000;

// acquire():
const result = await redis.set(`lock:player:${address}`, token, 'PX', ttlMs, 'NX');
return result === 'OK' ? releaseFn : null;

// release(): compare-and-delete via Lua — never a blind DEL
await redis.eval(
  `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`,
  1, `lock:player:${address}`, token,
);
```

Wired in `apps/worker/src/ws/commands/join-queue.ts`: `mutex.acquire(ws.address)` → on `null`, `sendError(ws, 'RATE_LIMITED')`; otherwise `try { doJoinQueue(...) } finally { await release() }`. The mutex is optional in `HandlerDeps` (`playerMutex?: PlayerMutex | null`) — when absent the join proceeds unlocked, which is only valid for tests/local dev.

**Scope**: the mutex guards the join/leave command, NOT the pairing. Pairing atomicity comes from `atomic-pair.lua` (§3); holding both player locks across the tick would serialize the whole queue behind two slow Redis calls and is not what the code does. Release must be in `finally`, and the lock is never held across tx confirmation (10s TTL covers submit, not mining).

## 5. Queue Join / Leave

`RedisMatchmakingQueue.addPlayer(address, tierId, gameType)` returns an `AddResult` (`success` + `position` | `errorCode` + `errorMessage`) and performs the join in `ATOMIC_ADD_PLAYER_LUA` (`redis-queue-lua.ts`) via `atomicAddPlayer`. The orchestrator does two non-mutating reads first, both of which are reasons the script exists:

1. **Grace restore** — if `mm:grace:{addr}` exists and its tier+gameType match this join, reuse `grace.joinedAt` as the score and `DEL` the grace key; on a mismatched rejoin keep the key for the correct later join.
2. **Capacity** — `ZCARD(queueKey) >= maxQueueSize` (default `MAX_QUEUE_SIZE = 100`) returns `QUEUE_FULL`. The check is a soft cap: a concurrent join can land between the `ZCARD` and the script, so treat 100 as an alarm threshold, not a hard bound.

The script then, atomically:

```lua
-- KEYS: player hash, induel set, queue zset
if redis.call('ZSCORE', queueKey, address) ~= false then return {0, 'ALREADY_IN_QUEUE'} end
if redis.call('SISMEMBER', induelKey, address) == 1 then return {0, 'ALREADY_IN_DUEL'} end
redis.call('ZADD', queueKey, joinedAt, address)
redis.call('HSET', playerKey, 'tierId', tierId, 'gameType', gameType, 'joinedAt', joinedAt)
redis.call('EXPIRE', playerKey, ttl + math.random(0, 3))  -- 600s safety net + jitter
local rank = redis.call('ZRANK', queueKey, address)
return {1, rank and (rank + 1) or 1}
```

Checking membership with `ZSCORE` instead of `EXISTS player:{addr}` is deliberate: the hash alone would block a legitimate cross-tier rejoin. The TTL jitter prevents a thundering herd of expiry at the same instant when thousands crash-orphaned keys age out together.

Leave uses `removePlayer(address, disconnect?)` → `atomicRemovePlayer` (`atomic-remove.lua`: `ZREM` + `DEL player` + optional `SETEX grace`, all in one script). `disconnect=false` is a voluntary leave: no grace key is written, so the player loses their FIFO position as expected.

## 6. Disconnect Handling & Grace Period

On WS `close`, `ws/server.ts` calls `matchmaking.removePlayer(addr, true)`. The player leaves the sorted set **immediately** — what survives is their FIFO position, persisted in Redis:

```
cryptoduels:mm:grace:{addr}  →  JSON { tierId, gameType, joinedAt }   TTL 15s (GRACE_PERIOD_SECONDS)
```

`atomic-remove.lua` writes that JSON with `SETEX` in the same script as the `ZREM`/`DEL`, so a disconnect can never leave the queue entry alive. Instant games encode `gameType` as `cjson.null` explicitly: omitting the field makes `parseGraceData` reject the record and the player silently loses the grace window (measured on a real server).

On rejoin, `addPlayer` reuses `grace.joinedAt` as the score **only if** tier and gameType match (§5). Consequences:

- No in-memory timer map: a worker restart, a deploy or a crash mid-grace does not lose the position — Redis is the source.
- A rejoin on a different tier keeps the grace key (the player may correct course) but gets a fresh score at the back of the new queue.
- 15s is the whole window (`GRACE_PERIOD_SECONDS`); after it the player rejoins at the back. Do not "improve" this by holding the queue entry itself — occupying a slot with a disconnected member is worse than a reconnect dropping one place.

`isInGracePeriod(addr)` exists for handlers that need to distinguish "left" from "disconnected". A player may also be in a live duel at close time: the `mm:induel` mark and `mm:duel:{addr}` hash are cleared by `clearDuel` (atomic pair release), not by the grace path.

## 7. Max Queue Timeout

Two complementary mechanisms live in `queue-timeout.ts`. Neither requires a tick scan.

**Per-player timer** (primary): `startQueueTimeout(address, onTimeout, timeoutMs)` schedules a `setTimeout` in a module-level `Map`, with `.unref()` so it never blocks shutdown. `restartQueueTimeout` cancels and re-schedules it on reconnect; an internal retry re-arms up to `MAX_REARM_RETRIES = 3` when the timeout callback itself fails, `cancelQueueTimeout` fires on match/leave/close, and `setExhaustionHandler` (alias `onTimeoutExhausted`) guarantees an exhausted player is not left in limbo. `cancelAllQueueTimeouts()` is the shutdown path.

**Stale-entry expiry** (crash recovery — this is the Redis key, not the on-chain entry of §2b): `tryMatch` calls `expireStaleQueueEntries(redis, gameType, tierUsdc, notifyPlayer?)` *before* the pairing, swallowing Redis errors so a slow Redis cannot block matching. Note the argument order — `gameType` first, `tierUsdc` second; the queue key comes from `QUEUE_KEY(tierUsdc, gameType)`.

```typescript
// Whole-USDC tier ids, NOT 6-decimal units
export const QUEUE_TIMEOUT_S = Object.freeze({ 1: 30, 5: 45, 10: 60, 50: 120, 100: 60 });
const DEFAULT_QUEUE_TIMEOUT_S = 60;
export function getQueueTimeout(tierUsdc: number): number {
  return QUEUE_TIMEOUT_S[tierUsdc] ?? DEFAULT_QUEUE_TIMEOUT_S;
}

const cutoff = Date.now() - getQueueTimeout(tierUsdc) * 1000;
const stale = await redis.zrangebyscore(queueKey, '-inf', String(cutoff));
// ZREM + DEL player:{addr} in one pipeline, then one queue:timeout per address
```

`ZRANGEBYSCORE` is the legacy name and it is what the code uses; `ZRANGE key min max BYSCORE` is the modern spelling of the same command. Both are valid — do not "modernize" it in a diff that is not otherwise touching this file.

Mutating variants: when you do not need per-player notification (periodic GC of abandoned entries), `ZREMRANGEBYSCORE` collapses the removal into one call. Trade-off: you lose the individual `queue:timeout` message, so never use it on the normal path.

Why per-player timers: a tick at 500 ms cannot honour a 30 s timeout precisely, and it makes every timeout a function of tick jitter. The timer fires once per player; the stale sweep only exists because a worker crash loses the in-memory timers.

## 8. Queue → Duel Transition

Critical path. The pairing is off-chain (ADR-0026); money commits on-chain only when both players sign, so there is a real **pending proposal** window between `tryMatch` and `DuelCreated`. That window is what §8 must protect.

Flow (`RedisMatchmakingQueue.tryMatch` → `createDuelSaga` in `apps/worker/src/ws/saga/`):

1. `atomicPair` returns the pair **with** the `induel` marks, duel hashes, pending proposals and sweep entry already written (§3). If it returns `null`, the tick moves on.
2. `createDuelSaga(match, gameType, tierId, deps)` runs its steps:
   - `notifyPlayers:match:pending` — WS `match:pending`.
   - `acquireFencingToken` — optional `deps.fencingToken`; skipped when not injected.
   - `checkOnChainInDuel` — `deps.onChainDuelCheck(addr)` reads `vault.inDuel(player)` for both. Best-effort: a read failure logs `saga:inDuel_check_failed` and continues. The authority is the vault's own guards (`openDuelIntent`/`joinDuel`), this check is defense in depth.
   - Idempotency claim — `generateMatchEventKey(p1, p2, gameType, tierId)` → `match:{addrA}:{addrB}:{game}:{tier}:{counter}` (addresses lowercased and sorted, counter monotonic because player pairs repeat in play-again). Claim = `SADD saga:processed-events <key>` + `EXPIRE 604800` in **one pipeline**; the `SADD` reply is the lock, so two concurrent callers cannot both proceed. A resolved pipeline error is thrown, never read as "already claimed" — that would drop the pair's duel silently.
   - operator `createDuel` tx behind a circuit breaker (`threshold: 3`, `cooldownMs: 30_000`, `halfOpenMax: 1`) with an abort timeout.
   - Materialize the duel from the receipt (`materialize-duel-from-receipt.ts`) — only a confirmed `DuelCreated` claims the duel.
3. Any failure → compensation, in this order (`create-duel-compensate.ts`): receipt-check guard first (if the tx actually landed, do **not** requeue it as a failure), then `clearDuel` with retry, then `requeuePair`.
4. Nobody signs → `PENDING_MATCH_TTL_MS = 90_000` expires the proposal (ADR-0040) and `pending-sweeper.ts` runs every `PENDING_SWEEP_INTERVAL_MS = max(1_000, TTL/3)` (30 s), `SWEEP_BATCH = 50`, restoring both players at their original score.

**Reglas no negociables:**
- The proposal is written in the same atomic step as the pop; a player can never be popped without a proposal nor hold two (§3).
- Requeue happens **as a pair** (`requeue-pair.ts`, one Lua script over 9 keys): proposal hash, `induel` marks, duel hashes and both queue entries change together. The per-player version left a window where one player returned and the other waited a full proposal window (90 s).
- The requeue Lua compares the duel hash's `partner` against the proposal partner and **skips** a player genuinely in another duel — a stale proposal must never drag somebody out of a real match.
- Notify WS **after** the Redis write (the Lua already wrote it), so a reconnect cannot see a `match:pending` with no state behind it.
- Lock release is compare-and-delete Lua, never a blind `DEL` (§4). The player lock is not held across tx confirmation.
- Proposal TTL (90 s) is deliberately **below** the on-chain queue entry TTL (`QUEUE_TTL = 600` s, `contracts/contracts/CryptoDuelsVaultQueue.sol:35`) and **above** the 30 s tier-1 queue timeout (ADR-0040): a stalled pairing dissolves first and the sweeper re-queues both players while their escrowed entries are still live.

Ver `references/matchmaking-examples.md` §1-2 para implementacion completa con types y `defineCommand`.

## 9. Double-Match Prevention

Three layers — defense in depth:

| Layer | Mechanism | Where |
|---|---|---|
| 1 | Per-player Redis lock (SET NX PX + compare-and-delete) | `infra/player-mutex.ts`, wired in `ws/commands/join-queue.ts` |
| 2 | Atomic pair script: `ZPOPMIN` + `SADD induel` + pending proposal in one execution | `matchmaking/lua/atomic-pair.lua` via `atomicPair` |
| 3 | `SADD saga:processed-events` claim (reply is the lock) + on-chain `inDuel` | `create-duel-saga-idempotency.ts` + `vault.inDuel` |

The atomic script is the strongest: once a player is popped, no concurrent tick and no other worker instance can pop them again, because the same execution marked them `induel` and wrote the only proposal they can hold. Layer 3 stops the case Redis cannot see — a player already in a duel on-chain from a previous session.

**Idempotency key**: `generateMatchEventKey` (sorted lowercase addresses + gameType + tierId + monotonic counter). The counter is not decorative — without it, the second match of the same pair (play-again) dedupes as "already processed" and the duel never starts. `MULTI/EXEC` is not what protects this path; do not add it.

## 10. Matchmaking Tick

```typescript
export const TICK_INTERVAL = 500;
export const MAX_TICK_CONCURRENCY = 8;

export function createMatchmakingTick({ queues, intervalMs = TICK_INTERVAL, redis, sessions, pubsubDegraded }) {
  // One limiter for the process — a fresh instance per tick allocated a queue and a
  // counter 120 times a minute for nothing.
  const limit = pLimit(MAX_TICK_CONCURRENCY);

  const tick = async () => {
    await Promise.all(
      queues.map((queue) =>
        limit(async () => {
          try {
            // Fail-closed: skipping is safer than pairing a player another worker cannot notify
            if (pubsubDegraded?.() === true) {
              logger.warn('matchmaking:tick_skip_degraded', { gameType: queue.gameType, tierUsdc: queue.tierUsdc });
              return;
            }
            await timeOp('matchmaking.try_match', () => queue.tryMatch(queue.gameType, queue.tierUsdc), { tierId: queue.tierUsdc });
            await queue.updateStats(queue.gameType, queue.tierUsdc);   // no-op today: StatsBroadcaster owns stats
            checkCongestion(QUEUE_KEY(queue.tierUsdc, queue.gameType), queue.maxWaitMs ?? 0, queue.tierUsdc);
          } catch (err) {
            logger.error('matchmaking:tick_error', { gameType: queue.gameType, tierUsdc: queue.tierUsdc, error });
          }
        }),
      ),
    );
    // Plus a 5s heartbeat timer that pushes queue:heartbeat { queueDepth } to every
    // member of each non-empty queue (start()/stop() own both timers).
  };
}
```

Why this shape:

- `TIERS × gameTypes` gives dozens of queues; each `tryMatch` costs a couple of Redis round-trips. `pLimit(8)` overlaps the I/O of disjoint queues without opening 36 sockets at once. Same limiter instance for the whole process.
- **Per-queue catch**: one queue's Redis error never kills the whole tick; the next tick retries it.
- **Fail-closed on pub/sub degradation**: `pubsubDegraded()` is checked per queue and skips pairing. Caution: `createMatchmakingTick` accepts it but `bootstrap-background.ts` does not pass it today — the guard is implemented and tested, not yet wired. Pairing locally while no peer worker can be notified leaves a player "matched" with nobody, so wire it before scaling to multiple instances.
- The limiter only works because no task can hang: the Redis client is built with `commandTimeout: 3_000` and `maxRetriesPerRequest: 3` (`infra/redis.ts`). A task that never settles pins one of the 8 slots for the process lifetime.
- `limit.map(items, fn, { concurrency })` does **not** exist in p-limit 7.3.3 — the third argument is silently ignored and the instance's limit applies. For a different cap, create a second instance ([index.d.ts](https://github.com/sindresorhus/p-limit/blob/main/index.d.ts)).
- `updateStats` is a no-op in the current wiring: `StatsBroadcaster` pushes queue stats (§14), the tick does not write a stats hash.

### Alternative: BZMPOP eliminates polling (Redis 7.0+) — not implemented

`BZMPOP` (blocking ZMPOP) blocks until a pair is available or timeout — no idle polling:

```typescript
async function blockingMatchTick(keys: string[]): Promise<void> {
  const result = await redis.bzmpop(0.5, keys.length, ...keys, 'MIN', 'COUNT', 2);
  if (!result) return; // timeout, no pair
  const [matchedKey, members] = result;
  if (members.length < 2) {
    const [addr, score] = members[0];
    await redis.zadd(matchedKey, Number(score), addr); // re-enqueue single
    return;
  }
  await processPair(redis, matchedKey, members[0][0], members[1][0]);
}
```

**Trade-off**: Pro — no idle polling, immediate response, fewer Redis ops. Con — holds a connection during wait (needs a dedicated connection), and a bare `BZMPOP` reintroduces exactly the hazard §3 removes: the pop must also write `induel`, the duel hash and the pending proposal, so a blocking path would need the whole script (or an equivalent atomic successor) behind it. **MVP**: the `setInterval` tick above; revisit only when sub-10ms pairing actually matters.

### Zod 4.6.x HOT PATH — `.compile()` + `.validate()` (2026-11)

WS message validation runs on every inbound frame, so the cheap path matters. Two real APIs, with a caveat that matters more than the benchmark:

- `z.compile(schema)` / `schema.compile()` — AOT structure; compile once per process.
- `.validate(input): boolean` — checks validity **without building a result**; up to 35x faster than `.safeParse().success` on the *failing* path of a compiled schema ([blog](https://github.com/colinhacks/zod/blob/main/packages/docs/content/blog/zod-4-6.mdx)).

`.validate()` returns a **boolean, not the parsed value**. You cannot read `msg.payload` off it. Cheap gate first, parse only when it passes:

```typescript
// Import the real schema — packages/shared/src/schemas/ws-messages.ts QueueJoinSchema
const compiled = QueueJoinSchema.compile();

function handleJoin(raw: unknown): void {
  if (!compiled.validate(raw)) {
    logger.warn({ raw }, 'invalid queue:join');
    return;
  }
  const msg = compiled.parse(raw);  // validate was the gate; parse is still required for the value
  processJoinQueue(msg.payload);
}
```

Shape per the shared schema: `{ type: 'queue:join', v, correlationId?, payload: { tier: int 1..6, gameType?: skill-only } }`. Instant games are never chosen by the player — the worker assigns the concrete game per pair (§3).

> **Verificado 2026-11-17**: `.validate(): boolean` (no result object) and `z.compile()`; the 35x figure is the invalid-input path on compiled schemas. Fuente: <https://github.com/colinhacks/zod/blob/main/packages/docs/content/blog/zod-4-6.mdx>. The worker does not use compile/validate today (shared schemas use `safeParse`); this is an optimization, not the current contract.

## 11. Monitoring & Observability

There is no per-tick stats hash today: `updateStats` is a no-op (§10) and `matchmaking:stats` is pushed by `StatsBroadcaster` (`apps/worker/src/ws/stats-broadcaster.ts`). What the matchmaking loop itself emits:

- `queue:heartbeat` — `{ queueDepth }` per non-empty queue, every 5s, from the tick's heartbeat timer.
- `mm:congestion_alert` — `checkCongestion(queueKey, maxWaitMs, tierUsdc)` fires when `maxWaitMs > getQueueTimeout(tier)*1000*0.8`, deduplicated per queue key for `ALERT_DEDUP_WINDOW_MS = 30_000` (`matchmaking/congestion.ts`).
- `mm:matched`, `mm:player_added`, `mm:expired_stale_entry`, `matchmaking:tick_skip_degraded`, `matchmaking:tick_error` — structured pino lines.

Metrics that matter per queue (wire them to the observability pipeline, they are not free in Redis):
- `depth` — `ZCARD`; alert on sustained depth for popular tiers.
- `maxWaitMs` — `now - score` of the oldest member (the heartbeat already reads the list).
- `matchRate` / `timeoutRate` — pairs per minute and `queue:timeout` messages per minute.

**WS layer advisory**: the worker pins `ws 8.22.2`, vulnerable to memory exhaustion via a Ping flood (`maxPendingAutoPongs`); fixed in `ws 8.23.0` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). The match tick's per-player `notifyPlayer` + heartbeat fan-out runs over this layer, so a flooded socket both burns memory and delays queue notifications. Upgrade, or disable `autoPong` and rate-limit control frames, until the pin moves.

## 12. Decision Matrix

| Scenario | Queue Strategy |
|---|---|
| Single Redis instance, single worker | `atomicPair` Lua (§3). A bare `ZPOPMIN` is **not** equivalent — it skips the `induel`/proposal writes |
| Multi-worker Railway replicas | Same script. Redis executes it serially, so two instances cannot both pop the same player |
| Redis Cluster (sharded) | Today's scripts derive player/duel/pending keys from ARGV, which cluster cannot slot-route — the project runs single-node Railway and the script header says so. Before any cluster move, rewrite keys as declared `KEYS` and use `cryptoduels:mm:{queue:tier:game}` hash tags |
| No Redis (local dev) | In-memory `MatchmakingQueue` (`matchmaking/queue.ts`) implementing the same `IMatchmakingQueue` interface |
| High-value tiers with low volume | Raise `QUEUE_TIMEOUT_S[tier]`; no separate tick interval today |
| Multi-tier scan in one call (Redis 7.0+) | `ZMPOP` is a pop only. If you adopt it, the in-duel/proposal writes must land in the same script — otherwise use the per-queue tick + `pLimit(8)` (§10) |
| Skill-based for chess (post-MVP) | Needs a new key dimension (rating bucket) on top of `cryptoduels:mm:queue:{tierId}:{gameId}`; not applicable to 50/50 games |
| Latency-aware (region) | Not applicable MVP: duels are async (VRF callback ~3s) |

## 13. Common Pitfalls

| Pitfall | Problem | Fix |
|---|---|---|
| `ZRANGE` + `ZREM`, or a bare `ZPOPMIN`/`ZMPOP` | Pop is atomic per command but the pairing is not — no `induel` mark, no proposal, player in limbo | One script: `atomic-pair.lua` via `atomicPair` (§3) |
| Queue join without `PlayerMutex` | Two concurrent `queue:join` handlers race; the second sees the first's half-written state | `mutex.acquire(addr)` in `join-queue.ts`, release in `finally` (§4) |
| Requeue one player at a time | One half returns, the other waits the full 90s window; if the worker dies between them the pair is split | `requeuePair` (one script, 9 keys) restores both, skipping anyone genuinely in another duel |
| Proposal written but no sweep entry | `induel` survives the proposal TTL → player can never rejoin | Sweep `ZADD` is in the same script as the pop; sweeper restores the original FIFO score |
| Role inverted in the proposal | Creator is the *longer-waiting* player (`score1 < score2`), not "whoever called first" | Derive role from the pop order, never from timestamps taken after it |
| Holding player lock across full tx confirmation | Lock held ~3s per block → 10s TTL expires | Release after the join/submit, track confirmation separately |
| In-memory disconnect timer instead of Redis grace | Deploy or crash drops the player's FIFO position silently | Write `mm:grace:{addr}` JSON in `atomic-remove.lua`; 15s TTL (§6) |
| Skipping on-chain `inDuel` check | Worker bug or stale state allows two duels for one player | `checkOnChainInDuel` before the tx (best-effort) + vault guards as authority |
| No max queue size | Unbounded growth under attack | `ZCARD` check before the script (`MAX_QUEUE_SIZE = 100`, soft cap) + per-message rate limit |
| Notifying players before Redis state is written | Reconnect finds a `match:pending` with no proposal behind it | The pairing Lua writes state first; WS notify is a later saga step |
| Adding a per-queue "pairing in flight" flag | Duplicate work: the pop is already exclusive | Keep the single `pLimit(MAX_TICK_CONCURRENCY)`; do not add flags |
| Crossing listpack → skiplist (>128 members or >64 bytes/member) | Memory/latency step change at the boundary | Alert on `ZCARD` before the crossing; pre-size via `zset-max-listpack-entries` if the workload is predictable |
| `redis.eval()` raw on every call | Ships the whole script each time (no EVALSHA) | `defineCommand` + `ensureCommandsRegistered` (§3) |
| Rate limiting improvised in the join handler | Players spam `queue:join`; growth is bounded only by the soft 100 cap | `redis.gcra()` **does** exist (typed GCRA in ioredis v5.11.0+, [release](https://github.com/redis/ioredis/releases/tag/v5.11.0)); for WS the worker uses `checkRateLimit(ws, type)` (`ws/rate-limiter.ts`), and `infra/rate-limit-gateway.ts` holds the shared GCRA Lua |
| `ioredis-mock` in tests | Deprecated/unmaintained, drifts from RESP3 and script semantics | `vi.fn()` factories against the `Redis` interface + testcontainers ([registry](https://registry.npmjs.org/ioredis-mock)) |
| Ignoring `commandTimeout` on the client | One slow call stalls the tick's limiter slots | `commandTimeout: 3_000`, `maxRetriesPerRequest: 3` (`infra/redis.ts`) |
| `BZMPOP` with timeout 0 on a shared connection | Blocks indefinitely and freezes the worker when no players are online | Timeout > 0 and a dedicated connection — or stay on the tick (§10) |

## 14. Queue Depth Communication to Frontend

Two server-pushed shapes exist in `packages/shared/src/types/message-server.ts`:

| Type | Payload | When |
|---|---|---|
| `queue:heartbeat` | `{ queueDepth }` | Every 5s while the player's queue is non-empty (tick heartbeat) |
| `matchmaking:stats` | `{ totalWaiting, totalInDuel, online }` | Every 5s, broadcast to all connected sessions (`StatsBroadcaster`) |

`queue:timeout` and `match:pending` cover the transition edges. Do not invent an `estimatedWaitSeconds` field: neither the tick nor the broadcaster computes one today — the payload above is the contract.

**Estimated wait**: if the frontend needs it, derive it client-side from `queueDepth` and time-since-join; do not add a server field the worker does not actually track.

**Anti-pattern:** Polling from the frontend — the worker already pushes both shapes on 5s timers.

## 15. Anti-Starvation — Liveness garantizada

**Regla**: nadie espera indefinidamente (invariante de liveness de `MATCHMAKING-CONSTITUTION.md`).

Dos mecanismos cubren la expiración (§7): el timer por jugador (`startQueueTimeout` / `restartQueueTimeout`; re-arm interno con techo `MAX_REARM_RETRIES = 3` y `setExhaustionHandler` para el que agota) y el barrido `expireStaleQueueEntries` que `tryMatch` ejecuta antes de emparejar. Al disparar: `cancelQueueTimeout`, `ZREM` + `DEL player:{addr}`, mensaje WS `queue:timeout`. Si el jugador sigue conectado, `scheduleBotMatch` puede inyectar el bot (§16).

**Lo que NO aplica**: expanding skill range ni priority boost por espera — FIFO estricto es invariante #1, dos jugadores del mismo tier son siempre compatibles, no hay "calidad de match" que relajar.

**Tiers de bajo volumen**: subir `QUEUE_TIMEOUT_S[tier]` (valor en segundos, tabla en `queue-timeout.ts`) y aceptar el `queue:timeout` antes. No sacrificar atomicidad ni meter un tick más lento solo para este caso.

## 16. Bot Fallback — auto-inject, consentimiento eliminado (testnet)

> **Fuente de verdad**: `bot.test.ts` Group 9 ("Bot auto-inject (consent removed)") y `MATCHMAKING-CONSTITUTION.md` propiedad #9. La propiedad #8 (oferta/aceptación explícita) **fue eliminada** como decisión de producto: el bot es solo de testnet y simula un jugador real. No reintroduzcas `queue:bot_offered` / `queue:bot_accepted` — ya no existen en el protocolo.

**Flujo**: un humano entra en cola → `scheduleBotMatch(tierId, gameType, deps)` programa `executeBotMatch` tras `botMatchDelayMs` (env `BOT_MATCH_DELAY_MS`, default 5000); si aparece un humano antes, `cancelBotMatch` / `cancelQueueTimeout` matan el timer. El bot es una wallet on-chain real con USDC depositado y **sin sesión WS** — `SessionManager` descarta sus notificaciones.

**Límites y auto-curación** (sin ellos el bot se auto-bloquea):

| Key / constante | Función |
|---|---|
| `cryptoduels:bot:last_attempt:{bot}` | Cooldown de un intento por ventana (`SET NX PX`, one round-trip) |
| `cryptoduels:bot:failures:{bot}` | `INCR`+`EXPIRE` atómico (`atomic-failure-incr.lua`), TTL 120s, máx 3 → deshabilita |
| `cryptoduels:bot:disabled:{bot}` | Flag TTL 300s: un worker reiniciado se auto-cura sin ops manuales |
| `MAX_BOT_RETRIES = 5`, `BOT_RETRY_DELAY_MS = 3_000` | Techo de reintentos en `bot-queue-handler.ts` |
| `MAX_DESYNC_RECOVERIES = 3` | Techo de ciclos ante desync de cola (PLAYER_KEY vivo sin entry → `tryMatch` null para siempre) |
| `bot-recovery.ts` | `inDuel` on-chain trabado → WalletClient desde `BOT_PRIVATE_KEY` + `cancelDuel(duelId)` como participante |

**Reglas clave:**
- `BOT_ADDRESS` viene del env (`config/env-schema.ts` + `env-validator.ts`); nunca dirección cero. No existe `BOT_OPERATOR_ADDRESS`.
- El bot pasa por el **mismo** `createDuelSaga` + `generateMatchEventKey` que un humano — sin path de tx paralelo.
- Play-again depende del contador monotónico del event key (§9): sin él el segundo match se dedupea como "already processed".
- Tests de referencia: `bot.test.ts`, `bot-compensation.test.ts`, `bot-retry-limits.test.ts`, `bot-edge-cases.test.ts`, `bot-recovery-*.test.ts`.

Ver `references/matchmaking-examples.md` §10 para el orden de `scheduleBotMatch` + `executeBotMatch` y las keys de recovery.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/17-latency-budget.md`](references/17-latency-budget.md): 17. Latency Budget, 18. ioredis Client — Opciones de Resiliencia (2026), 19. ioredis — GCRA y Sharded Pub/Sub (2026), 20. Cross-References, 21. ioredis v6 — RESP3 y Breaking Changes (2026-07-31), 22. Observability — TracingChannel (ioredis v6.0.0+), 24. Cross-Worker Pub/Sub, SLO Congestion y Fail-Closed (2026-11-17).
