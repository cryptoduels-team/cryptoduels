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

> Verificado: 2026-10-20. ioredis v6.0.0 GA (2026-07-31) — RESP3 default, Node.js 20+ mínimo (CryptoDuels usa Node 20, aplica). ioredis v6.1.0-beta.1 (2026-10-12) — Smart Client Handoffs (SCH): atravesar maintenance planificada de Redis sin interrumpir servicio; RESP3 integer decode fixes (#2164): decodificación exacta hasta MAX_SAFE_INTEGER (crítico para USDC base units con `stringNumbers: true`). Stable latest sigue siendo v6.0.0 — no migrar a beta en prod. TanStack Query v5.103.1 (repo ^5.103.1, latest estable 5.104.1 — 5.104.0→5.104.1 patch release; Vite 8 build infra, sin cambios funcionales para CryptoDuels; métodos imperativos `queryClient.query()`/`infiniteQuery()`, queryOptions return types mejorados, structural sharing fix para plain objects con `constructor`). viem 2.56.7 (repo pin) → latest 2.57.0 — `createClientResolver` (lazy cache typed clients across chains), `waitForTransactionReceipt` concurrent timeout fix, viem/tempo Relay handler, add Kortana chain; core APIs intact, no breaking. Singleflight pattern confirmado. CSC (`CLIENT TRACKING`) soportado nativamente via RESP3 en ioredis v6 (sin necesidad de dos conexiones). Redis Streams como backplane multi-instancia confirmado en 2026. Redis 8.8/8.10 features: ARRAY, INCREX, compact hashes, SUNIONCARD/SDIFFCARD, stream reply caps. Redis 8.10.2: CVE #15673 (ACL bypass en transacciones, bajo impacto Railway sin ACLs), CVE #15722 (Cluster bus auth, sin impacto actual). Fuente latest: [npm dist-tags](https://registry.npmjs.org/-/package/@tanstack/react-query/dist-tags).

# Caching Strategies — CryptoDuels (Two-Layer)

CryptoDuels tiene **dos capas de cache independientes** que cooperan:

```
Browser                          Worker (Node.js)
─────────────────────────────   ────────────────────────────────────
TanStack Query (in-memory)       ioredis 6.x → Redis 7.x/8.x (Railway)
  ├─ balance (staleTime: 5s)       ├─ balance cache (TTL: 10s)
  ├─ inDuel (staleTime: 5s)        ├─ session (TTL: configurable)
  └─ RNS (staleTime: 24h)          ├─ idempotency keys (TTL: 7d)
                                    └─ nonce in-flight
                                    └─ CSC via RESP3 (CLIENT TRACKING)
```

On-chain events invalidan ambas capas: `viem watchContractEvent` en el worker borra Redis; `useWatchContractEvent` en el frontend invalida TanStack Query.

> Redis es también el store de mutex/locks (`concurrency-patterns`) y nonces SIWE (`siwe-authentication`). Esta skill cubre solo la **capa de cache** sobre la misma conexión ioredis.

> **ioredis vs node-redis (2026-08)**: CryptoDuels usa Node 20+, asi que ioredis v6.0.0 GA **sí aplica**. v6.0.0 cambia wire protocol a RESP3 default, añade soporte nativo CSC (`CLIENT TRACKING`), nuevos commands (himport, LMOVEM, SUNIONCARD, MAXCOUNT/MAXSIZE). Para mantener RESP2 legacy: `protocol: 2`. Recomendación: **usar RESP3 default** y aprovechar CSC nativo — elimina la necesidad de Pub/Sub manual para invalidación distribuida en escenarios de baja complejidad. node-redis ya no tiene ventaja exclusiva en CSC.

> Ronin stack rule: invalidación on-chain usa **viem `watchContractEvent`** (NO `contract.on(...)` de ethers.js). Ver skill `on-chain-event-listener`. Para client lifecycle multi-chain (si se agrega), usar viem 2.57.0+ `createClientResolver` para caching de typed clients.

---

## 1. Decision Tree — What to Cache

Lee esto antes de tocar cualquier código de cache.

| Data Type | Cache? | Layer | TTL | Invalidation Trigger |
|---|---|---|---|---|
| Player balance (USDC in vault) | YES | Redis + TQ | 10s / 5s | `Deposited`, `Withdrawn`, `DuelResolved` events |
| inDuel status | YES | TQ only | 5s | `DuelStarted`, `DuelResolved` events |
| Game config (tiers, fee bps) | YES | Redis | 5 min | `TierSet`, `FeeBpsSet` events |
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

> TanStack Query v5.103.1 (repo ^5.103.1, latest estable 5.104.1).

### 2b.5. TQ 5.103.0 — Métodos imperativos

Nuevo: `queryClient.query()` y `queryClient.infiniteQuery()` reemplazan a los deprecated `queryClient.fetchQuery()` / `queryClient.fetchInfiniteQuery()` ([#10658](https://github.com/TanStack/query/pull/10658)).

```typescript
// TQ 5.103.0+ — métodos imperativos (preferido sobre fetchQuery/fetchInfiniteQuery)
const data = await queryClient.query({
  queryKey: queryKeys.balance(address),
  queryFn: () => fetchBalanceFromWorkerAPI(address),
  staleTime: BALANCE_STALE_MS,
});

// Infinite query imperativo
const pages = await queryClient.infiniteQuery({
  queryKey: queryKeys.history(address),
  queryFn: ({ pageParam }) => fetchHistory(address, pageParam),
  initialPageParam: 0,
  getNextPageParam: (lastPage) => lastPage.nextCursor,
});
```

`queryClient.fetchQuery()` y `queryClient.fetchInfiniteQuery()` son **deprecated** desde 5.102.0 — seguirán funcionando pero marcan warnings. Migrar a `query()` / `infiniteQuery()` cuando se requiera fetching imperativo (server actions, RSC fetch, edge cases donde `useQuery` no aplica).

### 2b.6. TQ 5.103.0 — queryOptions return types mejorados

`queryOptions()` y `infiniteQueryOptions()` ahora tienen return types más precisos, facilitando el type inference cuando se comparten query keys entre hooks y fetchers imperativos ([#11224](https://github.com/TanStack/query/pull/11224)).

```typescript
// TQ 5.103.0+ — queryOptions con typing preciso para compartir entre useQuery y queryClient.query
export const balanceOptions = (address: string) => queryOptions({
  queryKey: queryKeys.balance(address),
  queryFn: () => fetchBalanceFromWorkerAPI(address),
  staleTime: BALANCE_STALE_MS,
});

// useQuery infiere automáticamente de queryOptions
useQuery(balanceOptions(address));

// queryClient.query infiere el tipo (preferido en 5.103.0+)
const data = await queryClient.query(balanceOptions(address));
```

### 2b.7. TQ 5.103.1 — Structural sharing fix

Structural sharing ahora maneja correctamente plain objects con propiedad `constructor` como dato, previniendo hash collisions entre objetos de igual estructura pero distinto prototype ([#11512](https://github.com/TanStack/query/pull/11512)). CryptoDuels usa plain objects desde viem/abi decodings — este fix previene falsos negativos de igualdad estructural que podrían causar refetch innecesarios.

### 2b.8. TQ 5.103.1 — Preserve `null` en streamedQuery reducers

Custom `streamedQuery` reducers ahora preservan `null` en vez de reemplazarlo con `initialValue` ([#11510](https://github.com/TanStack/query/pull/11510)). Si CryptoDuels usa `streamedQuery` (actualmente no), este fix evita comportamiento incorrecto.

### 2b.11. TQ 5.104.0 — Build con Vite 8

Vite 8 como build toolchain en el monorepo de TanStack Query ([#11650](https://github.com/TanStack/query/pull/11650)). Cambio de infraestructura/ build, no hay cambios de API funcional. CryptoDuels usa Next.js 16.3.x (no Vite) — no requiere acción. Solo se menciona por completitud de versión.

### 2b.12. TQ 5.103.2 — Patch release

Releases de mantenimiento sin cambios API visibles en el changelog público. CryptoDuels ya en ^5.103.1, sin necesidad de upgrade forzado. Solo actualizar `pnpm update` cuando se haga upgrade global de dependencias.

### 2b.9. TQ 5.102.0 — Breaking changes (no aplican a CryptoDuels)

- `experimental_beforeQuery` / `experimental_afterQuery` **removidos** ([#11233](https://github.com/TanStack/query/pull/11233)).
- Propiedad `promise` removida de query results ([#11221](https://github.com/TanStack/query/pull/11221)).

**Verificación**: CryptoDuels **no usa** ninguna de estas APIs. No requiere acción.

### 2b.10. TQ 5.103.0 — FocusManager / OnlineManager / TimeoutManager exports

Types `FocusManager`, `OnlineManager`, `TimeoutManager` ahora exportados directamente desde `@tanstack/react-query` ([#11438](https://github.com/TanStack/query/pull/11438)). Útil si se customiza el behavior de focus/online detection en el QueryClient setup.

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

> viem 2.57.0 fix: `waitForTransactionReceipt` ahora respeta sus propios timeout/confirmations/pollingInterval/retryCount por llamada concurrente en vez de heredar las opciones de la primera llamada ([#5142](https://github.com/wevm/viem/pull/5142)). CryptoDuels ya usa singleflight para evitar concurrent calls al mismo balance, pero si se usa `waitForTransactionReceipt` concurrente (ej: esperar confirmación de tx del operator wallet en paralelo), este fix evita que un timeout corto en una llamada afecte a todas las demás.

> viem 2.57.0 `createClientResolver`: resuelve lazy y cachea typed clients entre chains configuradas via transport map o callback ([#5138](https://github.com/wevm/viem/pull/5138)). CryptoDuels opera solo en Ronin (una chain), asi que esta feature no es relevante directamente. Útil si se agrega multi-chain en el futuro (ej: cross-chain duels, bridges). Permite crear un solo resolver que gestiona la lifecycle de clients viem sin crear instancias duplicadas.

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

**ioredis v6.0.0+ (RESP3 default)** soporta CSC nativamente sin necesidad de dos conexiones. Se activa con:

```typescript
// Conectarse con RESP3 (default en ioredis v6) — CSC nativo
const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  protocol: 3, // RESP3 (default en v6) — habilita CSC, MAP, SET, bool, double
});

// Una vez conectado, emitir CLIENT TRACKING:
await redis.sendCommand(new redis.Command('client', ['TRACKING', 'ON'], null, null));
redis.on('cache-change', (keys: string[]) => {
  // Invalidación push del servidor — no se necesita Pub/Sub manual
  for (const key of keys) {
    redis.del(key).catch(() => {}); // silent fail — TTL es safety net
  }
});
```

**Beneficio para CryptoDuels**: con CSC nativo, la invalidación de balance/cache es **push-based** — el servidor Redis notifica cuando una key expira o cambia. Esto elimina la necesidad del Pub/Sub manual (sección 8) en configuraciones de una sola instancia, y lo reduce a solo broadcast cross-worker en multi-instancia.

**Desventaja**: requiere Redis 7+ (Railway soporta Redis 7.x y 8.x). Si se baja a Redis 6, volver a RESP2 + Pub/Sub broadcast.

> Para mantener RESP2 (legacy compatibilidad): `protocol: 2`. Esto deshabilita CSC pero mantiene wire protocol RESP2 estable. Útil si Railway cambia a Redis 6 por alguna razón.

> **ioredis Cluster (v6.0.0)**: Topología de Cluster mejorada con auto-refresh de slots, `MOVED` redirect fix (sin Array.prototype pollution, PR #2151), y recreación automática de conexiones estancadas por MOVED circular (PR #2135). Útil si CryptoDuels escala a Redis Cluster multi-nodo en Railway.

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

## 10. ioredis v6.0.0+ — Nuevos Commands

ioredis v6.0.0 mapea nuevos commands de Redis 8.x. CryptoDuels puede usarlos directamente — ioredis los expone como métodos en el cliente.

| Command | ioredis method | Uso en CryptoDuels | Fuente |
|---|---|---|---|
| `HIMPORT` | `redis.himport(key, map)` | Bulk insert de hash entries — ideal para batch de session data | [#2159](https://github.com/redis/ioredis/pull/2159) |
| `LMOVEM/BLMOVEM` | `redis.lmove(src, dst, whereFrom, whereTo)` | Transferir items entre lists — útil en saga queue patterns | [#2143](https://github.com/redis/ioredis/pull/2143) |
| `SUNIONCARD` | `redis.sunioncard(...keys)` | Cardinalidad de union de sets — leaderboard rank estimation | [#2143](https://github.com/redis/ioredis/pull/2144) |
| `SDIFFCARD` | `redis.sdiffcard(...keys)` | Cardinalidad de diff — unique player set per tier | [#2143](https://github.com/redis/ioredis/pull/2144) |
| `MAXCOUNT/MAXSIZE` | `xread({keys: [...], counts: [...]})` | Limit stream reads — usar en event replay para no over-fetch | [#2142](https://github.com/redis/ioredis/pull/2142) |
| `INCREX` | `redis.increx(key, increment)` | Rate limiter con un solo comando — reemplaza Lua scripts para rate limiting simple | [#2115](https://github.com/redis/ioredis/pull/2115) |

Ejemplo: rate limiting con INCREX (reemplaza Lua script de sliding window):

```typescript
// Rate limiting por IP para API endpoint — un solo comando
const windowMs = 60_000; // 1 minuto
const maxRequests = 100;
const key = `cryptoduels:rate:api:${ip}`;

// INCREX: incrementa y devuelve el nuevo valor. NO TTL built-in.
// Combinar con TTL manual para sliding window:
const current = await redis.increx(key, 1);
if (current === 1) {
  await redis.expire(key, Math.ceil(windowMs / 1000)); // primer request → set TTL
}
if (current > maxRequests) {
  throw new Error("Rate limit exceeded");
}
```

---

## 10.5. ioredis v6.1.0-beta.1 — Smart Client Handoffs (SCH) + RESP3 Fixes

> **Estado**: beta (2026-10-12). Stable latest sigue siendo v6.0.0 (2026-07-31). **No migrar a beta en prod** — documentar para planificación futura.

**Smart Client Handoffs (SCH)** — [ioredis #SCH](https://github.com/redis/ioredis/releases/tag/v6.1.0-beta.1):

SCH permite al cliente ioredis atravesar maintenance planificada de Redis (failover, upgrade, reconfiguración) sin interrumpir servicio. El cliente recibe una notificación del servidor, re-conecta automáticamente al nuevo endpoint, y re-hydrates el estado (subscriptions, pub/sub, CSC) sin pérdida de mensajes ni timeouts visibles.

**Impacto para CryptoDuels**: si Railway implementa maintenance planificada en el Redis provisioned (failover, upgrade de versión), ioredis v6.1.0+ SCH maneja esto transparentemente — sin `ECONNRESET` en el worker, sin pérdida de duels activos, sin manual reconnect.

```typescript
// v6.1.0+ SCH — transparente, sin config extra:
// El cliente se reconecta automáticamente durante maintenance planificada
const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  // SCH se activa automáticamente en v6.1.0+ con RESP3
  protocol: 3,
});
```

**RESP3 integer decode fix** — [PR #2164](https://github.com/redis/ioredis/pull/2164):

ioredis v6.1.0-beta.1 corrige la decodificación de enteros RESP3 para ser exacta hasta `MAX_SAFE_INTEGER` (2^53 - 1). Critico para CryptoDuels: `stringNumbers: true` con balance USDC en base units (wei) puede alcanzar valores cercanos a MAX_SAFE_INTEGER. Sin este fix, valores grandes se truncaban.

```
Antes (v6.0.0):  9007199254740991n → 9007199254740990  (pérdida de precisión)
Después (v6.1b): 9007199254740991n → 9007199254740991  (exacto)
```

---

## 10.6. Redis 8.10.2 — CVEs (bajo impacto para CryptoDuels)

| CVE | Descripción | Impacto CryptoDuels | Mitigación |
|---|---|---|---|
| **#15673** | ACL permissions bypass en transacciones | **Bajo** — Railway no expone ACLs a usuarios, solo el admin del provisioned Redis tiene ACL |
| **#15722** | Cluster bus protocol sin auth propio | **Sin impacto** — CryptoDuels no usa Redis Cluster (single-node en Railway) |

Fuente: [Redis 8.10.2 release](https://github.com/redis/redis/releases/tag/8.10.2)

---

## 11. Key Naming Convention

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

## 12. BigInt Serialization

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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/13-observability-metricas-de-cache.md`](references/13-observability-metricas-de-cache.md): 13. Observability — Métricas de Cache, 14. Anti-Patterns, 15. Reference Map.
