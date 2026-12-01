---
name: caching-strategies
description: >-
  Caching strategies for CryptoDuels — two-layer architecture:
  frontend TanStack Query (on-chain reads, RNS) and worker ioredis/Redis (matchmaking
  membership, WS session, idempotency, rate limit). Cache-aside, TTL strategies,
  event-driven invalidation (on-chain event → domain event → WS push → invalidateQueries),
  cache stampede prevention (singleflight), stale-while-revalidate, Redis Pub/Sub
  multi-instance delivery, and the normative keyspace contract.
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
  - "Invalidating wagmi readContract keys after a confirmed tx"
  - "Adding a new Redis key family or TTL"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  verified: "2026-11-24"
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

> Verificado: 2026-11-24.
>
> **ioredis v6.1.0 (2026-11-23) es el latest estable** ([releases](https://github.com/redis/ioredis/releases), [npm](https://registry.npmjs.org/ioredis)). El spec del worker es `^6.0.0` y el lock actual resuelve **6.0.0**, así que SCH y el health-check de Pub/Sub (§10.5) no están activos hasta actualizar el lock. RESP3 es el wire default en v6 (`protocol: 3`), pero `replyMapping: 'legacy'` sigue siendo el default: las replies llegan con forma RESP2 (un `CONFIG GET` es un array plano, no un Map). Para RESP2 completo: `protocol: 2`. Fuente: [npm dist-tags](https://registry.npmjs.org/ioredis), [RedisOptions](https://github.com/redis/ioredis/blob/main/lib/redis/RedisOptions.ts).
>
> **ioredis está mantenido activamente (2026-11)**: 5.9.2 → 6.1.0 en ~6 meses, y cada release sigue a los comandos nuevos de Redis — 5.11.0 añadió soporte tipado de `GCRA` y 6.1.0 añade `SEXPIRE`/`SPEXPIRE`/`STTL` de Redis 8.12 ([PR #2261](https://github.com/redis/ioredis/pull/2261)). El README sigue recomendando node-redis para proyectos nuevos; CryptoDuels se queda en ioredis (decisión, no accidente: `family: 0`, auto-pipelining y el contrato de `apps/worker/src/infra/redis.ts` ya están construidos sobre él). Sigue verificando el método en `RedisCommander.d.ts` de la versión resuelta por el lock: es la fuente de verdad de qué está mapeado en *la versión instalada*, no en la latest.
>
> **Import**: `import { Redis } from "ioredis"` es la forma vigente; `import Redis from "ioredis"` "is still supported, but will be deprecated in the next major version" ([README](https://github.com/redis/ioredis#basic-usage)). El repo ya usa la forma nombrada.
>
> **TanStack Query v5.108.4** (2026-11-23, latest; repo `^5.107.1`; patch-only: limpia GC timers de entries removidas, sin breaking en 5.x). `staleTime: 'static'` existe como valor (`number | 'static'`) y `queryClient.fetchQuery`/`ensureQueryData`/`prefetchQuery` están **deprecated** a favor de `queryClient.query()` ([queryClient.ts](https://github.com/TanStack/query/blob/main/packages/query-core/src/queryClient.ts), [CHANGELOG](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)).
>
> **Redis floor: 8.10.0, medido en boot**. `apps/worker/src/infra/redis-contract.ts` (`MIN_REDIS_VERSION`) falla el arranque si el servidor es más viejo o si `appendonly` no es `yes`. Por eso `INCREX` (8.8.0+), `HIMPORT` (8.10+) y compact hashes se pueden usar; en cualquier otra instancia, no. CVE #15673 (ACL bypass en tx) y #15722 (cluster bus auth) son de bajo/sin impacto aquí: [Redis 8.10.2](https://github.com/redis/redis/releases/tag/8.10.2). **Redis 8.12.0 es GA (2026-11-22)**; ramas mantenidas: 8.10.3, 8.8.4, 8.6.8, 8.4.8, 8.2.11, 7.4.12 ([releases](https://github.com/redis/redis/releases)). El floor 8.10.0 sigue siendo correcto (8.10.3 es la rama mantenida); lo nuevo de 8.12 — expiración por miembro de set y encoding B+tree para sorted sets grandes — **no** se usa hasta subir el floor.
>
> **CSC no existe en ioredis.** `CLIENT TRACKING` se puede emitir con `sendCommand`, pero el cliente descarta los frames push que no sean pub/sub (`returnPush` en [DataHandler.ts](https://github.com/redis/ioredis/blob/main/lib/DataHandler.ts)): no hay evento `cache-change`. La invalidación distribuida se hace con pub/sub propio (§8).

# Caching Strategies — CryptoDuels (Two-Layer)

CryptoDuels tiene **dos capas de cache independientes** que cooperan:

```
Browser (TanStack Query)          Worker (Node 24, ioredis 6 → Redis ≥8.10)
─────────────────────────────   ──────────────────────────────────────────
  ├─ balance  (refetch 10s)       ├─ NO hay cache de balance en Redis
  ├─ inDuel   (stale 5s)          ├─ mm:player / mm:grace / mm:pending (TTL)
  ├─ config   (stale 5min)        ├─ ws:dedup / ws:resume / idem:* (TTL)
  └─ RNS      (stale 24h)         ├─ cryptoduels:rl:* (GCRA)
                                   └─ pub/sub worker:notify:{addr}
```

Las dos capas se invalidan por caminos distintos y **ninguno de los dos es un `redis.del` de balance**:

- Worker → cadena → `Deposited` / `Withdrawn` / `DuelResolved` → emite `BalanceChanged` en el event bus
  (`apps/worker/src/events/balance-handlers.ts`) y el `PubSubCoordinator` lo empuja a la conexión WS del jugador.
- Frontend → mensaje WS / recibo de tx → `invalidateQueries` sobre la key exacta de wagmi (§2c).

> **El keyspace es normativo**: `docs/product/REDIS-KEYSPACE.md` es la lista cerrada de familias que pueden existir, y
> `pnpm test:redis-keyspace` rompe el gate ante una familia nueva sin fila. Una key de cache inventada en este documento
> no es una sugerencia: es un test rojo. Cuando esta skill y ese documento discrepen, gana el documento.

> Redis es también el store de mutex/locks (`concurrency-patterns`) y nonces SIWE (`siwe-authentication`). Esta skill cubre solo la **capa de cache** sobre la misma conexión ioredis.

> **ioredis vs node-redis (2026-11)**: la recomendación oficial para proyectos nuevos es node-redis. CryptoDuels usa ioredis v6 porque lo que necesita ya está resuelto ahí (`family: 0` para la red IPv6 de Railway, auto-pipelining, `blockingTimeout`). ioredis v6 cambia el wire a RESP3 por default y mapea los comandos de Redis 8 (HIMPORT, INCREX, LMOVEM, SUNIONCARD/SDIFFCARD, HEXPIRE). Para RESP2 legacy: `protocol: 2`. No hay ventaja de CSC en ninguno de los dos clientes como para justificar la migración: la invalidación distribuida se hace con pub/sub (§8).

> Ronin stack rule: invalidación on-chain usa **viem `watchContractEvent`** (NO `contract.on(...)` de ethers.js). Ver skill `on-chain-event-listener`.

---

## 1. Decision Tree — What to Cache

Lee esto antes de tocar cualquier código de cache.

| Data Type | Cache? | Layer | TTL / stale | Invalidation Trigger |
|---|---|---|---|---|
| Player balance (USDC en vault) | YES, **solo frontend** | TQ (`usePlayerBalance`) | `refetchInterval: 10s` | `Deposited`, `Withdrawn`, `DuelResolved`; recibo de tx |
| inDuel status | YES | TQ only | 5s | `DuelCreated`, `DuelResolved`, `DuelCancelled` |
| Queue entry on-chain (`queueEntryOf` — bloquea la búsqueda del lobby con hint y el S5; el botón no se deshabilita por ella) | YES | TQ (`useQueueEntry`) | `staleTime: 5s`, **sin** `refetchInterval` | `QueueEntered` / `QueueLeft` de este jugador (propia tx, otra pestaña, `releaseExpiredEntry` permissionless); **`QueueRenewed` no está vigilado** — tras renovar, el countdown puede congelarse en 0:00 hasta el próximo refetch; **`DuelCreated` (consumo por `createDuelFromQueue`) tampoco** — tras crear el duelo el snapshot puede seguir activo hasta el próximo refetch (staleTime 5s al remontar); el S5 lo neutraliza porque `found`/`committing` están exentos |
| Game config (tiers + feeBps) | YES | TQ only | 5 min | `TierUpdated(tierId, amount, feeBps, active)` || RNS resolution (`0x → .ron`) | YES | TQ only | 24h | Manual (cambia poco) |
| Duel state (active duels) | NO | — | — | Live state en worker memory + XState |
| Matchmaking membership | N/A | — | — | Redis ES la source of truth (`mm:*`, ver §4) |
| SIWE nonces | N/A | — | — | Ver `siwe-authentication` |
| Mutex/locks | N/A | — | — | Ver `concurrency-patterns` |
| Idempotency keys | N/A | — | — | Ver `idempotency-patterns` (`idem:*`, 300 s) |

**Regla fundamental**: cache lo que se lee frecuentemente y escribe la blockchain (no el worker). NUNCA servir balance cacheado como fuente de verdad para decisiones financieras on-chain — solo para UI display. Hoy no existe ninguna familia de balance en Redis: el balance se lee de la cadena y se invalida por evento, que es más barato que mantener una copia que se puede quedar vieja mientras hay fondos en juego.

**La fila `queueEntryOf` es la excepción deliberada a la defensa en profundidad de §5 (Reliability gotchas)** ("TTL + event invalidation + refetch periódico, ninguna por sí sola"): no lleva `refetchInterval` porque la entrada la mueven eventos que el watch ya dispara — tu propia tx, otra pestaña, y el `releaseExpiredEntry` permissionless (`contracts/contracts/CryptoDuelsVaultQueue.sol:146-154`, que emite `QueueLeft`, `:153`). **`QueueRenewed` (renovar la entrada, `:54`, `:161-169`) no tiene fragmento en el watch ni invalidación post-confirmación en `apps/web/src/queue/use-queue-write.ts:125-131`**: tras renovar, el countdown puede quedarse en 0:00 con la entrada viva hasta el próximo refetch. **`DuelCreated` tampoco tiene watch**, y es el emisor del caso más común de desaparición de una entrada viva: `createDuelFromQueue` consume ambas marcas vía `_consumeQueueEntry` (`contracts/contracts/CryptoDuelsVaultQueue.sol:221-222`, borrado en `:283-285`) y emite solo `DuelCreated` (`:263`) — **no** `QueueLeft`, que solo sale de `leaveQueue` (`:131`) y `releaseExpiredEntry` (`:153`); tras crear el duelo `queueEntryOf` da ceros sin evento vigilado, así que el snapshot puede seguir activo hasta el próximo refetch (staleTime 5s al remontar); el S5 lo neutraliza porque `found`/`committing` están exentos. El residual del sweeper es otro: el sweeper `expireStaleQueueEntries` borra la key de Redis, **no** la entrada on-chain (`apps/worker/src/matchmaking/redis-queue.ts:256`), así que sin evento ni refetch el snapshot puede seguir diciendo `active: true` hasta la próxima lectura. Está acotado por `isReadyFor` como autoridad final on-chain al construir el duelo (`CryptoDuelsVaultQueue.sol:275`) y por el gate S5 (`apps/web/src/matchmaking/ui/LiveMatchmaking.tsx:225-246`, rebote en `:266`). No añadas el `refetchInterval` "por si acaso": si añades un emisor nuevo (p. ej. `QueueRenewed`), añade su watch o acepta el residual documentado; cada poll extra es un `eth_call` por jugador e intervalo, y el techo lo mide tu endpoint (`.pi/skills/on-chain-event-listener/references/ronin-rate-limits.md`).

---

## 2. Layer A — Frontend: TanStack Query

### 2a. Configuración global (QueryClient)

```typescript
// apps/web/src/shared/lib/query-client.ts
import type { DefaultOptions } from '@tanstack/react-query';
import { QueryClient } from '@tanstack/react-query';

export const DEFAULT_QUERY_OPTIONS: DefaultOptions = {
  queries: {
    staleTime: 60_000,          // default; per-domain override abajo
    gcTime: 5 * 60_000,         // 5 min — inactive queries evicted from memory
    retry: 2,
    refetchOnWindowFocus: false,
  },
};
```

Dos detalles que se equivocan siempre al copiar el ejemplo canónico de la doc:

- `staleTime` **no** es `0`. El default del repo es 60 s; un `0` global hace que cada mount refetchee un `balance()` contra Ronin.
- En el server el client es **siempre nuevo** (`getQueryClient()` devuelve `makeQueryClient()` si `window === undefined`). Un singleton en el server filtra datos entre requests.

**staleTime vs gcTime** — distinción crítica:
- `staleTime`: cuánto tiempo el dato es "fresco" (sin background refetch).
- `gcTime`: cuánto tiempo permanece en memoria tras quedar sin observers (default 5 min).
- `staleTime: 'static'` (string, no `Infinity`): el dato nunca se considera stale. La query **sí** se refetchea si hay `invalidateQueries`, `reset` o un `refetch` explícito ([Query#isStaleByTime](https://github.com/TanStack/query/blob/main/packages/query-core/src/query.ts)). Usarlo para direcciones de contrato y RNS; no para balance.

### 2b. Query keys y staleTime por dominio

```typescript
// apps/web/src/shared/lib/query-keys.ts — real, ya existe
// apps/web/src/shared/lib/query-options.ts — staleTimes por dominio, con test que los fija

export const staleTimes = {
  balance: 5_000,          // cambia en cada deposit/withdraw/resolve
  inDuel: 5_000,
  rns: 24 * 60_000,
  config: 5 * 60_000,      // tiers/feeBps solo por admin tx
  history: 60_000,
  transactions: 60_000,
} as const;
```

Nota de realidad: el balance **no** se refresca por `staleTime` sino por `refetchInterval: 10_000` en `useReadContract`
(`apps/web/src/wallet/hooks/usePlayerBalance.ts`). `staleTime` ahí solo decide si un remount dispara fetch extra; el
intervalo es lo que mantiene el número vivo con la pestaña abierta. No pongas los dos a 0/infinito a la vez.

```typescript
// Hook real (resumido)
export function usePlayerBalance(address: `0x${string}` | undefined) {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',          // no 'balanceOf'
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: !!VAULT_ADDRESS && !!address, refetchInterval: 10_000 },
  });
}
```

> TanStack Query v5.108.4 (repo `^5.107.1`).

### 2b.5. Métodos imperativos: `query()` / `infiniteQuery()`

`queryClient.fetchQuery()` / `fetchInfiniteQuery()` / `ensureQueryData()` / `prefetchQuery()` están **deprecated** desde 5.102–5.108 a favor de `queryClient.query()` / `infiniteQuery()` ([queryClient.ts](https://github.com/TanStack/query/blob/main/packages/query-core/src/queryClient.ts)). Siguen funcionando; se retiran en el próximo major.

```typescript
// Preferido: query() con conditional-fetch semantics
const balance = await queryClient.query({
  queryKey: queryKeys.wallet.balance(address),
  queryFn: () => fetchBalance(address),
  staleTime: 5_000,
});

// Equivalente al deprecated ensureQueryData: cache-first, sin fetch si no está stale
const tiers = await queryClient.query({ queryKey: queryKeys.config.feeTiers(), queryFn: fetchTiers, staleTime: 'static' });
```

Tres diferencias con un observer que importan en el worker-adjacent code:

1. **`retry` es `false`** si no lo pasás. Un `query()` que falla no reintenta; el `retry: 2` global aplica solo a observers. Si el fetch es un read de RPC, pasá `retry` explícito.
2. **No acepta opciones de observer**: `enabled`, `refetchInterval`, `refetchOn*`, `throwOnError`, `suspense`, `placeholderData` no son parte de la firma — no las esperes.
3. **Un query sin datos es stale aunque `staleTime` sea `'static'`**, y una query invalidada también lo es siempre. `'static'` significa "el paso del tiempo no la vence", no "inmune a `invalidateQueries`" — que es justo lo que se necesita para config on-chain.

### 2b.6. TQ 5.103.0 — queryOptions return types mejorados

`queryOptions()` y `infiniteQueryOptions()` ahora tienen return types más precisos, facilitando el type inference cuando se comparten query keys entre hooks y fetchers imperativos ([#11224](https://github.com/TanStack/query/pull/11224)).

```typescript
// queryOptions con typing preciso: misma definición para useQuery y queryClient.query
import { queryOptions } from '@tanstack/react-query';
import { staleTimes } from '@/shared/lib/query-options';

export const feeTiersOptions = () => queryOptions({
  queryKey: queryKeys.config.feeTiers(),
  queryFn: fetchFeeTiers,
  staleTime: staleTimes.config,
});

useQuery(feeTiersOptions());                        // observer
await queryClient.query(feeTiersOptions());         // imperativo
```

### 2b.7. TQ 5.103.1 — Structural sharing fix

Structural sharing ahora maneja correctamente plain objects con propiedad `constructor` como dato, previniendo hash collisions entre objetos de igual estructura pero distinto prototype ([#11512](https://github.com/TanStack/query/pull/11512)). CryptoDuels usa plain objects desde viem/abi decodings — este fix previene falsos negativos de igualdad estructural que podrían causar refetch innecesarios.

### 2b.8. TQ 5.103.1 — Preserve `null` en streamedQuery reducers

Custom `streamedQuery` reducers ahora preservan `null` en vez de reemplazarlo con `initialValue` ([#11510](https://github.com/TanStack/query/pull/11510)). Si CryptoDuels usa `streamedQuery` (actualmente no), este fix evita comportamiento incorrecto.

### 2b.11. TQ 5.105–5.108 — Cambios que tocan caching

| Versión | Cambio | Efecto en CryptoDuels |
|---|---|---|
| 5.108.0 | Adapters Angular en el mismo fixed version group que `query-core` | Ninguno (no usamos Angular) |
| 5.107.2 | Star exports → exports explícitos, API pública intacta | Ninguno |
| 5.107.0 | Timestamp estable para el mismo error de `select` | Evita render loop cuando un selector falla sobre balance malformado |
| 5.105.3 | Una query **estática sin datos** ahora refetchea tras reset/invalidación/refetch | `staleTime: 'static'` en config ya no se queda vacío para siempre |
| 5.105.2 | Todos los callers de una query in-flight esperan el fetch de reemplazo cuando una invalidación la cancela, incluso tras invalidaciones repetidas | Importa: `DuelResolved` + `Deposited` en el mismo bloque no dejan un lector con el valor viejo |
| 5.105.2 | `shallowEqualObjects` compara solo own keys | Un objeto viem con getters en el prototipo ya no se compara por lo heredado |
| 5.104.4 | Limpia el mutation cache antes de notificar | `useIsMutating` correcto tras `queryClient.clear()` en logout |

Fuente: [CHANGELOG de query-core](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md).

### 2b.12. TQ 5.104.0 — Build con Vite 8

Vite 8 como toolchain del monorepo de TanStack Query ([#11650](https://github.com/TanStack/query/pull/11650)). Cambio de infraestructura del paquete, sin cambios de API. CryptoDuels usa Next.js 16.4.5 — no requiere acción.

### 2b.9. TQ 5.102.0 — Breaking changes (no aplican a CryptoDuels)

- `experimental_beforeQuery` / `experimental_afterQuery` **removidos** ([#11233](https://github.com/TanStack/query/pull/11233)).
- Propiedad `promise` removida de query results ([#11221](https://github.com/TanStack/query/pull/11221)).

**Verificación**: CryptoDuels **no usa** ninguna de estas APIs. No requiere acción.

### 2b.10. TQ 5.103.0 — FocusManager / OnlineManager / TimeoutManager exports

Types `FocusManager`, `OnlineManager`, `TimeoutManager` ahora exportados directamente desde `@tanstack/react-query` ([#11438](https://github.com/TanStack/query/pull/11438)). Útil si se customiza el behavior de focus/online detection en el QueryClient setup.

Cross-ref: `frontend-web3` §5 para balance fetching pattern. `rns-integration` para resolución RNS.

### 2c. Event-driven invalidation (frontend)

Tres fuentes invalidan, en este orden de confianza: **recibo de tx** (el que el usuario acaba de firmar), **mensaje WS**
(`BalanceChanged` empujado por el worker) y **evento on-chain**. El patrón real del repo para log-adjacent reads es
invalidación **precisa**, no por prefijo amplio:

```typescript
// apps/web/src/wallet/lib/invalidate-contract.ts — real
import { readContractQueryKey } from 'wagmi/query';

export function invalidateContractRead(
  queryClient: QueryClient,
  params: Parameters<typeof readContractQueryKey>[0],
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: readContractQueryKey(params) });
}
```

Por qué esto y no `queryKey: ['wallet', 'balance', address]`: wagmi v2 no usa tus keys, emite
`['readContract', { address, abi, functionName, args, chainId }]`. Invalidar tu propia key no toca el dato que el hook
está leyendo — el bug se ve como "el balance no se actualiza después del depósito". `readContractQueryKey` construye la key
exacta de wagmi, así que invalida un solo read y no todos.

Cuando la key no alcanza (varias funciones/args), el repo usa **predicates** tipados con los tres ejes que evitan
polución cruzada: contrato, `args[0]` (owner) y `args[1]` (spender). Ver `isPlayerBalanceQuery`, `isUsdcBalanceQuery`
e `isAllowanceQuery` en `apps/web/src/wallet/hooks/usePlayerBalance.ts`.

```typescript
// Invalidation por evento, con predicate (fallback cuando no hay key exacta)
queryClient.invalidateQueries({
  predicate: (q) => isPlayerBalanceQuery(q.queryKey, player),
});
```

**Gotcha de Ronin que sí cuesta caro**: después de un depósito, el `readContract` puede devolver el valor **anterior**
porque el nodo RPC sirve un bloque previo. El repo lo resuelve con el orden correcto — `setQueryData` optimista con los
eventos del recibo, y **después** un `invalidateQueries` diferido para reconciliar. Invalidar inmediatamente después del
recibo pisa el valor bueno con el viejo y el usuario ve su balance saltar hacia atrás.

`invalidateQueries` marca stale y refetchea solo si hay observers activos; no fuerza fetch en componentes desmontados.

---

## 3. Layer B — Worker: Cache-Aside con ioredis

El patrón de referencia cuando se añada una familia de lectura cacheada. La app controla todos los reads y writes de cache.

> **No se puede inventar la key.** Toda familia nueva necesita fila en `docs/product/REDIS-KEYSPACE.md` o `pnpm test:redis-keyspace` rompe el gate. Hoy no existe ninguna familia de balance: el ejemplo de abajo es la *forma* del patrón, no código a pegar con `cryptoduels:balance:` (esa familia no está declarada, y no lo estará mientras leer la cadena por evento sea más barato que mantener una copia que puede quedar vieja con fondos en juego).

```typescript
// Forma del patrón: get → miss → fetch → set con TTL. Key del constructor del módulo dueño.
async function readThrough<T>(key: string, fetchFn: () => Promise<T>, ttlS: number): Promise<T> {
  const cached = await redis.get(key);
  if (cached !== null) return BigInt(cached) as T;  // `!== null`, nunca `== 0`

  const value = await fetchFn();
  await redis.set(key, String(value), 'EX', ttlS + Math.floor(Math.random() * 3));
  return value;
}
```

**Fallback garantizado**: si Redis no está disponible, capturar el error y consultar la fuente directamente. Performance degrada, correctness no. El gateway de rate-limit lo hace explícito: falla **abierto** (`allowed: true`) porque una caída de Redis no puede tumbar rutas de usuario (`apps/worker/src/infra/rate-limit-gateway.ts`).

### 3a. Write-through vs cache-aside

**Veredicto CryptoDuels**: solo cache-aside. La blockchain es la write layer para balances y config; el worker solo lee. Write-through no aplica.

---

## 4. TTL Strategy (Worker/Redis)

Los TTL reales que existen hoy. Todos están en `docs/product/REDIS-KEYSPACE.md` §3, que es la norma.

| Familia | TTL | Por qué ese número |
|---|---|---|
| `cryptoduels:mm:player:{addr}` | 600 s | Membership de matchmaking; un jugador ausente 10 min ya no está en cola |
| `cryptoduels:mm:grace:{addr}` | 15 s | Ventana de reconexión tras caerse el WS |
| `cryptoduels:mm:pending:{addr}` | 45 s | Intento de join en vuelo |
| `cryptoduels:mm:joinready:{intentId}` | 60 s | Handshake del intent |
| `cryptoduels:mm:cooldown:{addr}` | 2 s | Anti double-join |
| `siwe:nonce:{nonce}` | 300 s | Ventana de firma |
| `ws:dedup:{playerId}:{correlationId}` | 300 s | Replay window |
| `ws:resume:{hash}` | 900 s | Reanudar sesión WS |
| `idem:req:*` / `idem:out:*` | 300 s | Ventana de replay de requests |
| `cryptoduels:rl:{sha256}` | ventana GCRA | Rate limit por key hasheada |
| `cryptoduels:anticheat:stats:{addr}` | 2 592 000 s (30 d) | Histórico de anti-cheat |
| `cryptoduels:mm:queue:{tierId}:{game}` | **ninguno a propósito** | Expirar el sorted set borra a los jugadores vivos que lo comparten |

**Jitter para evitar expiry sincronizado** (crítico con múltiples workers):
```typescript
const TTL_BASE = 10;
const jitter = Math.floor(Math.random() * 3); // 0–2s
await redis.set(key, value, "EX", TTL_BASE + jitter);
```

Si el dato es un campo de un hash y solo ese campo debe expirar, `HEXPIRE key <s> FIELDS 1 <field>` (ioredis 6 lo mapea, `RedisCommander.d.ts`; requiere Redis 7.4+, cubierto por el floor 8.10). No partas el hash en N keys con TTL para lograr eso: pierdes la atomicidad del `HGETALL`.

Para **sets** con el mismo problema (cada miembro necesita su propio TTL, la key completa no), Redis 8.12 trae expiración por miembro — `SEXPIRE`/`SPEXPIRE`/`STTL` (ioredis 6.1.0 los mapea, [PR #2261](https://github.com/redis/ioredis/pull/2261)) — idiomático para membresía de cola sin TTL de key completa. **No aplicable hoy**: exige Redis ≥ 8.12 (floor 8.10) e ioredis 6.1.0 en el lock.

---

## 5. Event-Driven Invalidation (Worker)

El worker **no borra keys de balance** — no existen. Lo que hace es emitir un evento de dominio y empujarlo al WS:

```typescript
// apps/worker/src/events/balance-handlers.ts — real
export function handleDepositedEvent(args: DepositedArgs, log: Log, deps: BalanceDeps): void {
  const player = args.player.toLowerCase() as `0x${string}`;
  logger.info('event:deposited', {
    action: FundAction.deposit, playerId: player,
    amount: args.amount.toString(), txHash: log.transactionHash,
    timestamp: new Date().toISOString(),
  });

  deps.bus?.emit('BalanceChanged', {
    address: player, type: 'deposit', amount: args.amount.toString(), txHash: log.transactionHash ?? '',
  });
}
```

`PubSubCoordinator` entrega ese evento a la conexión WS del jugador vía `worker:notify:{address}`; el frontend invalida
(§2c). Pattern: `on-chain event → domain event → WS push → invalidateQueries`. La cadena es la fuente; no hay copia que
invalidar.

Si algún día se añade una familia de lectura cacheada, el patrón sí es `on-chain event → redis.del(key)` y el próximo read
repuebla desde chain — pero la key debe existir en el keyspace normativo antes que el `redis.del`.

### Reliability gotchas (Ronin + viem)

> viem 2.57.x fix: `waitForTransactionReceipt` ahora respeta sus propios timeout/confirmations/pollingInterval/retryCount por llamada concurrente en vez de heredar las opciones de la primera llamada ([#5142](https://github.com/wevm/viem/pull/5142)). Importa en el worker: las tx del operator wallet se esperan en paralelo, y antes un timeout corto en una contaminaba a todas.

> viem `createClientResolver` (2.57.0+): resuelve lazy y cachea typed clients entre chains ([#5138](https://github.com/wevm/viem/pull/5138)). CryptoDuels opera solo en Ronin, así que no aplica hoy; evita reescribirlo a mano el día que haya una segunda chain.

1. **Filter regeneration loop** — `watchContractEvent` puede fallar silenciosamente con `InvalidInputRpcError`, dropping events.
2. **WebSocket silent death** — Ronin WS puede morir sin `error`. Usar HTTP `getLogs` polling como fallback (ver `on-chain-event-listener`).
3. **Late events** — `Deposited` puede llegar minutos después del tx. El `refetchInterval` del balance y el TTL del bloque `ws:*` aseguran eventual freshness aunque se pierda un push.
4. **Re-orgs en Ronin** son raros pero posibles — `SADD`/`ZADD` de un miembro ya presente es idempotente, y un `redis.del` de key inexistente es no-op.

**Defense in depth**: TTL + event invalidation + refetch periódico. Ninguna de las tres por sí sola mantiene el número correcto bajo pérdida de eventos.

---

## 6. Cache Stampede Prevention (Singleflight)

**Problema**: 100 clientes WS piden el mismo dato en el mismo tick (una resolución de duelo, un `getLogs` de backfill). Cache miss o cache ausente → 100 llamadas RPC paralelas a Ronin.

**Solución**: singleflight in-process — el primer request hace el fetch, todos los demás comparten el mismo Promise.

```typescript
export class Singleflight {
  private readonly inflight = new Map<string, Promise<unknown>>();

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
}
```

Uso: dedupe por clave natural (`duelId`, dirección, bloque), y el `fn` re-verifica dentro del singleflight porque entre el primer `get` y el fetch hay un await:

```typescript
const value = await singleflight.do(key, async () => {
  const rechecked = await redis.get(key);   // double-check
  if (rechecked !== null) return BigInt(rechecked);
  return fetchFromChain();
});
```

Ya está en el repo en los resolvers in-process (`apps/worker/src/chess/resolver.ts`, `games/pong/resolver*.ts`) para que un duelo resuelto por VRF callback y por reaper no ejecute el mismo trabajo dos veces.

Singleflight es **in-process only** — protege contra stampedes dentro de una instancia. Para multi-instancia, `SET NX` con TTL o el lock de `concurrency-patterns`.

Cross-ref: `concurrency-patterns` §17c para debounce de operaciones similares.

---

## 7. Stale-While-Revalidate (Game Config)

Devuelve valor stale inmediatamente, refresca en background. Ideal para game config (no necesita frescura milisegundo a milisegundo).

Implementación completa en `references/caching-examples.md`.

> **Estado real**: no hay cache de config en Redis. La key y el `staleTime` ya existen (`queryKeys.config`, `staleTimes.config = 5 min`); el hook de lectura está en TDD — hay test (`apps/web/src/games/hooks/use-game-config.test.ts`), no implementación. SWR en Redis es la opción si el worker llega a necesitar tiers en un hot path de matchmaking (hoy lee lo que necesita al crear el duelo). No lo implementes antes de tener una segunda fuente que lo justifique: es más código del que ahorra.

```typescript
// Si se añade — softTtl: 30s, hardTtl: 5 min. Familia declarada primero.
await staleWhileRevalidate(TIER_KEY, fetchTiersOnChain, 30_000, 300);

// Player balance — NO usar SWR; usar refetch periódico + event invalidation
```

### 7a. XFetch — Recomputo Probabilístico (alternativa avanzada)

Para tráfico bursty y fetches costosos (200ms+), XFetch decide probabilísticamente si refrescar antes de la expiración. Ver implementación en `references/caching-examples.md`.

- **SWR**: simple, refresh basado en edad fija → game config.
- **XFetch**: tráfico bursty, fetch muy costoso → leaderboards post-MVP.
- **Player balance**: NI SWR NI XFetch — la cadena + `refetchInterval` + evento.

---

## 8. Multi-Instance: Redis Pub/Sub

Con múltiples instancias del worker, el estado de una instancia no lo ve la otra. El repo no publica "invalidaciones de cache" genéricas: usa **canales por jugador** en `apps/worker/src/infra/redis-pubsub.ts`.

```
worker:notify:{address}   — notificación de un jugador concreto
worker:broadcast          — coordinación entre instancias (ej. shutdown)
```

```typescript
// Patrón del repo: un suscriptor dedicado (un client en SUBSCRIBE no puede mandar comandos)
const subscriber = redis.duplicate();
await subscriber.subscribe(`worker:notify:${address}`, 'worker:broadcast');
subscriber.on('message', (channel, raw) => {
  const message = JSON.parse(raw) as ServerMessage;   // validar con zod antes de tocar el cliente
  sessions.deliver(address, message);
});
```

**Por qué por-jugador y no un canal único de invalidación**: con 1 000 jugadores en 4 instancias, un canal único despierta a las 4 instancias por cada mensaje y todas intentan entregar a sesiones que no tienen. El canal por jugador se resuelve en el nodo que tiene la conexión: una entrega, cero fan-out inútil. Ese es el motivo por el que escala a miles de WS concurrentes sin multiplicar el trabajo.

**Se auto-filtra**: la instancia que publica también recibe su propio mensaje (Redis no excluye al publisher). Si el handler no es idempotente, la entrega se duplica; el helper de sesiones lo tolera porque entrega a una conexión concreta o no entrega nada.

**Cuándo aplicar**: Railway corre 1 instancia por defecto, pero el worker ya está escrito para N — el `PubSubCoordinator` arranca siempre. No escribas un backplane nuevo: usa el existente.

### CSC (`CLIENT TRACKING`) — no existe en ioredis

Se puede emitir `CLIENT TRACKING ON` con `redis.sendCommand(...)`, pero **ioredis descarta los frames push que no sean pub/sub**: `returnPush` en [DataHandler.ts](https://github.com/redis/ioredis/blob/main/lib/DataHandler.ts) solo maneja `message`/`pmessage`/`smessage` y los `*subscribe`. No hay evento `cache-change`, ni lo hay en v6.0.0 ni en v6.1.0 (2026-11-23). Cualquier ejemplo con `redis.on('cache-change', ...)` en este repo es inventado: si lo encuentras, bórralo.

Consecuencia práctica: la invalidación push entre instancias se hace con pub/sub propio (§8). No es un downgrade; es lo único que el cliente soporta.

> **ioredis Cluster**: auto-refresh de slots, `MOVED` redirect fix y recreación de conexiones estancadas. Solo relevante si CryptoDuels pasa a Redis Cluster; hoy es single-node en Railway y la key naming no está diseñada para hash slots.

---

## 9. ioredis Connection Pattern

```typescript
import { Redis } from 'ioredis';   // forma vigente: default import se deprecia en el próximo major

export const redis = new Redis(config.url, {
  family: 0,                    // MANDATORIO en Railway: su red interna es IPv6-only y el
                                // default family:4 falla con ECONNREFUSED 0.0.0.0:6379
  lazyConnect: true,            // el constructor nunca lanza; connect es diferido
  enableAutoPipelining: true,   // auto-batch en el mismo tick
  commandTimeout: 3_000,        // evita hangs en cascada
  blockingTimeout: 30_000,      // BLPOP/XREAD > commandTimeout, o el worker se mata solo
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 10) return null;
    return Math.min(times * 200, 5_000);
  },
  reconnectOnError(err) {
    return err.message.includes('READONLY');   // failover: la réplica se volvió master
  },
});
```

`enableAutoPipelining: true` es la optimización más sencilla: todas las llamadas en el mismo tick se envían en un único round trip. Importa porque el worker habla con Redis en cada heartbeat WS, cada `ZADD` de cola y cada `SADD` de dedup.

Las tres opciones que este ejemplo añade respecto al copy-paste típico son las que costaron un incidente real, y están en `apps/worker/src/infra/redis.ts` con su comentario:

- **`family: 0`** — sin esto, el worker no conecta en Railway. El error cambia según plataforma (`ECONNREFUSED 0.0.0.0:6379` o `getaddrinfo ENOTFOUND`) y no menciona IPv6, así que se diagnostica mal.
- **`blockingTimeout`** — `commandTimeout: 3s` por sí solo mata cada `BLPOP`/`XREAD` al vencer, que es peor que el problema que resuelve.
- **`lazyConnect`** — permite que el proceso arranque y falle *después*, con el contrato de §10.6 medido, en vez de crashear en el import.

---

## 10. ioredis v6 — Commands relevantes

ioredis v6 mapea comandos de Redis 8.x. Verificar siempre contra `RedisCommander.d.ts` **de la versión resuelta por el lock** (hoy 6.0.0): un comando mapeado en 6.1.0 puede no existir todavía en la instalada.

| Command | Firma ioredis | Uso en CryptoDuels |
|---|---|---|
| `INCREX` | `redis.increx(key, 'BYINT', n, 'EX', s, 'ENX')` → `[value, delta]` | Contador de ventana con TTL atómico (§10.1) |
| `HIMPORT` | `redis.himport('SET', key, fieldsetName, ...values)` | Batch de hashes con el mismo fieldset. **Experimental** en ioredis |
| `LMOVEM/BLMOVEM` | `redis.lmovem(...)` | Mover varios items entre lists (saga queue) |
| `SUNIONCARD` / `SDIFFCARD` | `redis.sunioncard(...keys)` | Cardinalidad de sets sin traer miembros |
| `HEXPIRE` / `HTTL` | `redis.hexpire(key, s, 'FIELDS', n, ...fields)` | TTL por campo de un hash (§4) |
| `MAXCOUNT`/`MAXSIZE` | `xread({keys, counts})` | Limitar stream reads en replay |
| `GCRA` | Redis 8.10+ nativo (cubierto por el floor); ioredis ≥5.11 lo mapea tipado | Rate limiting nativo — la opción de sustituir la Lua GCRA de `cryptoduels:rl:{sha256}`. No tocar el gateway sin ADR |
| `SEXPIRE` / `SPEXPIRE` / `STTL` | Redis 8.12+; ioredis 6.1.0 ([PR #2261](https://github.com/redis/ioredis/pull/2261)) | TTL por miembro de set (§4). Requiere subir floor + lock |

### 10.1. INCREX — dos cosas que el ejemplo malo se salta

`INCREX` **sí trae expiración built-in** (`EX`, `PX`, `EXAT`, `PXAT`, `PERSIST`) y **devuelve una tupla** `[nuevo_valor, delta_aplicado]`, no un escalar ([docs INCREX](https://redis.io/docs/latest/commands/increx/), `since 8.8.0`).

```typescript
// Fixed-window counter, atómico, TTL solo en la creación de la ventana
const [current] = await redis.increx(`cryptoduels:rl:${hash}`, 'BYINT', 1, 'EX', 60, 'ENX');
if (Number(current) > MAX_REQ_PER_MIN) throw new RateLimitedError();
```

Dos bugs que este snippet evita y el manual no:

- `const current = await redis.increx(...)` deja `current` como **array**; `current === 1` nunca es true, el `EXPIRE` nunca corre y la key crece para siempre. Destructurar `[current]`.
- Hacer `EXPIRE` en un segundo comando abre una ventana de carrera y resetea el TTL en cada request (ventana deslizante accidental). `ENX` "sets the TTL only if the key currently has no TTL" — que es exactamente un rate limiter de ventana fija.

**No reemplaces el gateway GCRA existente con esto**: `cryptoduels:rl:{sha256}` usa un Lua EVAL que hace burst shaping (Greedy Counter Rate Algorithm) que INCREX no puede expresar. Si algún día se sustituye, la vía es el comando `GCRA` nativo de Redis 8.10 (§10), no INCREX. INCREX es para contadores nuevos y simples.

---

## 10.5. ioredis 6.1.0 — Smart Client Handoffs (SCH) y Pub/Sub health checks

> **Estado**: GA desde 2026-11-23 ([releases](https://github.com/redis/ioredis/releases)). El spec `^6.0.0` del worker lo admite; el lock actual resuelve 6.0.0, así que nada de esto está activo hasta actualizar el lock. Migración = `pnpm install` + re-lectura de `RedisCommander.d.ts`.

**Dos novedades de 6.1.0**: SCH (abajo) y **health check de sharded Pub/Sub** que detecta suscriptores muertos y reconecta. Para el worker refuerza el pub/sub multi-instancia de §8: el guard fail-closed de `infra/pubsub.ts` depende de que el suscriptor dedicado siga vivo; un subscriber muerto sin reconectar es exactamente la degradación que ese guard debe detectar antes de entregar a jugadores equivocados.

SCH deja que el cliente atraviese maintenance planificada de Redis (migración de shard, failover) sin cortar el servicio: el server anuncia una ventana por push RESP3, el cliente pausa writes, drena lo pendiente y se muda al endpoint nuevo.

**Configuración real** (no "se activa solo") — `RedisOptions.d.ts` en 6.1.0:

| Opción | Default | Qué hace |
|---|---|---|
| `maintNotifications` | `'auto'` | `'auto'` intenta registrar y sigue si el server no lo soporta; `'enabled'` falla la conexión si no puede; `'disabled'` no registra |
| `maintEndpointType` | `'auto'` | Endpoint que pide en `MOVING`; con TLS prefiere FQDN |
| `maintRelaxedCommandTimeout` | `10 000` ms | Timeout relajado durante la ventana; los timeouts en ventana se reportan como `CommandTimeoutDuringMaintenance` |
| `maintRelaxedSocketTimeout` | — | Ídem para el socket |

**Requiere RESP3**: con `protocol: 2` la opción no tiene efecto.

**Impacto para CryptoDuels**: el worker configura `commandTimeout: 3_000`. Sin `maintRelaxedCommandTimeout`, una ventana de maintenance mata comandos a los 3 s y el worker se degrada justo cuando el server está haciendo trabajo. Es la razón concreta de actualizar el lock a 6.1.0.

**RESP3 integer decode fix** — [PR #2164](https://github.com/redis/ioredis/pull/2164): corrección de precisión hasta `MAX_SAFE_INTEGER` en RESP3. Relevante si se habilita `stringNumbers: false` y se leen enteros grandes; CryptoDuels guarda balances como **string** (`bigIntReplacer`, §12), así que ya está fuera de ese camino.

---

## 10.6. Contrato de Redis — se verifica en boot, no en prosa

`apps/worker/src/infra/redis-contract.ts` mide dos hechos contra el server que respondió y **falla el arranque** si no se cumplen:

| Hecho | Regla | Violación |
|---|---|---|
| `INFO server` → `redis_version` | `>= 8.10.0` | `version_too_old` / `version_unreadable` ("no pude verificar" nunca es PASS) |
| `CONFIG GET appendonly` | `yes` | `aof_disabled` — un restart abrupto pierde hasta el intervalo de snapshot |

Esto existe porque el instance estaba documentado como 8.10.2 con auto-updates y corría 8.2 sin ninguno: nadie lo notó durante meses porque nada lo medía. Si vas a usar un comando de §10, este floor es la garantía de que existe.

Las CVEs de [Redis 8.10.2](https://github.com/redis/redis/releases/tag/8.10.2) — #15673 (ACL bypass en transacciones, bajo: nadie más que el admin tiene ACL) y #15722 (cluster bus auth, sin impacto: single-node) — están cubiertas por el floor.

**CVE transitivo (2026-11)**: `redis-parser@3.0.0` — DoS vía RESP, High, 2026-09-18, sin parche publicado ([advisories](https://github.com/advisories?query=ioredis)). ioredis v6 no la depende (la eliminó de sus deps); llega al lockfile por el pin directo `specs/package.json: ioredis 5.11.1` (tooling BDD). Exposición acotada a tests de `specs/`, no al worker de producción. Si `specs` sube a ioredis 6, desaparece.

**Redis 8.12.0 es GA (2026-11-22)**: encoding B+tree para sorted sets grandes (memoria — relevante para `mm:queue:{tierId}:{game}` cuando crezca) y expiración por miembro de set (§4). Son mejoras de server, no de floor: no se tocan hasta que el contrato de boot las exija.

---

## 11. Key Naming — no se inventa aquí

`docs/product/REDIS-KEYSPACE.md` es la norma; `pnpm test:redis-keyspace` la hace cumplir. La convención:

```
cryptoduels:{scope}:{identificador}[:{sub}]
```

- Un módulo dueño por familia, **un solo constructor** de la key. Dos literales para la misma key es un defecto: cuando uno cambie, el otro escribe en el limbo.
- Direcciones siempre `normalizeAddress`/`toLowerCase()`.
- **El prefijo se escribe en el constructor; no hay `keyPrefix` en el cliente.**
- Cambiar el **contenido** de una familia pide `:v2` con expand → migrate → contract. Cambiar el TTL o añadir un campo a un hash no necesita versión.

Familias que ya viven fuera de `cryptoduels:` (`siwe:`, `ws:`, `idem:`, `operator:`, `duel:`, `fence:`, `worker:`) son deuda declarada (D1): funcionan pero no son auditables por prefijo.

**Nunca**: embeber un secret o un IP crudo en una key. El rate limit hashea la key del caller a SHA-256 antes de tocar Redis precisamente para eso.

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
