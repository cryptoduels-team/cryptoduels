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
> - `references/caching-examples.md` — load only when needing concrete ioredis / Worker caching code
> - `references/caching-examples-frontend.md` — load only when needing TanStack Query / frontend caching code
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. ioredis v5.x (Railway puede seguir en Redis 7.x; Redis 8.8 GA mayo 2026). viem 2.49.0. TanStack Query v5.100.14. Singleflight confirmado vigente (benchmark Node.js 22: 1 DB query vs ~200 naive). CSC (`CLIENT TRACKING`) requiere dos conexiones en ioredis (sin soporte nativo vs node-redis). Redis Streams como backplane multi-instancia confirmado en 2026. **Railway IPv6**: ioredis requiere `family: 0` (dual-stack) — con `family: 4` (default) falla silenciosamente (`ECONNREFUSED` o `ENOTFOUND`). El worker real ya lo tiene. **ioredis status (2026)**: en mantenimiento/deprecación — Redis Inc. recomienda node-redis para proyectos nuevos. Migración fuera de scope para CryptoDuels. **Redis 8.4+**: `MSETEX` — set atómico multi-key con TTL unificado (ya no necesita Lua). **Redis 8.6**: políticas `volatile-lrm`/`allkeys-lrm`, comando `HOTKEYS`.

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

> **ioredis vs node-redis (2026)**: ioredis 5.x es estable en Railway pero está en modo mantenimiento/deprecación. Redis Inc. recomienda oficialmente node-redis para proyectos nuevos (RESP3, CSC nativa, soporte Redis 8+, TypeScript first-class). Migración fuera de scope para CryptoDuels — usar ioredis as-is hasta decisión explícita.

> Ronin stack rule: invalidación on-chain usa **viem `watchContractEvent`** (NO `contract.on(...)` de ethers.js). Ver skill `on-chain-event-listener`.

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

> **Wagmi first**: datos on-chain (balance USDC en vault, allowance, escrow) → `useReadContract` de Wagmi. TanStack Query directo solo para datos de API propia/worker. Ver `tanstack-query` skill para patrones de setup, queryOptions y mutations.

### 2a. Configuración global (QueryClient)

```typescript
// apps/web/src/lib/query-client.ts  ← ya implementado en el proyecto
// staleTime global: 60_000 (1 min) — sobrescribir por query para balance/inDuel
// gcTime: 5 * 60_000 (5 min) — queries inactivas se evictan de memoria
// refetchOnWindowFocus: false — datos on-chain, focus no es trigger útil
```

**staleTime vs gcTime** — distinción crítica:
- `staleTime`: cuánto tiempo el dato es "fresco" (sin background refetch). Default global: 60s.
- `gcTime`: cuánto tiempo permanece en memoria tras quedar sin observers. Default 5 min.
- `staleTime: 'static'` (v5): el dato nunca se considera stale — ni por invalidación manual. Usar para datos inmutables en runtime (contract addresses, chain ID).

### 2b. staleTime por dominio

| Dato | staleTime | Nota |
|---|---|---|
| Balance USDC en vault | `5_000` | Ronin block ~3s; 5s es suficiente para UI |
| inDuel status | `5_000` | Cambia en cada resolución |
| RNS resolution | `86_400_000` | 24h — cambios infrecuentes |
| Game config (tiers) | `60_000` | Solo cambia por governance txs |
| Contract addresses | `'static'` | Inmutables en runtime — nunca refetch |

Cross-ref: `frontend-web3` §5 para balance fetching pattern. `rns-integration` para resolución RNS. `tanstack-query` para queryOptions factory y patrones de invalidación.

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

**`refetchType`** — controla qué se refetcha tras invalidar:
- `'active'` (default): solo queries con observers activos. Óptimo para eventos on-chain.
- `'none'`: solo marca stale, sin refetch inmediato — útil en `onMutate` antes de un optimistic update.

El proyecto usa predicados Wagmi (ver `usePlayerBalance.ts`) — cross-ref `tanstack-query` §invalidación con predicates para Wagmi internal query keys.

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

**`MSETEX` (Redis 8.4+)** — set atómico multi-key con TTL unificado. Antes requería Lua; ahora es un solo comando. Útil para invalidar y repoblar un grupo de keys relacionadas (p.ej. `balance` + `inDuel` de un jugador) en una única operación atómica:
```typescript
// Redis 8.4+ only. No disponible en Railway Redis 7.x.
// Verificar versión antes de usar: await redis.info("server")
await redis.msetex(TTL_S, "cryptoduels:balance:0xabc", val1, "cryptoduels:config:tiers", val2);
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

Singleflight es **in-process only** — protege contra stampedes dentro de una instancia.

**Multi-instancia — Redis distributed lock** (cuando el worker escala horizontalmente):

```typescript
async function acquireRegenLock(key: string, ttlS = 5): Promise<string | null> {
  const token = crypto.randomUUID();
  const result = await redis.set(`regen:${key}`, token, "EX", ttlS, "NX");
  return result === "OK" ? token : null; // null = otro proceso ya regenera
}

// Lua: safe release (solo borra si es nuestro token)
const RELEASE_LOCK = `if redis.call("get",KEYS[1])==ARGV[1] then return redis.call("del",KEYS[1]) else return 0 end`;

async function releaseRegenLock(key: string, token: string): Promise<void> {
  await redis.eval(RELEASE_LOCK, 1, `regen:${key}`, token);
}
```

**Estrategia**: si no se obtiene el lock, esperar brevemente y re-leer el cache (el ganador habrá repopulado). El TTL del lock = tiempo máximo de regeneración × 1.5 (safety net ante crash del holder).

Cross-ref: `concurrency-patterns` para mutex de operaciones de usuario. `redis-patterns` §9 para conexión base.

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

---

## 9. ioredis Connection Pattern

Patrón de conexión detallado en `redis-patterns` §9. Para cache-layer, reusar el mismo singleton `getRedisClient()` del worker.

**Gotchas relevantes para la capa de cache:**
- `family: 0` **obligatorio en Railway** — red interna IPv6; con `family: 4` (default) falla con `ECONNREFUSED` o `ENOTFOUND`. Ya presente en `apps/worker/src/infra/redis.ts`.
- `enableAutoPipelining: true` — batch automático en mismo event loop tick; ~35–50% throughput.
- `lazyConnect: true` + `enableAutoPipelining: true` — conflicto en Cluster mode: llamar `redis.connect()` explícito al startup. Standalone (Railway default): sin problema.

Para fallback cuando Redis no está disponible: capturar error y consultar on-chain directamente. Correctness no degrada, solo performance.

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

Implementación completa con métricas en `references/caching-examples.md` → `cache-service.ts`.

**Regla**: `coalesceRate > 10%` sostenido → TTL muy corto para el tráfico → subir TTL o migrar a XFetch. Exportar al stack `observability-sli-slo`.

---

## 13. Redis 8.x — Novedades Relevantes para Caching

> Railway usa Redis 7.x por defecto. Estas features son **informativas** para cuando se migre o se despliegue Redis 8.x en otro entorno.

| Versión | Feature | Relevancia para CryptoDuels |
|---|---|---|
| 8.4 | `MSETEX` — set atómico multi-key + TTL | Batch populate sin Lua (Redis 8.4+ solo) |
| 8.4 | `SET IFEQ/IFNE` — compare-and-set atómico | Alternativa limpia a Lua CAS en distributed locks |
| 8.6 | `volatile-lrm` / `allkeys-lrm` eviction | Evictar keys no escritas recientemente (útil si hay muchas keys de config inmutables) |
| 8.6 | Comando `HOTKEYS` | Detectar `cryptoduels:balance:0x…` hot keys en cluster |
| 8.6 | Idempotent Streams (`IDMPAUTO`) | Refuerza garantías at-most-once en backplane multi-instancia |
| 8.8 | Array nativo | No relevante para CryptoDuels en fase actual |

**Política de eviction recomendada** para CryptoDuels (Railway Redis 7.x): `allkeys-lru` (default) es suficiente. Si se migra a Redis 8.6+, considerar `volatile-lrm` para que config y contract-address keys (inmutables, solo se leen) puedan ser evictadas si hay presión de memoria.

---

## 14. Anti-Patterns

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
| staleTime: 60s para contract addresses | Refetch innecesario de datos inmutables | `staleTime: 'static'` — nunca stale en runtime |
| ioredis `family: 4` en Railway | Falla silencioso: `ECONNREFUSED` en red IPv6 | `family: 0` (dual-stack) — obligatorio en Railway |

---

## 15. Reference Map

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
| Código completo — Worker (ioredis) | `references/caching-examples.md` |
| Código completo — Frontend (TanStack Query) | `references/caching-examples-frontend.md` |
