# Caching Examples — CryptoDuels (Worker + Frontend)

Full TypeScript implementations for both cache layers.

---

## Worker Layer

### redis-client.ts

```typescript
// apps/worker/src/infrastructure/redis/redis-client.ts
import Redis from "ioredis";

if (!process.env.REDIS_HOST) {
  throw new Error("REDIS_HOST environment variable is required");
}

export const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  enableAutoPipelining: true,   // batch commands in same event loop tick
  commandTimeout: 3000,
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    if (times > 10) return null;
    return Math.min(times * 50, 2000);
  },
  reconnectOnError(err: Error) {
    return err.message.includes("READONLY") ? 2 : false;
  },
  // RESP3 (default en ioredis v6+) — habilita CSC, MAP, SET, bool, double
  // protocol: 2 // descomentar para mantener RESP2 legacy
});

redis.on("error",       (err: Error)    => console.error("[redis] error:", err.message));
redis.on("reconnecting",(delay: number) => console.warn(`[redis] reconnecting in ${delay}ms`));
redis.on("ready",       ()              => console.info("[redis] connected and ready"));

export async function mgetBatch(keys: string[]): Promise<(string | null)[]> {
  if (keys.length === 0) return [];
  return redis.mget(...keys);
}

export async function closeRedis(): Promise<void> {
  await redis.quit();
}
```

---

### bigint-serializer.ts

```typescript
// apps/worker/src/infrastructure/redis/bigint-serializer.ts

export function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? `${value.toString()}n` : value;
}

export function bigIntReviver(_key: string, value: unknown): unknown {
  if (typeof value === "string" && /^\d+n$/.test(value)) {
    return BigInt(value.slice(0, -1));
  }
  return value;
}

export const serialize   = (v: unknown): string => JSON.stringify(v, bigIntReplacer);
export const deserialize = <T>(raw: string): T  => JSON.parse(raw, bigIntReviver) as T;
```

---

### cache-service.ts

Generic cache-aside + singleflight + stale-while-revalidate.

```typescript
// apps/worker/src/infrastructure/redis/cache-service.ts
import { redis } from "./redis-client";
import { serialize, deserialize } from "./bigint-serializer";

// ---------------------------------------------------------------------------
// Singleflight (in-process stampede prevention)
// ---------------------------------------------------------------------------

class Singleflight {
  private readonly inflight = new Map<string, Promise<unknown>>();
  public coalescedCount = 0;
  public totalCount = 0;

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    this.totalCount++;
    const existing = this.inflight.get(key);
    if (existing) { this.coalescedCount++; return existing as Promise<T>; }
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  get coalesceRate() { return this.totalCount === 0 ? 0 : this.coalescedCount / this.totalCount; }
}

export const singleflight = new Singleflight();

// ---------------------------------------------------------------------------
// Cache-Aside
// ---------------------------------------------------------------------------

export async function cacheAside<T>(
  key: string,
  fetchFn: () => Promise<T>,
  ttlS: number,
  jitterS = 0
): Promise<T> {
  try {
    const raw = await redis.get(key);
    if (raw !== null) return deserialize<T>(raw);
  } catch (err) {
    console.error("[cache] get failed, fetching directly:", (err as Error).message);
    return fetchFn();
  }

  return singleflight.do(key, async () => {
    try {
      const raw = await redis.get(key);
      if (raw !== null) return deserialize<T>(raw);
    } catch { /* fall through */ }

    const value = await fetchFn();
    const actualTtl = ttlS + (jitterS > 0 ? Math.floor(Math.random() * jitterS) : 0);
    try {
      await redis.set(key, serialize(value), "EX", actualTtl);
    } catch (err) {
      console.error("[cache] set failed:", (err as Error).message);
    }
    return value;
  });
}

// ---------------------------------------------------------------------------
// Stale-While-Revalidate
// ---------------------------------------------------------------------------

interface SWREntry<T> { data: T; cachedAt: number; }

export async function staleWhileRevalidate<T>(
  key: string,
  fetchFn: () => Promise<T>,
  softTtlMs: number,
  hardTtlS: number
): Promise<T> {
  const now = Date.now();

  try {
    const raw = await redis.get(key);
    if (raw !== null) {
      const entry = deserialize<SWREntry<T>>(raw);
      const age = now - entry.cachedAt;

      if (age > softTtlMs) {
        void singleflight.do(`swr:${key}`, async () => {
          const fresh = await fetchFn();
          const updated: SWREntry<T> = { data: fresh, cachedAt: Date.now() };
          await redis.set(key, serialize(updated), "EX", hardTtlS);
          return fresh;
        }).catch((err) => console.error("[cache] SWR refresh failed:", (err as Error).message));
      }

      return entry.data;
    }
  } catch (err) {
    console.error("[cache] SWR get failed:", (err as Error).message);
    return fetchFn();
  }

  const fresh = await fetchFn();
  const entry: SWREntry<T> = { data: fresh, cachedAt: now };
  try {
    await redis.set(key, serialize(entry), "EX", hardTtlS);
  } catch (err) {
    console.error("[cache] SWR set failed:", (err as Error).message);
  }
  return fresh;
}

export async function invalidate(...keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try { await redis.del(...keys); }
  catch (err) { console.error("[cache] invalidate failed:", (err as Error).message); }
}
```

---

### balance-cache.ts

```typescript
// apps/worker/src/domains/wallet/balance-cache.ts
import type { PublicClient } from "viem";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import { cacheAside, invalidate } from "../../infrastructure/redis/cache-service";

const BALANCE_TTL_S    = 10;
const BALANCE_JITTER_S = 3;
const VAULT_ADDRESS    = process.env.VAULT_ADDRESS as `0x${string}`;

const balanceKey = (addr: string) => `cryptoduels:balance:${addr.toLowerCase()}`;

export async function getCachedBalance(
  address: `0x${string}`,
  publicClient: PublicClient
): Promise<bigint> {
  return cacheAside<bigint>(
    balanceKey(address),
    async () => publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: "balanceOf",
      args: [address],
    }) as Promise<bigint>,
    BALANCE_TTL_S,
    BALANCE_JITTER_S
  );
}

export async function invalidateBalances(...addresses: string[]): Promise<void> {
  await invalidate(...addresses.map(balanceKey));
}

/** Register balance invalidation listeners. Call once at worker startup. */
export function registerBalanceInvalidationListeners(
  publicClient: PublicClient
): Array<() => void> {
  const invalidatePlayer = async (logs: Array<{ args: { player?: unknown } }>) => {
    for (const log of logs) {
      await invalidateBalances(log.args.player as string);
    }
  };

  const unwatchDeposited = publicClient.watchContractEvent({
    address: VAULT_ADDRESS, abi: vaultAbi, eventName: "Deposited",
    onLogs: invalidatePlayer,
    onError: (err) => console.error("[cache] Deposited watch error:", err),
  });

  const unwatchWithdrawn = publicClient.watchContractEvent({
    address: VAULT_ADDRESS, abi: vaultAbi, eventName: "Withdrawn",
    onLogs: invalidatePlayer,
    onError: (err) => console.error("[cache] Withdrawn watch error:", err),
  });

  const unwatchResolved = publicClient.watchContractEvent({
    address: VAULT_ADDRESS, abi: vaultAbi, eventName: "DuelResolved",
    onLogs: async (logs) => {
      for (const log of logs) {
        await invalidateBalances(log.args.winner as string, log.args.loser as string);
      }
    },
    onError: (err) => console.error("[cache] DuelResolved watch error:", err),
  });

  return [unwatchDeposited, unwatchWithdrawn, unwatchResolved];
}
```

---

### config-cache.ts

```typescript
// apps/worker/src/domains/games/config-cache.ts
import type { PublicClient } from "viem";
import type { TierConfig } from "@cryptoduels/shared/src/types/game";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import { staleWhileRevalidate, invalidate } from "../../infrastructure/redis/cache-service";

const TIERS_KEY          = "cryptoduels:config:tiers";
const FEES_KEY           = "cryptoduels:config:fees";
const CONFIG_SOFT_TTL_MS = 30_000;
const CONFIG_HARD_TTL_S  = 300;
const VAULT_ADDRESS      = process.env.VAULT_ADDRESS as `0x${string}`;

export async function getCachedTiers(publicClient: PublicClient): Promise<TierConfig[]> {
  return staleWhileRevalidate<TierConfig[]>(
    TIERS_KEY,
    async () => publicClient.readContract({
      address: VAULT_ADDRESS, abi: vaultAbi, functionName: "getTiers",
    }) as Promise<TierConfig[]>,
    CONFIG_SOFT_TTL_MS,
    CONFIG_HARD_TTL_S
  );
}

export async function getCachedFeeBps(publicClient: PublicClient): Promise<number> {
  return staleWhileRevalidate<number>(
    FEES_KEY,
    async () => publicClient.readContract({
      address: VAULT_ADDRESS, abi: vaultAbi, functionName: "feeBps",
    }) as Promise<number>,
    CONFIG_SOFT_TTL_MS,
    CONFIG_HARD_TTL_S
  );
}

export function registerConfigInvalidationListeners(
  publicClient: PublicClient
): Array<() => void> {
  return [
    publicClient.watchContractEvent({
      address: VAULT_ADDRESS, abi: vaultAbi, eventName: "TierSet",
      onLogs: async () => invalidate(TIERS_KEY),
      onError: (err) => console.error("[cache] TierSet watch error:", err),
    }),
    publicClient.watchContractEvent({
      address: VAULT_ADDRESS, abi: vaultAbi, eventName: "FeeBpsSet",
      onLogs: async () => invalidate(FEES_KEY),
      onError: (err) => console.error("[cache] FeeBpsSet watch error:", err),
    }),
  ];
}
```

---

### cache-broadcast.ts (Multi-instance)

```typescript
// apps/worker/src/infrastructure/redis/cache-broadcast.ts
// Only instantiate if running multiple worker instances.
import { redis } from "./redis-client";

const INVALIDATION_CHANNEL = "cryptoduels:cache:invalidate";

export const redisSub = redis.duplicate();

/** Start listening for invalidation events from other instances. */
export async function startCacheBroadcastSubscriber(): Promise<void> {
  await redisSub.subscribe(INVALIDATION_CHANNEL);
  redisSub.on("message", (_channel, key) => {
    redis.del(key).catch((err) => console.error("[cache] broadcast del failed:", err));
  });
}

/** Delete key locally and broadcast to other instances. */
export async function invalidateAndBroadcast(key: string): Promise<void> {
  await redis.del(key);
  await redis.publish(INVALIDATION_CHANNEL, key);
}
```

---

### xfetch.ts (Advanced — probabilistic early recomputation)

Use for leaderboards post-MVP, NOT for player balances or game config.

```typescript
// apps/worker/src/infrastructure/redis/xfetch.ts

/**
 * XFetch: decide whether to recompute a cached value before it expires.
 * @param cachedAt   Timestamp when value was cached (ms)
 * @param ttlMs      Logical TTL in milliseconds
 * @param deltaMs    Expected fetch duration in milliseconds
 * @param beta       Aggressiveness (>1 refreshes earlier; default 1)
 */
export function shouldRecompute(
  cachedAt: number,
  ttlMs: number,
  deltaMs: number,
  beta = 1
): boolean {
  const expiresAt = cachedAt + ttlMs;
  const now = Date.now();
  return now - deltaMs * beta * Math.log(Math.random()) >= expiresAt;
}

// Decision guide:
// SWR   → simple, age-based refresh     → game config
// XFetch → bursty traffic, costly fetch → leaderboard (post-MVP)
// Neither → player balance: use cache-aside + event invalidation
```

---

## Frontend Layer

### query-client.ts

```typescript
// apps/web/src/lib/query-client.ts
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: 1000 * 60 * 5,    // 5 min inactive → GC
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});
```

---

### query-keys.ts

```typescript
// apps/web/src/lib/query-keys.ts
export const queryKeys = {
  balance: (address: string) => ["balance", address.toLowerCase()] as const,
  inDuel:  (address: string) => ["inDuel",  address.toLowerCase()] as const,
  rns:     (address: string) => ["rns",     address.toLowerCase()] as const,
  tiers:   ()                => ["tiers"]                          as const,
};

// staleTime constants — co-locate with keys to avoid drift
export const STALE = {
  BALANCE_MS:  5_000,           // L2 block ~3s; 5s acceptable for UI display
  IN_DUEL_MS:  5_000,
  RNS_MS:      86_400_000,      // 24h — RNS changes are rare
  TIERS_MS:    60_000,          // 1 min — governance changes are infrequent
} as const;
```

---

### use-balance-invalidation.ts

```typescript
// apps/web/src/domains/wallet/hooks/use-balance-invalidation.ts
"use client";
import { useWatchContractEvent } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import { queryKeys } from "@/lib/query-keys";

const VAULT_ADDRESS = process.env.NEXT_PUBLIC_VAULT_ADDRESS as `0x${string}`;

/** Mount in a top-level layout component to maintain a persistent event subscription. */
export function useBalanceInvalidation() {
  const queryClient = useQueryClient();

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Deposited",
    onLogs: (logs) => {
      for (const log of logs) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.balance(log.args.player as string),
        });
      }
    },
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Withdrawn",
    onLogs: (logs) => {
      for (const log of logs) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.balance(log.args.player as string),
        });
      }
    },
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "DuelResolved",
    onLogs: (logs) => {
      for (const log of logs) {
        const winner = log.args.winner as string;
        const loser  = log.args.loser  as string;
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(winner) });
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(loser)  });
        queryClient.invalidateQueries({ queryKey: queryKeys.inDuel(winner)  });
        queryClient.invalidateQueries({ queryKey: queryKeys.inDuel(loser)   });
      }
    },
  });
}
```

---

### use-player-balance.ts

```typescript
// apps/web/src/domains/wallet/hooks/use-player-balance.ts
"use client";
import { useQuery } from "@tanstack/react-query";
import { queryKeys, STALE } from "@/lib/query-keys";

export function usePlayerBalance(address: `0x${string}` | undefined) {
  return useQuery({
    queryKey:  queryKeys.balance(address ?? ""),
    queryFn:   () => fetchBalanceFromWorkerAPI(address!),
    staleTime: STALE.BALANCE_MS,
    enabled:   !!address,
  });
}

async function fetchBalanceFromWorkerAPI(address: string): Promise<bigint> {
  const res = await fetch(`/api/balance/${address.toLowerCase()}`);
  if (!res.ok) throw new Error("Failed to fetch balance");
  const { balance } = await res.json() as { balance: string };
  return BigInt(balance);
}
```

---

> **Reliability note (2026)**: viem `watchContractEvent` / wagmi `useWatchContractEvent` may silently drop events on filter regeneration loops or WebSocket death. Both layers (TanStack Query staleTime + Redis TTL) act as safety nets for missed invalidations. Never rely solely on event-driven invalidation for correctness.
