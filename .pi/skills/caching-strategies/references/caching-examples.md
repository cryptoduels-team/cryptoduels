# Caching Examples — CryptoDuels (Worker + Frontend)

Full TypeScript implementations for both cache layers.

> **Leer antes de copiar**: los módulos de *balance* y *config* de este archivo son la **forma** del patrón, no código
> existente en el repo. Hoy no hay ninguna familia de cache de lectura en Redis: el keyspace es normativo
> (`docs/product/REDIS-KEYSPACE.md`) y `pnpm test:redis-keyspace` falla ante una familia sin fila. Si copias
> `cryptoduels:balance:` tal cual, el gate se pone rojo. El código real y verificado de conexión, pub/sub y
> auto-pipelining está en `apps/worker/src/infra/redis.ts`.

---

## Worker Layer

### redis-client.ts

```typescript
// forma correcta; el real está en apps/worker/src/infra/redis.ts
import { Redis } from "ioredis";

if (!process.env.REDIS_HOST) {
  throw new Error("REDIS_HOST environment variable is required");
}

export const redis = new Redis({
  family: 0,                    // MANDATORIO en Railway (red interna IPv6-only)
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  enableAutoPipelining: true,   // batch commands in same event loop tick
  commandTimeout: 3000,
  blockingTimeout: 30_000,      // > commandTimeout, o BLPOP/XREAD muere al vencer
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    if (times > 10) return null;
    return Math.min(times * 200, 5000);
  },
  reconnectOnError(err: Error) {
    return err.message.includes("READONLY");
  },
  // RESP3 es el wire default en ioredis v6; replyMapping:'legacy' mantiene las
  // replies con forma RESP2. protocol: 2 fuerza RESP2 completo.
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

### balance-cache.ts (NO implementado — forma del patrón)

> `cryptoduels:balance:` no está declarada en el keyspace. El balance real se lee con `useReadContract`
> (`functionName: 'balances'`, no `balanceOf`) y se refresca por `refetchInterval` + evento. Usá este archivo como
> plantilla sólo si el keyspace doc llega a declarar la familia.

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
      functionName: "balances",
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

### config-cache.ts (NO implementado — forma del patrón)

> La config real se lee en el frontend con `staleTime` de 5 min y se invalida con `TierUpdated`, que ya trae
> `feeBps` en el mismo evento (no existe `FeeBpsSet`). `TierSet`/`FeeBpsSet` no son eventos de este vault.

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
      address: VAULT_ADDRESS, abi: vaultAbi, eventName: "TierUpdated",
      onLogs: async () => { await invalidate(TIERS_KEY); await invalidate(FEES_KEY); },
      onError: (err) => console.error("[cache] TierUpdated watch error:", err),
    }),
  ];
}
```

---

### cache-broadcast.ts (Multi-instance)

```typescript
// El repo ya tiene esto: apps/worker/src/infra/redis-pubsub.ts
// Canales por jugador, no un canal único de invalidación:
//   worker:notify:{address}   — entrega dirigida
//   worker:broadcast          — coordinación entre instancias
import { redis } from "./redis-client";

const NOTIFY_PREFIX = "worker:notify:";

export const redisSub = redis.duplicate();

/** Suscriptor dedicado: un client en SUBSCRIBE no puede mandar comandos. */
export async function startSubscriber(deliver: (address: string, raw: string) => void): Promise<void> {
  await redisSub.psubscribe(`${NOTIFY_PREFIX}*`);
  redisSub.on("pmessage", (_pattern, channel, raw) => {
    deliver(channel.slice(NOTIFY_PREFIX.length), raw);
  });
}

export async function notifyPlayer(address: string, payload: unknown): Promise<void> {
  await redis.publish(`${NOTIFY_PREFIX}${address.toLowerCase()}`, JSON.stringify(payload));
}
```

**CSC no es una alternativa**: ioredis descarta los frames push que no sean pub/sub (`returnPush` en
`lib/DataHandler.ts`), así que no hay invalidación push del servidor. `redis.on('cache-change', ...)` no existe.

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
// apps/web/src/shared/lib/query-client.ts — real
import type { DefaultOptions } from '@tanstack/react-query';
import { QueryClient } from '@tanstack/react-query';

export const DEFAULT_QUERY_OPTIONS: DefaultOptions = {
  queries: {
    staleTime: 60_000,          // default del repo, no 0
    gcTime: 5 * 60_000,
    retry: 2,
    refetchOnWindowFocus: false,
  },
};

export function makeQueryClient({ defaultOptions }: { defaultOptions?: DefaultOptions } = {}) {
  return new QueryClient({ defaultOptions: defaultOptions ?? DEFAULT_QUERY_OPTIONS });
}

// Server: client nuevo por request. Browser: singleton.
let browserQueryClient: QueryClient | undefined;
export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
```

---

### query-keys.ts

```typescript
// apps/web/src/shared/lib/query-keys.ts — real (resumido)
export const queryKeys = {
  wallet: {
    all: ['wallet'] as const,
    balance: (address: string) => ['wallet', 'balance', address] as const,
    escrow: (address: string) => ['wallet', 'escrow', address] as const,
    allowance: (address: string) => ['wallet', 'allowance', address] as const,
  },
  config: {
    all: ['config'] as const,
    feeTiers: () => ['config', 'feeTiers'] as const,
    supportedGames: () => ['config', 'supportedGames'] as const,
  },
  // duels, transactions...
} as const;
```

> Estas keys son las tuyas, no las de wagmi. Para invalidar un `useReadContract` hay que usar
> `readContractQueryKey` de `wagmi/query` o un `predicate` (§2c del SKILL.md).

```typescript
// apps/web/src/shared/lib/query-options.ts — real
export const staleTimes = {
  balance: 5_000,
  inDuel: 5_000,
  rns: 24 * 60_000,
  config: 5 * 60_000,
  history: 60_000,
  transactions: 60_000,
} as const;
```

---

### use-balance-invalidation.ts

```typescript
// apps/web/src/wallet/lib/invalidate-contract.ts — real
export function invalidateContractRead(
  queryClient: QueryClient,
  params: Parameters<typeof readContractQueryKey>[0],
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: readContractQueryKey(params) });
}

// Uso: tras confirmar un depósito, reconciliar el read exacto
await invalidateContractRead(queryClient, {
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: 'balances',
  args: [player],
});
```

---

### use-player-balance.ts

```typescript
// apps/web/src/wallet/hooks/usePlayerBalance.ts — real (resumido)
export function usePlayerBalance(address: `0x${string}` | undefined) {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',       // no 'balanceOf'
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: {
      enabled: !!VAULT_ADDRESS && !!address,
      refetchInterval: 10_000,      // esto, no staleTime, es lo que mantiene el número vivo
    },
  });
}
```

No hay endpoint `/api/balance/:address` en este repo. El balance se lee de la cadena desde el cliente y llega al
worker sólo como evento (`BalanceChanged`) para empujar al WS.

---

> **Reliability note (2026)**: viem `watchContractEvent` / wagmi `useWatchContractEvent` may silently drop events on filter regeneration loops or WebSocket death. `refetchInterval` on the balance read and the `ws:*` TTLs are the safety nets for missed pushes. Never rely solely on event-driven invalidation for correctness.
