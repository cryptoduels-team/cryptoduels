# Caching Examples — CryptoDuels Worker

Full TypeScript implementations for the caching layer.

---

## redis-client.ts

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
  // Automatically batch commands issued in the same event loop tick
  enableAutoPipelining: true,
  // Cap each command at 3s — prevents hangs cascading into request stalls
  commandTimeout: 3000,
  // Retry up to 10 times with exponential backoff (max 2s between retries)
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    if (times > 10) return null; // give up, emit error
    return Math.min(times * 50, 2000);
  },
  // Reconnect and resend command on READONLY error (failover)
  reconnectOnError(err: Error) {
    return err.message.includes("READONLY") ? 2 : false;
  },
});

redis.on("error", (err: Error) => {
  // Do NOT throw — ioredis queues commands during reconnect
  console.error("[redis] error:", err.message);
});

redis.on("reconnecting", (delay: number) => {
  console.warn(`[redis] reconnecting in ${delay}ms`);
});

redis.on("ready", () => {
  console.info("[redis] connected and ready");
});

/**
 * Batch read multiple keys in a single round trip.
 * Returns null for missing keys.
 */
export async function mgetBatch(keys: string[]): Promise<(string | null)[]> {
  if (keys.length === 0) return [];
  return redis.mget(...keys);
}

/**
 * Graceful shutdown — waits for pending commands before closing.
 */
export async function closeRedis(): Promise<void> {
  await redis.quit();
}
```

---

## bigint-serializer.ts

```typescript
// apps/worker/src/infrastructure/redis/bigint-serializer.ts

/**
 * JSON.stringify replacer that handles BigInt by converting to "<n>n" format.
 * Example: 1000000n -> "1000000n"
 */
export function bigIntReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") {
    return `${value.toString()}n`;
  }
  return value;
}

/**
 * JSON.parse reviver that restores BigInt from "<n>n" format.
 * Example: "1000000n" -> 1000000n
 */
export function bigIntReviver(_key: string, value: unknown): unknown {
  if (typeof value === "string" && /^\d+n$/.test(value)) {
    return BigInt(value.slice(0, -1));
  }
  return value;
}

/**
 * Serialize any value (including nested BigInt) to a Redis-safe string.
 */
export function serialize(value: unknown): string {
  return JSON.stringify(value, bigIntReplacer);
}

/**
 * Deserialize a Redis string back to its original value (including BigInt).
 */
export function deserialize<T>(raw: string): T {
  return JSON.parse(raw, bigIntReviver) as T;
}
```

---

## cache-service.ts

Generic cache-aside with singleflight and stale-while-revalidate support.

```typescript
// apps/worker/src/infrastructure/redis/cache-service.ts
import { redis } from "./redis-client";
import { serialize, deserialize } from "./bigint-serializer";

// ---------------------------------------------------------------------------
// Singleflight — prevents cache stampede within a single worker process
// ---------------------------------------------------------------------------

class Singleflight {
  private readonly inflight = new Map<string, Promise<unknown>>();

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;

    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
}

export const singleflight = new Singleflight();

// ---------------------------------------------------------------------------
// Cache-Aside
// ---------------------------------------------------------------------------

/**
 * Standard cache-aside with singleflight.
 *
 * @param key     Redis key (use cryptoduels:{scope}:{id} convention)
 * @param fetchFn Function to call on cache miss
 * @param ttlS    TTL in seconds
 * @param jitterS Max random jitter added to TTL (prevents synchronized expiry)
 */
export async function cacheAside<T>(
  key: string,
  fetchFn: () => Promise<T>,
  ttlS: number,
  jitterS = 0
): Promise<T> {
  // 1. Check cache
  try {
    const raw = await redis.get(key);
    if (raw !== null) return deserialize<T>(raw);
  } catch (err) {
    // Redis unavailable — fall through to fetch
    console.error("[cache] get failed, fetching directly:", (err as Error).message);
    return fetchFn();
  }

  // 2. Cache miss — use singleflight to prevent stampede
  return singleflight.do(key, async () => {
    // Double-check: another coroutine may have populated while we waited
    try {
      const raw = await redis.get(key);
      if (raw !== null) return deserialize<T>(raw);
    } catch {
      // ignore — proceed to fetch
    }

    // 3. Fetch from source
    const value = await fetchFn();

    // 4. Store in cache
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

interface SWREntry<T> {
  data: T;
  cachedAt: number; // Unix ms
}

/**
 * Stale-While-Revalidate cache accessor.
 * Returns stale data immediately and refreshes in background after softTtlMs.
 *
 * @param key       Redis key
 * @param fetchFn   Function to refresh data
 * @param softTtlMs Trigger background refresh after this age (ms)
 * @param hardTtlS  Redis key expires after this (seconds) — must be > softTtlMs/1000
 */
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
        // Stale but usable — return immediately and refresh in background
        void singleflight.do(`swr:${key}`, async () => {
          const fresh = await fetchFn();
          const updated: SWREntry<T> = { data: fresh, cachedAt: Date.now() };
          await redis.set(key, serialize(updated), "EX", hardTtlS);
          return fresh;
        }).catch((err) => {
          console.error("[cache] SWR refresh failed:", (err as Error).message);
        });
      }

      return entry.data;
    }
  } catch (err) {
    console.error("[cache] SWR get failed, fetching directly:", (err as Error).message);
    return fetchFn();
  }

  // Cold miss — block and fetch
  const fresh = await fetchFn();
  const entry: SWREntry<T> = { data: fresh, cachedAt: now };
  try {
    await redis.set(key, serialize(entry), "EX", hardTtlS);
  } catch (err) {
    console.error("[cache] SWR set failed:", (err as Error).message);
  }
  return fresh;
}

/**
 * Invalidate one or more cache keys.
 */
export async function invalidate(...keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    await redis.del(...keys);
  } catch (err) {
    console.error("[cache] invalidate failed:", (err as Error).message);
  }
}
```

---

## balance-cache.ts

Player balance caching with event-driven invalidation (viem stack).

```typescript
// apps/worker/src/domains/wallet/balance-cache.ts
import type { PublicClient } from "viem";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import { cacheAside, invalidate } from "../../infrastructure/redis/cache-service";

const BALANCE_TTL_S = 10;
const BALANCE_JITTER_S = 3;
const VAULT_ADDRESS = process.env.VAULT_ADDRESS as `0x${string}`;

function balanceKey(address: string): string {
  return `cryptoduels:balance:${address.toLowerCase()}`;
}

/**
 * Get cached player balance from vault.
 * Fetches on-chain on miss; auto-expires after 10–13s.
 */
export async function getCachedBalance(
  address: `0x${string}`,
  publicClient: PublicClient
): Promise<bigint> {
  return cacheAside<bigint>(
    balanceKey(address),
    async () =>
      publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "balanceOf",
        args: [address],
      }) as Promise<bigint>,
    BALANCE_TTL_S,
    BALANCE_JITTER_S
  );
}

/**
 * Invalidate balance cache for one or more addresses.
 * Call this from on-chain event handlers.
 */
export async function invalidateBalances(
  ...addresses: string[]
): Promise<void> {
  const keys = addresses.map(balanceKey);
  await invalidate(...keys);
}

/**
 * Register blockchain event listeners for balance invalidation.
 * Call once at worker startup. Returns unwatch fns for graceful shutdown.
 */
export function registerBalanceInvalidationListeners(
  publicClient: PublicClient
): Array<() => void> {
  const unwatchDeposited = publicClient.watchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Deposited",
    onLogs: async (logs) => {
      for (const log of logs) {
        await invalidateBalances(log.args.player as string);
      }
    },
    onError: (err) => console.error("[cache] Deposited watch error:", err),
  });

  const unwatchWithdrawn = publicClient.watchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Withdrawn",
    onLogs: async (logs) => {
      for (const log of logs) {
        await invalidateBalances(log.args.player as string);
      }
    },
    onError: (err) => console.error("[cache] Withdrawn watch error:", err),
  });

  const unwatchResolved = publicClient.watchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "DuelResolved",
    onLogs: async (logs) => {
      for (const log of logs) {
        await invalidateBalances(
          log.args.winner as string,
          log.args.loser as string
        );
      }
    },
    onError: (err) => console.error("[cache] DuelResolved watch error:", err),
  });

  return [unwatchDeposited, unwatchWithdrawn, unwatchResolved];
}
```

---

## config-cache.ts

Game config caching with stale-while-revalidate (viem stack).

```typescript
// apps/worker/src/domains/games/config-cache.ts
import type { PublicClient } from "viem";
import type { TierConfig } from "@cryptoduels/shared/src/types/game";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import {
  staleWhileRevalidate,
  invalidate,
} from "../../infrastructure/redis/cache-service";

const TIERS_KEY = "cryptoduels:config:tiers";
const FEES_KEY = "cryptoduels:config:fees";
const CONFIG_SOFT_TTL_MS = 30_000;  // trigger background refresh after 30s
const CONFIG_HARD_TTL_S = 300;      // Redis key expires after 5 min
const VAULT_ADDRESS = process.env.VAULT_ADDRESS as `0x${string}`;

/**
 * Get game tiers config. Returns stale data immediately, refreshes in background.
 */
export async function getCachedTiers(
  publicClient: PublicClient
): Promise<TierConfig[]> {
  return staleWhileRevalidate<TierConfig[]>(
    TIERS_KEY,
    async () =>
      publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "getTiers",
      }) as Promise<TierConfig[]>,
    CONFIG_SOFT_TTL_MS,
    CONFIG_HARD_TTL_S
  );
}

/**
 * Get fee basis points. Returns stale data immediately, refreshes in background.
 */
export async function getCachedFeeBps(
  publicClient: PublicClient
): Promise<number> {
  return staleWhileRevalidate<number>(
    FEES_KEY,
    async () =>
      publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "feeBps",
      }) as Promise<number>,
    CONFIG_SOFT_TTL_MS,
    CONFIG_HARD_TTL_S
  );
}

/**
 * Register listeners to invalidate config on contract events.
 * Call once at worker startup. Returns unwatch fns for graceful shutdown.
 */
export function registerConfigInvalidationListeners(
  publicClient: PublicClient
): Array<() => void> {
  const unwatchTier = publicClient.watchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "TierSet",
    onLogs: async () => {
      await invalidate(TIERS_KEY);
    },
    onError: (err) => console.error("[cache] TierSet watch error:", err),
  });

  const unwatchFee = publicClient.watchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "FeeBpsSet",
    onLogs: async () => {
      await invalidate(FEES_KEY);
    },
    onError: (err) => console.error("[cache] FeeBpsSet watch error:", err),
  });

  return [unwatchTier, unwatchFee];
}
```

> **Reliability note (2026)**: viem `watchContractEvent` may silently drop events under filter regeneration loops or WS death. Pair with the HTTP `getLogs` polling fallback documented in the `on-chain-event-listener` skill, and rely on cache TTL as the safety net for missed invalidations.
