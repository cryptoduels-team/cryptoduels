---
name: caching-strategies
description: >-
  Caching strategies for CryptoDuels — two-layer architecture:
  frontend TanStack Query (on-chain reads, RNS) and worker ioredis/Redis (player
  session, idempotency, balance cache). Cache-aside, TTL strategies, event-driven
  invalidation (blockchain events → cache clear), cache stampede prevention
  (singleflight), stale-while-revalidate, Redis Pub/Sub multi-instance broadcast,
  and decision tree for what to cache vs query on-chain.
  Triggers on cache, Redis, TTL, ioredis, cache-aside, invalidation, stale,
  pipeline, player balance, game config, cache stampede, TanStack Query, staleTime.
trigger: "cuando se implementa caching o se optimizan queries repetitivas"
scope: fullstack
auto_invoke:
  - "Implementing Redis caching for the worker"
  - "Caching player balances or game configurations"
  - "Setting up cache invalidation strategies"
  - "Optimizing repeated RPC queries with caching"
  - "Configuring TanStack Query staleTime for on-chain data"
  - "Setting up useWatchContractEvent for balance invalidation"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*cache*"
    - "**/*redis*"
    - "**/config/**"
    - "**/hooks/use*Query*"
    - "**/hooks/use*Balance*"
  bashPattern:
    - "redis"
    - "ioredis"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/caching-examples.md` — load only when needing concrete ioredis or TanStack Query caching code
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-08-04. ioredis v5.11.1 estable (última v5 estable; v6.0.0 release 2026-07-31 con breaking — RESP3 default, Node.js20+ mínimo, no aplica). TanStack Query v5.101.4 (última estable). viem 2.55.10 (latest stable v2). Singleflight pattern confirmado. CSC (`CLIENT TRACKING`) requiere dos conexiones en ioredis (sin soporte nativo vs node-redis RESP3). Redis Streams como backplane multi-instancia confirmado en 2026.

# Caching Strategies — CryptoDuels (Two-Layer)

CryptoDuels tiene **dos capas de cache independientes** que cooperan:

```
Browser                          Worker (Node.js)
──────────────────────────────   ────────────────────────────────────
TanStack Query (in-memory)       ioredis → Redis 7.x (Railway)
  ├─ balance (staleTime: 5s)       ├─ balance cache (TTL: 10s)
  ├─ inDuel (staleTime: 5s)        ├─ session (TTL: configurable)
  └─ RNS (staleTime: 24h)          ├─ idempotency keys (TTL: 7d)
                                   └─ nonce in-flight
```

On-chain events invalidan ambas capas: `viem watchContractEvent` en el worker borra Redis; `useWatchContractEvent` en el frontend invalida TanStack Query.

> Redis es también el store de mutex/locks (`concurrency-patterns`) y nonces SIWE (`siwe-authentication`). Esta skill cubre solo la **capa de cache** sobre la misma conexión ioredis.

> **ioredis vs node-redis (2026-08)**: ioredis v5.11.1 estable en Railway (latest v5; Cluster topology mejorado v5.10+, memoria optimizada v5.11.x, RESP2 stable). node-redis es el recomendado para proyectos nuevos (RESP3, CSC nativa). ioredis v6.0.0 (2026-07-31) añade RESP3 default pero requiere Node.js20+ y es breaking — no aplica a CryptoDuels. Usar ioredis as-is.

> Ronin stack rule: invalidación on-chain usa **viem `watchContractEvent`** (NO `contract.on(...)` de ethers.js). Ver skill `on-chain-event-listener`.

---

## 1. Decision Tree — What to Cache

Lee esto antes de tocar cualquier código de cache.

| Data Type | Cache? | Layer | TTL | Invalidation Trigger |
|---|---|---|---|---|
| Player balance (USDC in vault) | YES | Redis + TQ | 10s / 5s | `Deposited`, `Withdrawn`, `DuelResolved` events |
| inDuel status | YES | TQ only | 5s | `DuelStarted`, `DuelResolved` events |
| Game config (tiers, fee bps) | YES | Redis | 5 min | `TierSet`, `FeeBpsSet` events (viem 2.55+ event decoding mejorado para OP Stack events) |
| RNS resolution (`0x → .ron`) | YES | TQ only | 24h | Manual (changes rarely) |
| VRF fee estimate | YES | Redis | 60s | None — short TTL is enough |
| Contract addresses | YES | Redis | Infinite | Manual restart only |
| Duel state (active duels) | NO | — | — | Live state en worker memory |
| Matchmaking queue | N/A | — | — | Redis ES la source of truth |
| SIWE nonces | N/A | — | — | Ver `siwe-authentication` |
| Mutex/locks | N/A | — | — | Ver `concurrency-patterns` |
| Idempotency keys | N/A | — | — | Ver `idempotency-patterns` (TTL: 7d) |

**Regla fundamental**: cache lo que se lee frecuentemente y escribe la blockchain (no el worker). NUNCA servir balance cacheado como fuente de verdad para decisiones financieras on-chain — solo para UI display.

---

## 2. Layer A — Frontend: TanStack Query

### 2a. Configuración global (QueryClient)

```typescript
// apps/web/src/lib/query-client.ts
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,           // per-query override is canonical
      gcTime: 1000 * 60 * 5, // 5 min — inactive queries evicted from memory
      retry: 2,
      refetchOnWindowFocus: false, // on-chain data; window focus no es trigger útil
    },
  },
});
```

**staleTime vs gcTime** — distinción crítica:
- `staleTime`: cuánto tiempo el dato es "fresco" (sin background refetch). Default `0` = stale inmediato.
- `gcTime`: cuánto tiempo permanece en memoria tras quedar sin observers. Default 5 min.

### 2b. Query keys y staleTime por dominio

```typescript
// Query keys centralizados — evita typos y facilita invalidación selectiva
export const queryKeys = {
  balance: (address: string) => ["balance", address.toLowerCase()] as const,
  inDuel:  (address: string) => ["inDuel",  address.toLowerCase()] as const,
  rns:     (address: string) => ["rns",     address.toLowerCase()] as const,
  tiers:   ()                => ["tiers"]                          as const,
};

// staleTime por tipo de dato
const BALANCE_STALE_MS = 5_000;    // 5s — L2 Ronin block ~3s, corto pero no 0
const IN_DUEL_STALE_MS = 5_000;    // ídem — estado cambia en cada resolución
const RNS_STALE_MS     = 86_400_000; // 24h — RNS changes son infrecuentes

// Hook ejemplo:
export function usePlayerBalance(address: `0x${string}`) {
  return useQuery({
    queryKey: queryKeys.balance(address),
    queryFn:  () => fetchBalanceFromWorkerAPI(address),
    staleTime: BALANCE_STALE_MS,
    enabled:  !!address,
  });
}
```

> TanStack Query v5.101.4 (immutable release — eslint-plugin-query fix, zero breaking changes). Inmunización — query data protection from mutations (data can be marked read-only, so mutations don't invalidate). Mejores paginaciones automáticas. CryptoDuels usa TQ para on-chain reads donde las mutations on-chain (Deposited/Withdrawn/DuelResolved) ya disparan invalidación explícita via `useWatchContractEvent` — la inmunización es defense-in-depth adicional.

Cross-ref: `frontend-web3` §5 para balance fetching pattern. `rns-integration` para resolución RNS.

### 2c. Event-driven invalidation (frontend)

```typescript
// apps/web/src/domains/wallet/hooks/useBalanceInvalidation.ts
import { useWatchContractEvent } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import { queryKeys } from "@/lib/query-keys";

export function useBalanceInvalidation(address: `0x${string}`) {
  const queryClient = useQueryClient();

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Deposited",
    onLogs: (logs) => {
      for (const log of logs) {
        const player = log.args.player as `0x${string}`;
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(player) });
      }
    },
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "DuelResolved",
    onLogs: (logs) => {
      for (const log of logs) {
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(log.args.winner as `0x${string}`) });
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(log.args.loser  as `0x${string}`) });
        queryClient.invalidateQueries({ queryKey: queryKeys.inDuel(log.args.winner  as `0x${string}`) });
        queryClient.invalidateQueries({ queryKey: queryKeys.inDuel(log.args.loser   as `0x${string}`) });
      }
    },
  });
}
```

`invalidateQueries` marca el dato como stale y dispara un background refetch si hay observers activos. No fuerza refetch si no hay componentes montados.

---

## 3. Layer B — Worker: Cache-Aside con ioredis

El patrón principal para el worker. La app controla todos los reads y writes de cache.

```typescript
async function getPlayerBalance(address: string): Promise<bigint> {
  const key = `cryptoduels:balance:${address.toLowerCase()}`;
  const cached = await redis.get(key);
  if (cached !== null) return BigInt(cached);  // cache hit

  const balance = await vault.getBalance(address);  // fetch on-chain
  await redis.set(key, balance.toString(), "EX", 10 + Math.floor(Math.random() * 3));
  return balance;
}
```

**Fallback garantizado**: si Redis no está disponible, capturar el error y consultar on-chain directamente. Performance degrada, correctness no.

### 3a. Write-through vs cache-aside

**Veredicto CryptoDuels**: solo cache-aside. La blockchain es la write layer para balances y config; el worker solo lee. Write-through no aplica.

---

## 4. TTL Strategy (Worker/Redis)

| Data | TTL | Razonamiento |
|---|---|---|
| Player balance | 10s + jitter 0–3s | Safety net si se pierde invalidación on-chain |
| Game config (tiers) | 5 min (300s) | Solo cambia por governance txs |
| VRF fee estimate | 60s | Llamada on-chain; rara vez cambia |
| Contract addresses | Sin TTL (persist) | Inmutable tras deploy |
| Idempotency keys | 7d | Cross-ref `idempotency-patterns` |

**Jitter para evitar expiry sincronizado** (crítico con múltiples workers):
```typescript
const TTL_BASE = 10;
const jitter = Math.floor(Math.random() * 3); // 0–2s
await redis.set(key, value, "EX", TTL_BASE + jitter);
```

---

## 5. Event-Driven Invalidation (Worker)

```typescript
// En el event listener on-chain (skill on-chain-event-listener)
publicClient.watchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "Deposited",
  onLogs: async (logs) => {
    const keys = logs.map((l) => `cryptoduels:balance:${(l.args.player as string).toLowerCase()}`);
    if (keys.length > 0) await redis.del(...keys);
  },
  onError: (err) => console.error("[cache] Deposited watch error:", err),
});
```

Pattern: `on-chain event → redis.del(key)`. En el próximo read, cache-aside repopula desde chain.

### Reliability gotchas (Ronin + viem)

1. **Filter regeneration loop** — `watchContractEvent` puede fallar silenciosamente con `InvalidInputRpcError`, dropping events.
2. **WebSocket silent death** — Ronin WS puede morir sin `error`. Usar HTTP `getLogs` polling como fallback (ver `on-chain-event-listener`).
3. **Late events** — `Deposited` puede llegar minutos después del tx. Cache TTL (10s) asegura eventual freshness aunque se pierda la invalidación.
4. **Re-orgs en Ronin** son raros pero posibles — `redis.del` de key inexistente es no-op, reenvíos son seguros.

**Defense in depth**: TTL + event invalidation. No depender SOLO de event-driven para correctness — TTL es el safety net.

---

## 6. Cache Stampede Prevention (Singleflight)

**Problema**: 100 clientes WS piden el balance de un mismo jugador simultáneamente. Cache expira → 100 llamadas RPC paralelas a Ronin (límite: ~100 req/s).

**Solución**: singleflight in-process — el primer request hace el fetch, todos los demás comparten el mismo Promise.

```typescript
class Singleflight {
  private inflight = new Map<string, Promise<unknown>>();

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
}

export const singleflight = new Singleflight();

async function getPlayerBalance(address: string): Promise<bigint> {
  const key = `cryptoduels:balance:${address.toLowerCase()}`;
  const cached = await redis.get(key);
  if (cached !== null) return BigInt(cached);

  return singleflight.do(key, async () => {
    const rechecked = await redis.get(key); // double-check dentro del singleflight
    if (rechecked !== null) return BigInt(rechecked);
    const balance = await vault.getBalance(address);
    await redis.set(key, balance.toString(), "EX", 10 + Math.floor(Math.random() * 3));
    return balance;
  });
}
```

Singleflight es **in-process only** — protege contra stampedes dentro de una instancia. Para multi-instancia, añadir Redis `SET NX` distributed lock.

Cross-ref: `concurrency-patterns` §17c para debounce de operaciones similares.

---

## 7. Stale-While-Revalidate (Game Config)

Devuelve valor stale inmediatamente, refresca en background. Ideal para game config (no necesita frescura milisegundo a milisegundo).

Implementación completa en `references/caching-examples.md`. Parámetros para CryptoDuels:

```typescript
// Game config — softTtl: 30s, hardTtl: 5 min
await staleWhileRevalidate("cryptoduels:config:tiers", fetchTiersOnChain, 30_000, 300);

// Player balance — NO usar SWR; usar cache-aside + event invalidation
```

### 7a. XFetch — Recomputo Probabilístico (alternativa avanzada)

Para tráfico bursty y fetches costosos (200ms+), XFetch decide probabilísticamente si refrescar antes de la expiración. Ver implementación en `references/caching-examples.md`.

- **SWR**: simple, refresh basado en edad fija → usar para game config.
- **XFetch**: tráfico bursty, fetch muy costoso → considerar para leaderboards post-MVP.
- **Player balance**: NI SWR NI XFetch — usar cache-aside + event invalidation.

---

## 8. Multi-Instance: Redis Pub/Sub Broadcast

Con múltiples instancias del worker, una invalidación en la instancia A NO borra el cache de la instancia B. Solución: Redis Pub/Sub como backplane.

```typescript
// Publisher (en el event handler de cada instancia)
async function invalidateAndBroadcast(key: string): Promise<void> {
  await redis.del(key);
  await redisPub.publish("cryptoduels:cache:invalidate", key);
}

// Subscriber (startup de cada instancia)
const redisSub = redis.duplicate();
await redisSub.subscribe("cryptoduels:cache:invalidate");
redisSub.on("message", (_channel, key) => {
  redis.del(key).catch((err) => console.error("[cache] broadcast del failed:", err));
});
```

**Cuándo aplicar**: Railway escala a 1 instancia por defecto. Implementar solo si el worker escala horizontalmente. La instancia que publica también recibe el mensaje — `redis.del` de key inexistente es no-op, seguro.

### Redis CSC (`CLIENT TRACKING`) — Nota avanzada

Redis 7+ (y 6.x+) soporta client-side caching con `CLIENT TRACKING ON`. ioredis no tiene soporte nativo (a diferencia de node-redis con RESP3). Se puede implementar manualmente con dos conexiones + `__redis__:invalidate` Pub/Sub, pero añade complejidad. **No recomendado para CryptoDuels en la fase actual** — TTL + Pub/Sub broadcast es suficiente para el caso de uso.

> **ioredis Cluster (v5.10+)**: Topología de Cluster mejorada con auto-refresh de slots, mejor manejo de `MOVED`/`ASK` redirects. Útil si CryptoDuels escala a Redis Cluster multi-nodo en Railway.

---

## 9. ioredis Connection Pattern

```typescript
import Redis from "ioredis";

export const redis = new Redis({
  host: process.env.REDIS_HOST ?? "localhost",
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  enableAutoPipelining: true,   // auto-batch en mismo event loop tick
  commandTimeout: 3000,         // 3s — evita hangs en cascada
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 10) return null;
    return Math.min(times * 50, 2000);
  },
  reconnectOnError(err) {
    return err.message.includes("READONLY") ? 2 : false;
  },
});
```

`enableAutoPipelining: true` es la optimización más sencilla: todas las llamadas en el mismo tick se envían en un único round trip, reduciendo consumo de quota RPC de Ronin.

---

## 10. Key Naming Convention

Pattern: `cryptoduels:{scope}:{identifier}`

| Key | Dato |
|---|---|
| `cryptoduels:balance:{address}` | USDC balance en vault (wei string) |
| `cryptoduels:config:tiers` | JSON array de tier configs |
| `cryptoduels:config:fees` | Fee bps mapping |
| `cryptoduels:vrf:fee` | VRF fee estimate (wei string) |
| `cryptoduels:contract:vault` | Dirección del vault |
| `cryptoduels:contract:usdc` | Dirección de USDC |

**Reglas**: lowercase en addresses (`address.toLowerCase()`). Nunca embeber secrets en keys.

---

## 11. BigInt Serialization

`JSON.stringify` lanza en `BigInt`. Usar replacer/reviver en toda serialización JSON.

```typescript
export const bigIntReplacer = (_k: string, v: unknown) =>
  typeof v === "bigint" ? `${v.toString()}n` : v;

export const bigIntReviver = (_k: string, v: unknown) =>
  typeof v === "string" && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v;

// Scalar bigint (balance): store .toString(), restore BigInt(cached)
// Objeto con bigint: JSON.stringify(obj, bigIntReplacer) / JSON.parse(raw, bigIntReviver)
```

---

## 12. Observability — Métricas de Cache

```typescript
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
```

**Regla 2026**: `coalesceRate > 10%` sostenido → TTL muy corto para el tráfico → subir TTL o migrar a XFetch. Exportar al stack `observability-sli-slo`.

---

## 13. Anti-Patterns

| Anti-Pattern | Problema | Fix |
|---|---|---|
| Cachear duel state en Redis | Worker-owned, no blockchain-owned | Worker memory only |
| Keys sin TTL | Memory leak, stale forever | TTL o delete explícito en cada key |
| TTL sin jitter (multi-worker) | Expiry sincronizado → stampede | `Math.random() * N` en TTL |
| Address con mayúsculas en key | Colisión `0xAbc` vs `0xabc` | Siempre `toLowerCase()` |
| Servir balance cacheado para withdrawal | Balance incorrecto durante tx | Invalidar en evento `Withdrawn` |
| BigInt sin replacer | `JSON.stringify` lanza TypeError | Usar `bigIntReplacer` o `.toString()` |
| Redis errors silenciados | Fallback nunca logeado | Log + fallback to on-chain |
| `redis.get` sin null check | `null` tratado como "0" | `if (cached !== null)` siempre |
| `redis.del` en loop apretado | N round trips para N addresses | `redis.del(...keys)` o pipeline |
| Sin singleflight en keys con alto tráfico | Stampede en cache miss bajo carga | Wrap con `singleflight.do()` |
| staleTime: 0 para RNS en TQ | Refetch en cada mount → 100 req/s Ronin | `staleTime: 24h` para RNS |

---

## 14. Reference Map

| Tema | Skill / File |
|---|---|
| Redis mutex / distributed locks | `concurrency-patterns` |
| SIWE nonce storage | `siwe-authentication` |
| Blockchain event listener (invalidation trigger) | `on-chain-event-listener` |
| Idempotency keys (TTL 7d, dedup pattern) | `idempotency-patterns` |
| TanStack Query patterns avanzados | `tanstack-query` |
| Frontend balance + wallet hooks | `frontend-web3` §5 |
| RNS resolution caching | `rns-integration` |
| Operator wallet balance monitoring | `operator-wallet-management` |
| Observability / SLI-SLO | `observability-sli-slo` |
| Código completo (ioredis + TQ) | `references/caching-examples.md` |
