---
name: tanstack-query
description: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination. Triggers on useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic, prefetch, HydrationBoundary, queryOptions.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination"
---

> Actualizado 2026-11-10: `@tanstack/react-query` latest **5.107.1**; proyecto `^5.103.1` [verified] https://registry.npmjs.org/@tanstack/react-query. Breaking desde 5.102.0: se elimino la propiedad experimental `promise` de los query results y los hooks `experimental_beforeQuery`/`experimental_afterQuery`, y se quito `NoInfer` de los tipos de retorno de `useQuery` [verified] CHANGELOG #11221 #11233 #11245 en https://github.com/TanStack/query. 5.105.0-5.105.3 corrige que los static queries sin data se quedaran huerfanos tras invalidate/reset (relevante para queries de config con staleTime 0) [verified] #12497; 5.105.2 excluye `status` de los filtros de `isMutating`/`useIsMutating` (solo cuenta `pending`) y `shallowEqualObjects` compara solo own keys [verified] #12480 #10777; 5.105.1 excluye `fetchStatus` de `isFetching`/`useIsFetching` [verified] #12390; 5.107.0 fija timestamp estable en errores de `select` para evitar infinite render loops con React 19/React Compiler [verified] #12540.

> Verificado: 2026-11-10. Proyecto usa `@tanstack/react-query@^5.103.1` (latest: **v5.107.1**). Peer deps: `react ^18 || ^19`.
>
> **No hay v6 para React**. `@tanstack/solid-query` v6.0.0-rc.1 (pre-release, 2026-08-28) trae breaking changes SOLO de Solid: `data` no-optional en query results, `mutateAsync` eliminado (`mutate` devuelve promise), API `create*` eliminada (solo `use*`), requiere solid-js >= 2.0. Sin impacto en react-query — su línea estable sigue en v5. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Fsolid-query%406.0.0-rc.1))
>
> **5.103.3**: sync-only — `query-core@5.103.3` reports "No changes"; `react-query` patch: fix codemods build script (`#11647`). ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.103.3))
> **5.104.0**: build tooling — `query-core` pasa a Vite 8 (`#11650`). Sin cambios de API ni runtime. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.0))

**5.105.x** (2026-10-28 ~):
- **5.105.0 – 5.105.3**: `query-core` fix — static queries sin `data` ya no se quedan huerfanos tras `invalidate`/`reset`. Antes, al invalidar un query sin dato (ej: `enabled: false` → `true`, o queries de config con `staleTime: 0`), el query se desmontaba sin actualizar su estado, generando UI inconsistente. 5.105.1: `fetchStatus` excluido de `isFetching`/`useIsFetching` (PR #12390). 5.105.2: `isMutating`/`useIsMutating` solo cuenta `status: "pending"` (ignora `error`/`success`), `shallowEqualObjects` compara solo own keys (PR #12480, #10777). [fuente](https://github.com/TanStack/query/pull/12497, #12390, #12480, #10777)

**5.106.x** (2026-11 ~):
- Sin cambios de API relevantes para CryptoDuels. bump de deps. [fuente](https://github.com/TanStack/query/releases)

**5.107.0** (2026-11 ~):
- `query-core` fix — timestamp estable en errores de `select` para evitar infinite render loops cuando React 19 + React Compiler re-renderizan el selector. Relevante para CryptoDuels: queries con `select` que derivan valor de estado (ej: formateo de USDC) ya no causan loops en strict mode. [fuente](https://github.com/TanStack/query/pull/12540)

**5.107.1**: version minima stable actual. ([fuente](https://github.com/TanStack/query/releases))

---

**5.104.1 – 5.104.5** (2026-10-19): release simultáneo de todos los paquetes TanStack.
- `query-core@5.104.1` — **Fix: "use supplied options for optimistic fetches" (#12131)**. Impacto moderado para CryptoDuels: los optimistic fetches ahora respetan las options originales del query (staleTime, networkMode, etc.) en lugar de usar valores por defecto. Corrige un comportamiento donde las opciones del query se perdían al hacer fetch optimista tras invalidate — relevante para los flujos de withdraw/deposit con optimistic updates que dependen de staleTime corto (5s) para refetch inmediato tras invalidate.
- `react-query@5.104.1` — **Fix: "recompute mutation state snapshots" (#12117)**. Corrección de consistencia de estado: `mutation.state` se vuelve a calcular correctamente tras actualizaciones, evitando snapshots stale en `useMutationState` y `mutation.variables`. Impacto bajo — CryptoDuels usa `mutation.variables` en deposit/withdraw UI para mostrar estado pending.
- Los paquetes restantes (`query-cursor-based-pagination`, `query-persist-client-core`, `query-devtools`, `solid-query`, `svelte-query`, `vue-query`) solo tienen bumps de deps y changelog. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.1))
>
> **v5.100**: `retryOnMount` acepta callback `(query) => boolean`. Mutation callbacks firma cambiada: `onMutate` recibe `(variables, context)`, `onError`/`onSuccess`/`onSettled` reciben `(data/error, variables, onMutateResult, context)` — 4 args.
> **v5.100.14**: Fix `do not go into optimistic fetching state when not subscribed` (#10759).
> **v5.101**: `environmentManager` como API pública — reemplaza deprecated `isServer` export.
> **v5.101.3**: Performance special case for arrays in `partialMatchKey`.
> **v5.102.0** [BREAKING-DEPRECATION]: `queryClient.prefetchQuery()` / `fetchQuery()` / `prefetchInfiniteQuery()` / `fetchInfiniteQuery()` **DEPRECATED** → usar `queryClient.query()` / `queryClient.infiniteQuery()`. `usePrefetchQuery` y `usePrefetchInfiniteQuery` actualizados internamente. Removed `promise` property de query results. Removed `experimental_beforeQuery` / `experimental_afterQuery`.
> **v5.102.1**: Type hydration input como `Partial<DehydratedState>`.
> **v5.102.2**: Export `MutationCacheConfig` y `QueryCacheConfig`.
> **v5.102.4**: Avoid scheduling stale timeouts for disabled query observers (#11293).
> **v5.102.7 / v5.102.8** (2026-08-27): fixes exclusivamente de preact-query — propagación de errores falsy al error boundary (#11309) y `useQueries` unsubscribed idle (#11315). Las entradas de react-query en ambos releases son dependency bumps sin cambios.
> **5.104.5** (2026-10-19): sin cambios adicionales sobre 5.104.1 — release simultáneo de los mismos fixes (#12131, #12117) en la línea 5.104.x. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.5))

**v5.103.2** (2026-09-21): fix(query-core) ignore stale query removals — `QueryCache.remove()` ya no destruye instancias stale / emite removed events cuando el query pasado no es la instancia cached actual. PR [#11524](https://github.com/TanStack/query/pull/11524). Relevante para races donde un query es reemplazado antes de que removal complete — común en Wagmi v2 coordination cuando queries refetch mientras son invalidados.
> Latest stable: **5.107.1**. ([fuente](https://github.com/TanStack/query/releases))

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when the specific topic is needed:
> - `references/optimistic-updates.md` — load only when implementing optimistic updates with rollback
> - `references/advanced-patterns.md` — load only when implementing server-side prefetching, WS→Query sync, or infinite scroll

## Setup — Next.js 16 App Router

### Singleton QueryClient

```ts
// lib/query-client.ts
import { QueryClient, environmentManager } from "@tanstack/react-query";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        cacheTime: 5 * 60 * 1000,
        retry: 2,
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;
export function getQueryClient() {
  if (environmentManager.isServer()) return makeQueryClient();
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}
```

### Provider

```tsx
// app/providers.tsx
"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query-client";

export function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {process.env.NODE_ENV === "development" && <ReactQueryDevtools />}
    </QueryClientProvider>
  );
}
```

## Query Key Factory

```ts
// lib/query-keys.ts
export const queryKeys = {
  wallet: {
    all: ["wallet"] as const,
    balance: (address: string) => ["wallet", "balance", address] as const,
    escrow: (address: string) => ["wallet", "escrow", address] as const,
  },
  duels: {
    all: ["duels"] as const,
    active: (address: string) => ["duels", "active", address] as const,
    detail: (duelId: string) => ["duels", "detail", duelId] as const,
  },
  config: {
    feeTiers: () => ["config", "fee-tiers"] as const,
  },
} as const;
```

## staleTime por Dominio

| Query | staleTime | Justificación |
|-------|-----------|---------------|
| Balance / Escrow | `5_000` | Cambia con cada depósito/duel |
| Duel activo | `5_000` | VRF puede resolver en segundos |
| Historial duels | `60_000` | Estable |
| Config / fee tiers | `5 * 60_000` | Rara vez cambia |

## Queries

### queryOptions() — config reutilizable tipada

```ts
export const usdcBalanceOptions = (address: string) =>
  queryOptions({
    queryKey: queryKeys.wallet.balance(address),
    queryFn: () => fetchUsdcBalance(address),
    staleTime: 5_000,
    enabled: !!address,
  });

// Uso: const { data } = useQuery(usdcBalanceOptions(address))
```

### useQuery — polling condicional

```ts
export function useDuelStatus(duelId: string | null) {
  return useQuery({
    queryKey: queryKeys.duels.detail(duelId ?? ""),
    queryFn: () => fetchDuelStatus(duelId!),
    enabled: !!duelId,
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === "resolved" ? false : 5_000;
    },
  });
}

### retryOnMount — re-fetch por condición (v5.100+)

```ts
export function useDuelDetail(duelId: string) {
  return useQuery({
    queryKey: queryKeys.duels.detail(duelId),
    queryFn: () => fetchDuelDetail(duelId),
    retryOnMount: (query) => query.state.dataStatus === "invalidated",
  });
}

> `retryOnMount: true` re-fetch siempre al mount. `retryOnMount: false` nunca. `retryOnMount: (query) => boolean` condicional — útil cuando dato puede estar stale pero no invalidado (ej: tab switch).

## Mutations

### Optimistic update con rollback

```ts
return useMutation({
  mutationFn: (amountUsdc: string) => executeWithdraw(address, amountUsdc),
  onMutate: async (amountUsdc) => {
    await queryClient.cancelQueries({ queryKey: queryKeys.wallet.escrow(address) });
    const previousEscrow = queryClient.getQueryData(queryKeys.wallet.escrow(address));
    if (previousEscrow) {
      queryClient.setQueryData(queryKeys.wallet.escrow(address),
        (BigInt(previousEscrow) - BigInt(amountUsdc)).toString());
    }
    return { previousEscrow };
  },
  // onError(error, variables, onMutateResult, context) — 4 args (v5.100+)
  onError: (_err, _vars, _onMutateResult, context) => {
    if (context?.previousEscrow)
      queryClient.setQueryData(queryKeys.wallet.escrow(address), context.previousEscrow);
  },
  onSettled: () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
  },
});
```

> **Cuándo usar**: Si dato se muestra en múltiples lugares (header + modal + historial) → cache-level con `onMutate`/`onError`. Si se muestra en 1 lugar → `mutation.variables` + `isPending` directo.

## Server-Side Prefetching

v5.102+: usar `queryClient.query()` (no `prefetchQuery`, deprecated). No await = streaming. Wrap in `<HydrationBoundary state={dehydrate(queryClient)}>`. Client uses same `queryOptions()` factory.

```ts
// Server Component (Next.js 16 RSC)
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query-client";
import { usdcBalanceOptions } from "@/lib/query-options";

async function WalletPage({ address }: { address: string }) {
  const queryClient = getQueryClient();
  void queryClient.query(usdcBalanceOptions(address)); // no await
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletContent address={address} />
    </HydrationBoundary>
  );
}
```

> **Nota**: `queryClient.query()` es el reemplazo directo de `prefetchQuery()`. Devuelve la misma `Promise<TData>` pero sin la palabra `prefetch` — el semántica es idéntica (cachea sin suspender). Para infinite queries: `queryClient.infiniteQuery()`.

## Suspense + React 19

```ts
export function useDuelSuspense(duelId: string) {
  const { data } = useSuspenseQuery({
    queryKey: queryKeys.duels.detail(duelId),
    queryFn: () => fetchDuelStatus(duelId),
    staleTime: 5_000,
  });
  return data; // siempre definido
}
```

**Reglas**:
- `useSuspenseQuery` requiere `<Suspense>` boundary arriba
- NO acepta `enabled: false` — usar `useQuery` cuando dato puede no estar disponible
- Pareja: `useSuspenseInfiniteQuery` y `useSuspenseQueries`

## useQueries — combine (v5.100+)

`useQueries` con `combine` para derivar valores compuestos sin render extra:

```ts
export function useDuelDashboard(playerAddress: string, opponentAddress: string) {
  const queries = useQueries({
    queries: [
      { queryKey: queryKeys.duels.active(playerAddress), queryFn: () => fetchDuelActive(playerAddress) },
      { queryKey: queryKeys.duels.active(opponentAddress), queryFn: () => fetchDuelActive(opponentAddress) },
    ],
    combine: (results) => ({
      playerData: results[0],
      opponentData: results[1],
      matched: results.some((r) => r.data !== undefined),
      loading: results.some((r) => r.isLoading),
    }),
  });
  return queries;
}

> `combine` recibe array de `UseQueryResult[]` y devuelve valor derivado. Útil para dashboard queries que agrupan datos de múltiples players.

## useMutationState

```ts
export function usePendingDeposits(address: string) {
  const variables = useMutationState({
    filters: { mutationKey: ["deposit", address], status: "pending" },
    select: (mutation) => mutation.state.variables as string,
  });
  return variables;
}
```

## Wagmi v2 Coordination

Wagmi v2 declares `@tanstack/react-query` as **mandatory peer dependency**. Single `QueryClient` for everything (Wagmi + own queries).

> **BigInt + structuralSharing (wevm/wagmi #4233)**: Wagmi activates `structuralSharing` by default — requires JSON-serializable data. If any `queryFn` returns `BigInt`, all queries can break. CryptoDuels convention: always return `string` for USDC.

| Dato | Herramienta | Por qué |
|------|-------------|---------|
| Balance RON | `useBalance` (Wagmi) | Optimized for Ronin |
| Balance USDC on-chain | `useReadContract` (Wagmi) | Direct contract read |
| Historial off-chain | `useQuery` (TanStack) | Own API |
| Approve USDC | `useWriteContract` (Wagmi) | Writes contract |

### WS → Query Cache sync

Pass `onMessage` callback to WS hook — NEVER `useEffect` + `lastMessage`. On `DUEL_RESOLVED`: invalidate `duels.detail`, `wallet.escrow`, `duels.history`.

## Pagination

### Infinite query — maxPages (v5.101+)

Límite de páginas para evitar infinite scroll infinito.

```ts
export function useDuelHistory(address: string) {
  return useInfiniteQuery({
    queryKey: ["duels", "history", address] as const,
    queryFn: ({ pageParam }) => fetchDuelHistory({ address, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    maxPages: 3, // <-- mantiene en cache solo las últimas N páginas
  });
}
```

Flatten: `data.pages.flatMap(p => p.items)`. `maxPages` descarta páginas antiguas de cache automáticamente.

### Infinite query — useSuspenseInfiniteQuery

```ts
export function useDuelHistorySuspense(address: string) {
  const { data } = useSuspenseInfiniteQuery({
    queryKey: ["duels", "history", address] as const,
    queryFn: ({ pageParam }) => fetchDuelHistory({ address, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    maxPages: 3,
  });
  return data; // siempre definido
}
```

## Error Handling

```tsx
<QueryErrorResetBoundary>
  {({ reset }) => (
    <div role="alert">
      <p>Error cargando datos</p>
      <button onClick={() => { reset(); retry(); }}>Reintentar</button>
    </div>
  )}
</QueryErrorResetBoundary>
```

Retry config: `retry: (failureCount, error) => error.status < 500 ? false : failureCount < 2`

## Anti-Patterns

| Anti-pattern | Correcto |
|---|---|
| `useEffect` + `useState` para fetch | `useQuery` siempre |
| `useEffect` + `lastMessage` para WS | Callback `onMessage` al hook WS |
| `queryKey: ["balance"]` sin address | `["wallet", "balance", address]` |
| USDC como `number` | USDC como `string` BigInt |
| `invalidateQueries()` sin key | Scope específico siempre |
| `staleTime: 0` en producción | Define staleTime por dominio |
| Dos hooks para mismo dato | Un `queryOptions()` compartido |
| `setQueryData` sin `cancelQueries` | Cancelar antes de update optimista |
| Wagmi + TanStack para mismo on-chain | Usar Wagmi; TanStack para off-chain |
| `BigInt` raw en `queryFn` con Wagmi | Retornar `string` siempre |
| `gcTime` en QueryClient config | `cacheTime` (v5 rename) |
| `prefetchQuery` / `fetchQuery` | `queryClient.query()` (v5.102+) |

## Decision Tree

```
¿Dato on-chain? → useReadContract / useBalance (Wagmi)
¿Dato de API/worker? → useQuery con queryOptions()
¿Necesito en servidor (SEO)? → queryClient.query() + HydrationBoundary
¿Escritura? → useMutation → ¿Afecta UI? → optimistic + rollback
¿Lista larga? → useInfiniteQuery
¿Wagmi hook ya existe? → Usarlo. No reimplementar.
```

> Verificado: 2026-11-10 — @tanstack/react-query v5.107.1 latest (5.103.1 en proyecto); 5.107.0 fix: timestamp estable en errores de `select` #12540, relevante React 19/Compiler; 5.105.x: static queries huerfanos tras invalidate #12497, `isMutating` solo pending #12480, `shallowEqualObjects` own-keys #10777, `fetchStatus` excluido de `isFetching` #12390; 5.104.x: optimistic fetch options #12131, mutation state recompute #12117, Vite 8 build; no breaking changes recientes; no v6 para React; BigInt structuralSharing workaround confirmado.
