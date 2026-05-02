---
name: caching-strategies
description: >-
  Redis caching strategies for CryptoDuels Node.js backend worker.
  Cache-aside pattern for player balances and game config, TTL strategies,
  event-driven invalidation (blockchain events trigger cache clear),
  ioredis connection patterns and pipelining, cache stampede prevention
  (singleflight), stale-while-revalidate, and decision tree for what
  to cache vs query on-chain.
  Triggers on cache, Redis, TTL, ioredis, cache-aside, invalidation,
  stale, pipeline, player balance, game config, cache stampede.
trigger: "cuando se implementa caching o se optimizan queries repetitivas"
scope: backend
auto_invoke:
  - "Implementing Redis caching for the worker"
  - "Caching player balances or game configurations"
  - "Setting up cache invalidation strategies"
  - "Optimizing repeated RPC queries with caching"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*cache*"
    - "**/*redis*"
    - "**/config/**"
  bashPattern:
    - "redis"
    - "ioredis"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/caching-examples.md` — load only when needing concrete ioredis caching code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-01. ioredis v5.4.0 estable. Redis 8.6 GA (febrero 2026, +30% caching throughput vs 8.2, TLS cert auth, eviction policies nuevas). Patrones cache-aside vigentes. Stack alineado con viem 2.21.0 `watchContractEvent`.

# Caching Strategies — CryptoDuels Worker

Redis is already in the worker for mutex/locks (`concurrency-patterns`) and SIWE nonces (`siwe-authentication`). This skill covers the **caching layer** on top of the same ioredis connection.

> Note: ioredis is the current dependency in this project. Redis has deprecated ioredis in favor of `node-redis`, but migration is out of scope here — use ioredis as-is. ioredis v5.4.0 sigue mantenido sin breaking changes desde 5.0.

> Ronin stack rule: invalidación on-chain usa **viem `watchContractEvent`** (NO `contract.on(...)` de ethers.js). Ver `on-chain-event-listener` skill.

---

## 1. What to Cache in CryptoDuels

Decision table — read this first before touching any cache code.

| Data Type | Cache? | TTL | Invalidation Trigger | Notes |
|---|---|---|---|---|
| Player balance (USDC in vault) | YES | 10s | `Deposited`, `Withdrawn`, `DuelResolved` events | Short TTL — balance is critical correctness data |
| Game config (tiers, fee bps) | YES | 5 min | `TierSet`, `FeeBpsSet` contract events | Stable, safe to serve slightly stale |
| Duel state (active duels) | NO | — | — | Live state in worker memory, not Redis |
| VRF fee estimate | YES | 60s | None needed | On-chain call; changes rarely |
| Contract addresses | YES | Infinite | Manual restart only | Immutable after deploy |
| Matchmaking queue | N/A | — | — | Redis IS the source of truth, not a cache |
| SIWE nonces | N/A | — | — | Covered in `siwe-authentication` skill |
| Mutex/locks | N/A | — | — | Covered in `concurrency-patterns` skill |

**Rule of thumb**: cache what is read frequently and written by the blockchain (not the worker). Never cache what the worker owns as source of truth.

---

## 2. Cache-Aside Pattern

The primary pattern for CryptoDuels. The app controls all cache reads and writes.

```typescript
async function getPlayerBalance(address: string): Promise<bigint> {
  const key = `cryptoduels:balance:${address.toLowerCase()}`;
  const cached = await redis.get(key);
  if (cached !== null) return BigInt(cached);           // cache hit

  const balance = await vault.getBalance(address);      // fetch on-chain
  await redis.set(key, balance.toString(), "EX", 10);  // store 10s TTL
  return balance;                                        // return fresh
}
```

**Fallback guarantee**: if Redis is unavailable, catch the error and query on-chain directly. Performance degrades, correctness does not.

---

## 3. Write-Through vs Cache-Aside

| Feature | Cache-Aside | Write-Through |
|---|---|---|
| Who populates cache | App (on miss) | App (on every write) |
| Consistency | Eventual (TTL-bounded) | Strong |
| Write latency | No overhead | Double write cost |
| Unused data cached | No (lazy) | Yes (eager) |
| Blockchain compatibility | YES — blockchain IS the write layer | NO — worker does not write balances |

**CryptoDuels verdict**: cache-aside only. The blockchain is the write layer for balances and config. The worker never writes those values — it only reads them. Write-through does not apply.

---

## 4. TTL Strategy

| Data | TTL | Reasoning |
|---|---|---|
| Player balance | 10s | Acceptable staleness window; event invalidation handles prompt updates |
| Game config (tiers) | 5 min (300s) | Changes only via governance txs; stale config for seconds is fine |
| VRF fee estimate | 60s | On-chain call costs RPC quota; fee rarely moves within a minute |
| Contract addresses | No TTL (persist) | Set once at worker start; immutable |
| Duel resolution cache | Do not cache | Never serve a resolved duel from cache |

**Add jitter to prevent synchronized expiry** when multiple workers run:
```typescript
const TTL_BASE = 10;
const jitter = Math.floor(Math.random() * 3); // 0–2s
await redis.set(key, value, "EX", TTL_BASE + jitter);
```

---

## 5. Event-Driven Invalidation (viem watchContractEvent)

When a blockchain event arrives, delete the cached value immediately. This is the primary mechanism for balance freshness.

```typescript
// In the on-chain event listener (on-chain-event-listener skill)
import { publicClient } from "../../infrastructure/chain/viem-client";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";

publicClient.watchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "Deposited",
  onLogs: async (logs) => {
    for (const log of logs) {
      const player = log.args.player as `0x${string}`;
      await redis.del(`cryptoduels:balance:${player.toLowerCase()}`);
    }
  },
});

publicClient.watchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "Withdrawn",
  onLogs: async (logs) => {
    for (const log of logs) {
      const player = log.args.player as `0x${string}`;
      await redis.del(`cryptoduels:balance:${player.toLowerCase()}`);
    }
  },
});

publicClient.watchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "DuelResolved",
  onLogs: async (logs) => {
    const keys = logs.flatMap((l) => [
      `cryptoduels:balance:${(l.args.winner as string).toLowerCase()}`,
      `cryptoduels:balance:${(l.args.loser as string).toLowerCase()}`,
    ]);
    if (keys.length > 0) await redis.del(...keys);
  },
});

// Config invalidation
publicClient.watchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "TierSet",
  onLogs: async () => {
    await redis.del("cryptoduels:config:tiers");
  },
});
```

**Pattern**: `on-chain event → redis.del(key)`. On the next read, cache-aside repopulates from the chain. No pub/sub needed — the worker is a single process.

### Reliability gotchas (Ronin + viem)

`watchContractEvent` is convenient but **silent failure modes** exist:

1. **Filter regeneration loop** — when a previous filter is invalidated server-side, the regeneration may keep failing with `InvalidInputRpcError`, dropping events.
2. **WebSocket silent death** — Ronin WS connections can die without firing `error`. Pair with `on-chain-event-listener` skill's HTTP polling fallback (`getLogs` + last-block tracking).
3. **Late events**: `Deposited` may arrive minutes after the deposit tx. Cache TTL (10s) ensures eventual freshness even if invalidation is missed.
4. **Re-orgs on Ronin** are rare but possible — invalidation is idempotent (deleting a non-existent key is a no-op), so replays cause no harm.

**Defense in depth**: TTL + event invalidation. Never rely solely on event-driven invalidation for correctness — TTL is the safety net.

---

## 6. Cache Stampede Prevention (Singleflight)

**Problem**: 100 WebSocket clients request the same player balance simultaneously. Cache expires → 100 parallel RPC calls hit Ronin at once.

**Solution**: in-process singleflight — first request fetches, all others share the same Promise.

```typescript
class Singleflight {
  private inflight = new Map<string, Promise<unknown>>();

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (this.inflight.has(key)) {
      return this.inflight.get(key) as Promise<T>;
    }
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
}

export const singleflight = new Singleflight();

// Usage in cache-aside:
async function getPlayerBalance(address: string): Promise<bigint> {
  const key = `cryptoduels:balance:${address.toLowerCase()}`;
  const cached = await redis.get(key);
  if (cached !== null) return BigInt(cached);

  return singleflight.do(key, async () => {
    // Double-check inside the singleflight (another request may have populated)
    const rechecked = await redis.get(key);
    if (rechecked !== null) return BigInt(rechecked);

    const balance = await vault.getBalance(address);
    await redis.set(key, balance.toString(), "EX", 10 + Math.floor(Math.random() * 3));
    return balance;
  });
}
```

Singleflight is **in-process only** — protects against stampedes within one worker instance. For multi-instance deployments, add a Redis `SET NX` distributed lock around the fetch.

---

## 7. Stale-While-Revalidate

Return stale cached value immediately, trigger background refresh. Best for game config: doesn't need millisecond freshness, but users shouldn't wait for an RPC call.

```typescript
interface SWREntry<T> { data: T; cachedAt: number; }

const SOFT_TTL_MS = 30_000;  // trigger background refresh after 30s
const HARD_TTL_S  = 300;     // Redis key expires after 5 min

async function getConfigSWR<T>(
  key: string,
  fetchFn: () => Promise<T>
): Promise<T> {
  const raw = await redis.get(key);
  const now = Date.now();

  if (raw === null) {
    // Cold miss — block and fetch
    const fresh = await fetchFn();
    const entry: SWREntry<T> = { data: fresh, cachedAt: now };
    await redis.set(key, JSON.stringify(entry, bigIntReplacer), "EX", HARD_TTL_S);
    return fresh;
  }

  const entry: SWREntry<T> = JSON.parse(raw, bigIntReviver);
  const age = now - entry.cachedAt;

  if (age > SOFT_TTL_MS) {
    // Stale — return immediately, refresh in background
    fetchFn()
      .then(async (fresh) => {
        const updated: SWREntry<T> = { data: fresh, cachedAt: Date.now() };
        await redis.set(key, JSON.stringify(updated, bigIntReplacer), "EX", HARD_TTL_S);
      })
      .catch((err) => console.error("[cache] SWR refresh failed:", err));
  }

  return entry.data;
}
```

Use `getConfigSWR` for `cryptoduels:config:tiers` and `cryptoduels:config:fees`. Use plain cache-aside + event invalidation for player balances.

---

## 7b. XFetch — Probabilistic Early Recomputation (alternative)

Cuando un valor cacheado tiene tráfico predecible y costoso de regenerar (ejemplo hipotético: leaderboard agregado), XFetch decide **probabilísticamente** si refrescar antes de la expiración. Mitiga stampedes sin coordinación entre procesos.

```typescript
// Decide whether to recompute early.
// delta = expected fetch time (ms), beta = aggressiveness (>1 favors early refresh)
function shouldRecompute(
  cachedAt: number,
  ttlMs: number,
  deltaMs: number,
  beta = 1
): boolean {
  const expiresAt = cachedAt + ttlMs;
  const now = Date.now();
  // XFetch formula: now - delta * beta * ln(rand) >= expiresAt
  return now - deltaMs * beta * Math.log(Math.random()) >= expiresAt;
}
```

**Cuándo elegir XFetch vs SWR**:
- **SWR**: simple, refresh basado en edad fija. Lo usa CryptoDuels para game config.
- **XFetch**: tráfico bursty, fetch costoso (200ms+). Considerar para leaderboards si se introducen post-MVP.
- Para player balance: **NI XFetch NI SWR** — la invalidación on-chain es la fuente de verdad.

---

## 7c. Observability — Métrica de coalescing

Para detectar TTL mal calibrado, instrumentar el singleflight con un contador.

```typescript
class Singleflight {
  private readonly inflight = new Map<string, Promise<unknown>>();
  public coalescedCount = 0;
  public totalCount = 0;

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    this.totalCount++;
    const existing = this.inflight.get(key);
    if (existing) {
      this.coalescedCount++;
      return existing as Promise<T>;
    }
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  get coalesceRate(): number {
    return this.totalCount === 0 ? 0 : this.coalescedCount / this.totalCount;
  }
}
```

**Regla 2026**: si `coalesceRate > 10%` durante una ventana sostenida, el TTL es muy corto para el tráfico — subir TTL o migrar a XFetch. Exportar la métrica al stack `observability-sli-slo`.

---

## 8. ioredis Connection Patterns

```typescript
import Redis from "ioredis";

export const redis = new Redis({
  host: process.env.REDIS_HOST ?? "localhost",
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: 3,
  enableAutoPipelining: true,          // auto-batch commands in same event loop tick
  commandTimeout: 3000,                // 3s — prevents hanging commands cascading into request stalls
  retryStrategy(times) {
    if (times > 10) return null;       // stop retrying after 10 attempts
    return Math.min(times * 50, 2000); // exponential backoff, cap 2s
  },
  reconnectOnError(err) {
    // Reconnect on READONLY (failover scenario)
    return err.message.includes("READONLY") ? 2 : false;
  },
});

redis.on("error", (err) => {
  console.error("[redis] connection error:", err.message);
});

redis.on("reconnecting", (delay: number) => {
  console.warn(`[redis] reconnecting in ${delay}ms`);
});

// Pipeline helper for batch reads
export async function mgetPipeline(keys: string[]): Promise<(string | null)[]> {
  if (keys.length === 0) return [];
  return redis.mget(...keys);
}
```

**`enableAutoPipelining: true`** is recommended for the worker — all commands issued in the same event loop tick are automatically batched into one TCP round trip, reducing RPC quota consumption on Ronin.

---

## 9. Key Naming Convention

Pattern: `cryptoduels:{scope}:{identifier}`

| Key | Data |
|---|---|
| `cryptoduels:balance:{address}` | Player USDC balance in vault (wei string) |
| `cryptoduels:config:tiers` | JSON array of tier configs |
| `cryptoduels:config:fees` | Fee bps mapping |
| `cryptoduels:vrf:fee` | VRF fee estimate (wei string) |
| `cryptoduels:contract:vault` | Vault contract address |
| `cryptoduels:contract:usdc` | USDC contract address |

**Rules**:
- Always lowercase addresses: `address.toLowerCase()`
- Consistent scopes: `balance`, `config`, `vrf`, `contract`
- Never embed secrets or private data in cache keys

---

## 10. BigInt Serialization

`JSON.stringify` throws on `BigInt`. Use a replacer/reviver pair everywhere.

```typescript
export function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? `${value.toString()}n` : value;
}

export function bigIntReviver(_key: string, value: unknown): unknown {
  if (typeof value === "string" && /^\d+n$/.test(value)) {
    return BigInt(value.slice(0, -1));
  }
  return value;
}

// Store:  JSON.stringify(data, bigIntReplacer)
// Restore: JSON.parse(raw, bigIntReviver)
```

For simple bigint-only values (like a balance), store as `.toString()` and restore with `BigInt(cached)` — no JSON needed.

---

## 11. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| Caching duel state in Redis | Duel state is worker-owned, not blockchain-owned; cache would be stale instantly | Keep duel state in worker memory only |
| No TTL on any key | Memory leak; stale forever | Every key must have a TTL or explicit delete |
| TTL without jitter across multiple workers | Synchronized expiry → stampede | Add `Math.random() * N` to TTL |
| Caching with `address` mixed case | Key collisions (`0xAbc` vs `0xabc`) | Always `address.toLowerCase()` |
| Serving cached balance for withdrawal | Player gets wrong balance shown during tx | Invalidate on `Withdrawn` event before responding |
| Storing bigint without replacer | `JSON.stringify` throws `TypeError` | Use `bigIntReplacer` or store as string |
| Catching Redis errors silently | Cache errors masked, fallback never logged | Log + fallback to on-chain |
| `redis.get` without null check | `null` treated as "0" for balances | Always check `if (cached !== null)` |
| Caching VRF fee with infinite TTL | VRF fee can change with chain parameters | 60s TTL only |
| Using `redis.del` inside a tight loop | N round trips for N addresses | Use `redis.del(...keys)` or pipeline |
| No singleflight on high-traffic keys | Stampede on cache miss under load | Wrap fetch in `singleflight.do()` |

---

## 12. Reference Map

| Topic | Skill / File |
|---|---|
| Redis mutex / distributed locks | `.claude/skills/concurrency-patterns` |
| SIWE nonce storage in Redis | `.claude/skills/siwe-authentication` |
| Blockchain event listener (invalidation trigger) | `.claude/skills/evm-event-listener` |
| Operator wallet / balance monitoring | `.claude/skills/operator-wallet-management` |
| Full code examples | `references/caching-examples.md` |
