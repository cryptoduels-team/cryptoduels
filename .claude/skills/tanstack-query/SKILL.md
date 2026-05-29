---
name: tanstack-query
description: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination. Triggers on useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic, prefetch, HydrationBoundary, queryOptions.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination"
---

> Verificado: 2026-05-29. Proyecto usa `@tanstack/react-query@^5.100.10` (latest: **v5.100.14**, ~2026-05-24, 12M+ weekly downloads). Next.js 16.2 App Router, Wagmi v2. — **SEGURIDAD CVE-2026-45321 (11-May, CVSS 9.6)**: 42 paquetes `@tanstack/*` comprometidos (supply chain). **`@tanstack/react-query` NO afectado** — solo Router/Start. Verificar lockfile si se instaló 11-May 19:20–19:46 UTC. [Postmortem](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem).
>
> **No hay v6 para React** — confirmado May 2026. La "v6" que circula es sólo `@tanstack/svelte-query` (adapter para Svelte 5) corriendo sobre el mismo core v5. La línea v5 sigue activa y estable; no planificar migración. El esquema de versiones es patch-based por fecha (ej: `release-2026-05-18-1948`) — no habrá v5.101/v5.102 como minor semver.
>
> **v5.96 (Mar 2026)**: `@tanstack/eslint-plugin-query` añade regla `prefer-query-options` — fuerza el uso de `queryOptions()` para definiciones tipadas compartidas. Considerar añadir a Biome/ESLint config.
>
> **v5.100.0 (Abr 2026)**: `retryOnMount` ahora acepta un callback `(query) => boolean` además de `boolean` — permite lógica condicional por query (ej: no reintentar si ya hay datos en caché). Parches de TS y mejoras en `useSuspenseQuery` (v5.100.3: fix `combine` cuando queries suspenden).
>
> **v5.100 — Cambio de firma en callbacks de mutación**: `onMutate` recibe `(variables, context)`, y `onError`/`onSuccess`/`onSettled` reciben `(data/error, variables, onMutateResult, context)` — donde `context.client` expone el `QueryClient`. Los snippets inline y `references/optimistic-updates.md` usan la firma anterior (3 args, sin `context.client`): ambas funcionan en la práctica actual pero actualizar a la nueva firma mejora type safety. Ver [references/optimistic-updates.md](references/optimistic-updates.md).
>
> **`experimental_streamedQuery` (v5.100)**: nueva API para `queryFn` basada en `AsyncIterable` — útil para streaming de chunks desde LLMs o feeds en tiempo real. Marcada experimental. Ver [references/streaming-query.md](references/streaming-query.md).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when the specific topic is needed:
> - `references/optimistic-updates.md` — load only when implementing optimistic updates with rollback
> - `references/advanced-patterns.md` — load only when implementing server-side prefetching (HydrationBoundary), Suspense+Wagmi, WS→Query sync, or infinite scroll/pagination
> - `references/streaming-query.md` — load only when implementing streaming queryFn (LLM responses, real-time feeds)

---

## Setup — Next.js 16 App Router

### Singleton QueryClient

```ts
// lib/query-client.ts
import { QueryClient } from "@tanstack/react-query";

// Browser: singleton reutilizado entre renders
// Server: instancia nueva por request (evita contaminación entre usuarios)
function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 min default
        gcTime: 5 * 60 * 1000, // 5 min (antes cacheTime)
        retry: 2,
        refetchOnWindowFocus: false, // Web3: no refetch on focus
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient() {
  if (typeof window === "undefined") return makeQueryClient();
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}
```

### Provider (Client Component)

```tsx
// app/providers.tsx
"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { getQueryClient } from "@/lib/query-client";

export function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {process.env.NODE_ENV === "development" && (
        <ReactQueryDevtools initialIsOpen={false} />
      )}
    </QueryClientProvider>
  );
}
```

### Layout

En `app/layout.tsx`: importar `Providers` y envolver `children` con `<Providers>{children}</Providers>` dentro de `<html lang="es"><body>`.

---

## Query Key Factory

Claves centralizadas — evita strings sueltos en toda la app.

```ts
// lib/query-keys.ts
export const queryKeys = {
  // Wallet / balances
  wallet: {
    all: ["wallet"] as const,
    balance: (address: string) => ["wallet", "balance", address] as const,
    escrow: (address: string) => ["wallet", "escrow", address] as const,
    allowance: (address: string) => ["wallet", "allowance", address] as const,
  },
  // Duels
  duels: {
    all: ["duels"] as const,
    active: (address: string) => ["duels", "active", address] as const,
    detail: (duelId: string) => ["duels", "detail", duelId] as const,
    history: (address: string) => ["duels", "history", address] as const,
  },
  // Transactions
  transactions: {
    all: ["transactions"] as const,
    list: (address: string, page: number) =>
      ["transactions", address, { page }] as const,
  },
  // Config (static, stale largo)
  config: {
    feeTiers: () => ["config", "fee-tiers"] as const,
    supportedGames: () => ["config", "supported-games"] as const,
  },
} as const;
```

---

## staleTime por Dominio

| Query | staleTime | Justificación |
|-------|-----------|---------------|
| Balance USDC / Escrow | `5_000` | Cambia con cada depósito/duel |
| Duel activo | `5_000` | VRF puede resolver en segundos |
| Historial duels | `60_000` | Datos históricos estables |
| Transacciones | `60_000` | Inmutables una vez confirmadas |
| Config / fee tiers | `5 * 60_000` | Rara vez cambia |

---

## Queries

### queryOptions() — config reutilizable tipada

```ts
// wallet/queries.ts
import { queryOptions } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { fetchUsdcBalance } from "./api";

// Compartir entre useQuery (cliente) y prefetchQuery (servidor)
export const usdcBalanceOptions = (address: string) =>
  queryOptions({
    queryKey: queryKeys.wallet.balance(address),
    queryFn: () => fetchUsdcBalance(address), // retorna string (USDC 6 decimales)
    staleTime: 5_000,
    enabled: !!address,
  });
```

### useQuery — balance con polling

```ts
// wallet/hooks/use-usdc-balance.ts
import { useQuery } from "@tanstack/react-query";
import { usdcBalanceOptions } from "../queries";

export function useUsdcBalance(address: string | undefined) {
  return useQuery({
    ...usdcBalanceOptions(address ?? ""),
    enabled: !!address,
    // Polling cada 10s cuando hay address
    refetchInterval: address ? 10_000 : false,
  });
}

// Uso: data es string "1000000" (1 USDC, 6 decimales) — NUNCA float
```

### useQuery — duel con enabled (query dependiente)

```ts
// duels/hooks/use-duel-status.ts
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { fetchDuelStatus } from "../api";

export function useDuelStatus(duelId: string | null) {
  return useQuery({
    queryKey: queryKeys.duels.detail(duelId ?? ""),
    queryFn: () => fetchDuelStatus(duelId!),
    enabled: !!duelId, // No ejecuta hasta tener duelId
    staleTime: 5_000,
    refetchInterval: (query) => {
      // Detener polling cuando el duel se resuelve
      const data = query.state.data;
      return data?.status === "resolved" ? false : 5_000;
    },
  });
}
```

---

## Mutations

### Depósito con invalidación

```ts
// Patrón base — mutationFn + onSuccess invalida balance/escrow/transactions
return useMutation({
  mutationKey: ["deposit", address], // requerido para useMutationState
  mutationFn: (amountUsdc: string) => executeDeposit(address, amountUsdc),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance(address) });
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all });
  },
});
```

Versión completa con `onMutate` optimista (deposit + withdraw): [references/optimistic-updates.md](references/optimistic-updates.md).

### Retiro — optimistic update

Ver patrón completo con rollback en `references/optimistic-updates.md`.

> **Cuándo usar caché vs. UI-level**: Si el dato optimista se muestra en un solo lugar, usar `mutation.variables` + `mutation.isPending` directamente en el componente — sin `setQueryData`, sin rollback manual. Si se muestra en múltiples lugares (header balance + modal + historial), usar `onMutate` + `setQueryData`. CryptoDuels: los balances de wallet se muestran en múltiples puntos → siempre cache-level.

Estructura clave:
1. `onMutate`: `cancelQueries` → snapshot `getQueryData` → `setQueryData` optimista → `return { previousEscrow }`
2. `onError`: `setQueryData(context.previousEscrow)` para rollback
3. `onSettled`: `invalidateQueries` siempre (confirma estado real del servidor)

```ts
// Patrón condensado — ver references/ para ejemplo completo
return useMutation({
  mutationFn: (amountUsdc: string) => executeWithdraw(address, amountUsdc),
  onMutate: async (amountUsdc) => {
    await queryClient.cancelQueries({ queryKey: queryKeys.wallet.escrow(address) });
    const previousEscrow = queryClient.getQueryData<string>(queryKeys.wallet.escrow(address));
    if (previousEscrow) {
      queryClient.setQueryData(queryKeys.wallet.escrow(address),
        (BigInt(previousEscrow) - BigInt(amountUsdc)).toString());
    }
    return { previousEscrow };
  },
  onError: (_err, _vars, context) => {
    if (context?.previousEscrow)
      queryClient.setQueryData(queryKeys.wallet.escrow(address), context.previousEscrow);
  },
  onSettled: () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance(address) });
  },
});
```

---

## Server-Side Prefetching

Pattern: Server Component calls `void queryClient.prefetchQuery(queryOptions)` (no await = streaming), wraps in `<HydrationBoundary state={dehydrate(queryClient)}>`, client uses same `queryOptions()` factory — no loading flash.

Full implementation with Next.js 16 `params` async and `DashboardClient` example: [references/advanced-patterns.md](references/advanced-patterns.md).

---

## Suspense + React 19 (estable en v5)

`useSuspenseQuery` es la API estable para Suspense. Úsala cuando quieras pausar el render hasta que los datos estén listos (ej: detalle de duel) en vez de gestionar `isPending`/`isError` manualmente.

```ts
// duels/hooks/use-duel-suspense.ts
export function useDuelSuspense(duelId: string) {
  const { data } = useSuspenseQuery({
    queryKey: queryKeys.duels.detail(duelId),
    queryFn: () => fetchDuelStatus(duelId),
    staleTime: 5_000,
  });
  return data; // data siempre definida — Suspense/ErrorBoundary del padre gestionan estados
}
```

**Reglas:**
- `useSuspenseQuery` requiere `<Suspense>` boundary arriba; sin él React 19 lanza warning
- NO acepta `enabled: false` — usar `useQuery` cuando el dato pueda no estar disponible (ej: address opcional)
- Pareja: `useSuspenseInfiniteQuery` y `useSuspenseQueries`
- Wagmi: tras eliminar el flag `suspense`, usa `useSuspenseQuery` con los `queryKey`/`queryOptions` de `wagmi/query`

### Streaming SSR experimental — alternativa a HydrationBoundary

Para Next.js 16 hay `@tanstack/react-query-next-experimental` con el componente `ReactQueryStreamedHydration`. Llamar `useSuspenseQuery` directamente en Client Components y los datos llegan streamed conforme se resuelven los Suspense boundaries — sin `prefetchQuery` manual ni `dehydrate`.

**Tradeoff:** más simple en Client Components, pero "experimental" (cambios sin semver). Para CryptoDuels seguimos con el patrón `HydrationBoundary` estable documentado en `references/advanced-patterns.md`.

---

## useMutationState — pending states compartidos

Útil para mostrar "depósito en curso" en headers/lobby sin levantar estado global ni pasar props. Lee del `MutationCache` global filtrando por `mutationKey`.

```ts
// wallet/hooks/use-pending-deposits.ts
export function usePendingDeposits(address: string) {
  return useMutationState({
    filters: { mutationKey: ["deposit", address], status: "pending" },
    select: (mutation) => mutation.state.variables as string,
  }); // string[] de amounts pendientes
}
```

Para que funcione, `useDeposit` debe declarar `mutationKey: ["deposit", address]`.

**Cuándo usarlo:** lobby header mostrando "1 depósito procesando", botón global de "ver pendientes". **Cuándo NO:** lógica de negocio dentro del flujo de mutación — para eso usa el callback de `useMutation` directamente.

---

## Wagmi v2 Coordination

Wagmi v2 declara `@tanstack/react-query` como **peer dependency obligatoria** (no bundleada). La versión instalada localmente es la única — Wagmi delega cache/lifecycle a tu `QueryClientProvider`. Por eso bumping de Wagmi puede arrastrar bumping de TanStack Query: revisa el peer range del Wagmi instalado antes de pinear versiones.

> **CryptoDuels:** un único `QueryClient` para todo (Wagmi + queries propias). NO crear un client separado dentro de `WagmiProvider` — comparten cache.
>
> **BigInt + structuralSharing (wevm/wagmi #4233)**: Wagmi activa `structuralSharing` por defecto, que requiere datos JSON-serializables. Si cualquier `queryFn` retorna `BigInt`, todas las queries pueden romperse en dev. Fix: añadir `structuralSharing: false` al `QueryClient` default o asegurarse de que todos los `queryFn` retornan `string` (no `BigInt` raw). CryptoDuels ya usa `string` para USDC — esta convención evita el bug.

Wagmi v2 usa TanStack Query internamente. **No duplicar** lo que Wagmi ya provee.

```ts
// useBalance → useQuery (queryKey expuesto) | useWriteContract → useMutation (mutationKey expuesto)
import { useBalance, useReadContract, useWriteContract } from "wagmi";
```

### Regla: qué usar para qué

| Dato | Herramienta | Por qué |
|------|-------------|---------|
| Balance nativo RON | `useBalance` (Wagmi) | Ya optimizado para Ronin |
| Balance USDC on-chain | `useReadContract` (Wagmi) | Lee contrato directamente |
| Escrow en Vault | `useReadContract` (Wagmi) | Lee contrato Vault |
| Historial off-chain | `useQuery` (TanStack) | API propia, no on-chain |
| Estado duel off-chain | `useQuery` (TanStack) | Worker API / WS |
| Approve USDC | `useWriteContract` (Wagmi) | Escribe contrato |

### Invalidar queries Wagmi desde lógica propia

```ts
import { readContractQueryKey } from "wagmi/query";
const invalidateEscrow = () => queryClient.invalidateQueries({
  queryKey: readContractQueryKey({ address: VAULT_ADDRESS, abi: VAULT_ABI, functionName: "escrowBalance", args: [address] }),
});
```

### Sincronización WebSocket → Query Cache

Pass an `onMessage` callback to the WS hook — NEVER `useEffect` + `lastMessage`. On `DUEL_RESOLVED`: invalidate `duels.detail`, `wallet.escrow`, `duels.history`. On `MATCH_FOUND`: invalidate `duels.active`.

Full `useWsSyncQueries` implementation: [references/advanced-patterns.md](references/advanced-patterns.md).

---

## Pagination — useInfiniteQuery

Use cursor-based pagination (`initialPageParam: undefined`, `getNextPageParam: (page) => page.nextCursor ?? undefined`). Flatten: `data.pages.flatMap(p => p.duels)`. Full `useDuelHistory` hook: [references/advanced-patterns.md](references/advanced-patterns.md).

---

## Error Handling

```tsx
// components/query-error-boundary.tsx
'use client';

import { unstable_catchError as catchError, type ErrorInfo } from 'next/error';
import { QueryErrorResetBoundary } from '@tanstack/react-query';

function QueryErrorFallback(
  props: { title?: string },
  { unstable_retry: retry }: ErrorInfo,
) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <div role="alert">
          <p>{props.title ?? 'Error cargando datos'}</p>
          <button
            type="button"
            onClick={() => {
              reset();  // clear TanStack Query error state
              retry();  // re-fetch server data + re-render
            }}
          >
            Reintentar
          </button>
        </div>
      )}
    </QueryErrorResetBoundary>
  );
}

export const QueryBoundary = catchError(QueryErrorFallback);
```

### Retry config por query

```ts
// No reintentar errores 4xx (auth, not found) — sólo errores de red
queryOptions({
  queryKey: [...],
  queryFn: ...,
  retry: (failureCount, error) => {
    if (error instanceof ApiError && error.status < 500) return false;
    return failureCount < 2;
  },
});
```

---

## Streaming Queries — experimental

`experimental_streamedQuery`: `queryFn` basado en `AsyncIterable` para streams de chunks (LLMs, feeds real-time). **NO usar para datos on-chain** — allí es polling/invalidación.

Implementación completa, opciones de `refetchMode` y guía CryptoDuels: [references/streaming-query.md](references/streaming-query.md).

---

## Suspense + Wagmi — useSuspenseQuery con helpers

Wagmi v2 eliminó el flag `suspense`. La vía correcta es `useSuspenseQuery` + helpers de `wagmi/query`:

```ts
import { useSuspenseQuery } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getBalanceQueryOptions } from "wagmi/query";

export function useRonBalanceSuspense(address: string) {
  const config = useConfig();
  return useSuspenseQuery(getBalanceQueryOptions(config, { address }));
}
```

**Reglas:** siempre usar helpers de `wagmi/query`; `useSuspenseQuery` requiere `<Suspense>` boundary; no combinar con `enabled: false`.

Ejemplo completo con `<Suspense>` boundary y USDC: [references/advanced-patterns.md](references/advanced-patterns.md).

---

## Anti-Patterns

| Anti-pattern | Correcto |
|---|---|
| `useEffect` + `useState` para fetch | `useQuery` siempre |
| `useEffect` + `lastMessage` para WS sync | Callback `onMessage` pasado al hook WS (event-driven) |
| `queryKey: ["balance"]` (sin address) | `queryKey: ["wallet", "balance", address]` (específico) |
| USDC como `number` o `float` | USDC como `string` BigInt serializado |
| `invalidateQueries()` sin queryKey | Siempre scope específico, nunca invalidar todo |
| `staleTime: 0` en producción | Define staleTime según dominio |
| Dos hooks para el mismo dato | Un `queryOptions()` compartido |
| `setQueryData` sin `cancelQueries` previo | Siempre cancelar antes de update optimista |
| Wagmi + TanStack para mismo dato on-chain | Usar Wagmi; TanStack para off-chain |
| `useSuspenseQuery` sin Suspense boundary | Envolver en `<Suspense>` arriba del componente |
| `useSuspenseQuery` con `enabled: false` | Usar `useQuery` cuando el dato puede no existir |
| `QueryClient` separado dentro de `WagmiProvider` | Un único client compartido para Wagmi + queries propias |
| Cache-level optimistic cuando dato se muestra en 1 lugar | Usar `mutation.variables` + `isPending` directamente |
| `BigInt` raw en `queryFn` con Wagmi | Retornar `string` siempre — `structuralSharing` requiere JSON-serializable |
| Reimplementar queryKey de Wagmi hooks manualmente | Usar helpers de `wagmi/query` (`getBalanceQueryOptions`, `getReadContractQueryOptions`) |
| `experimental_streamedQuery` para datos on-chain | Sólo para streams de chunks (LLM, feed async) — on-chain usa polling/invalidación |

---

## Decision Tree

```
¿El dato es on-chain (balance, contrato)?
  → Usa useReadContract / useBalance (Wagmi) — no duplicar

¿El dato viene de nuestra API / worker?
  → useQuery con queryOptions()

¿Necesitas el dato en el servidor para SEO / no-loading?
  → prefetchQuery en Server Component + HydrationBoundary

¿Es una operación de escritura?
  → useMutation
  → ¿Afecta UI inmediatamente? → onMutate optimistic + onError rollback

¿Lista potencialmente larga (historial)?
  → useInfiniteQuery

¿Wagmi hook ya existe para este dato?
  → Usarlo. No reimplementar.

¿Necesitas Suspense con hook Wagmi?
  → useSuspenseQuery + getBalanceQueryOptions/getReadContractQueryOptions de wagmi/query

¿El dato llega como stream de chunks (LLM, feed real-time)?
  → experimental_streamedQuery (NO para on-chain — usar polling/invalidación)
```
