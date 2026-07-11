---
name: tanstack-query
description: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination. Triggers on useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic, prefetch, HydrationBoundary, queryOptions.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination"
---

> Verificado: 2026-07-11. Proyecto usa `@tanstack/react-query@^5.100.10` (latest: **v5.101.2**, release ~2026-06). Peer deps: `react ^18 || ^19`.
>
> **No hay v6 para React**. `@tanstack/svelte-query` v6 existe (Svelte 5 adapter) pero corre sobre core v5. Línea v5 estable.
>
> **v5.100**: `retryOnMount` acepta callback `(query) => boolean`. Mutation callbacks firma cambiada: `onMutate` recibe `(variables, context)`, `onError`/`onSuccess`/`onSettled` reciben `(data/error, variables, onMutateResult, context)` — 4 args.
> **v5.100.14**: Fix `do not go into optimistic fetching state when not subscribed` (#10759).
> **v5.101**: `environmentManager` como API pública — reemplaza deprecated `isServer` export.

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
        gcTime: 5 * 60 * 1000,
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
```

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

Server Component calls `void queryClient.prefetchQuery(queryOptions)` (no await = streaming). Wrap in `<HydrationBoundary state={dehydrate(queryClient)}>`. Client uses same `queryOptions()` factory.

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

Cursor-based: `initialPageParam: undefined`, `getNextPageParam: (page) => page.nextCursor ?? undefined`. Flatten: `data.pages.flatMap(p => p.items)`.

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

## Decision Tree

```
¿Dato on-chain? → useReadContract / useBalance (Wagmi)
¿Dato de API/worker? → useQuery con queryOptions()
¿Necesito en servidor (SEO)? → prefetchQuery + HydrationBoundary
¿Escritura? → useMutation → ¿Afecta UI? → optimistic + rollback
¿Lista larga? → useInfiniteQuery
¿Wagmi hook ya existe? → Usarlo. No reimplementar.
```

> Verificado: 2026-07-11 — @tanstack/react-query v5.101.2, v5.101 environmentManager public API, v5.100 mutation callback signature change, no v6 for React, BigInt structuralSharing workaround confirmed.
