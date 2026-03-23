---
name: tanstack-query
description: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination. Triggers on useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic, prefetch, HydrationBoundary, queryOptions.
---

> Verificado: 2026-03-23. Proyecto usa `@tanstack/react-query@^5`, Next.js 16 App Router, Wagmi v2.

## Context Economy

> **Lazy-load rule**: Sólo cargar `references/optimistic-updates.md` cuando implementes optimistic updates complejos con rollback. El SKILL.md cubre el 90% de los casos.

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

```tsx
// app/layout.tsx
import { Providers } from "./providers";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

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
// wallet/hooks/use-deposit.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { executeDeposit } from "../api";

export function useDeposit(address: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (amountUsdc: string) => executeDeposit(address, amountUsdc),
    onSuccess: () => {
      // Invalidar balance y escrow tras depósito confirmado
      queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance(address) });
      queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all });
    },
    onError: (error) => {
      console.error("[deposit] Error:", error);
    },
  });
}
```

### Retiro — optimistic update

Ver patrón completo con rollback en `references/optimistic-updates.md`.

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

### Server Component → prefetch → HydrationBoundary

```tsx
// app/dashboard/page.tsx  (Server Component)
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query-client";
import { usdcBalanceOptions } from "@/wallet/queries";
import { DashboardClient } from "./dashboard-client";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = await params;
  const queryClient = getQueryClient();

  // Sin await = streaming (Next.js 16 + TanStack Query v5.40+)
  // El cliente recibe datos en cuanto están listos
  void queryClient.prefetchQuery(usdcBalanceOptions(address));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <DashboardClient address={address} />
    </HydrationBoundary>
  );
}
```

```tsx
// app/dashboard/dashboard-client.tsx
"use client";
import { useQuery } from "@tanstack/react-query";
import { usdcBalanceOptions } from "@/wallet/queries";

export function DashboardClient({ address }: { address: string }) {
  // Datos pre-hidratados desde el servidor — sin loading inicial
  const { data: balance } = useQuery(usdcBalanceOptions(address));
  return <div>Balance: {balance}</div>;
}
```

---

## Wagmi v2 Coordination

Wagmi v2 usa TanStack Query internamente. **No duplicar** lo que Wagmi ya provee.

```ts
// Wagmi hooks = TanStack queries bajo el capó
import { useBalance, useReadContract } from "wagmi";

// useBalance es un useQuery — tiene queryKey expuesto
// useWriteContract es un useMutation — tiene mutationKey expuesto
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
// readContractQueryKey de "wagmi/query" permite invalidar precisamente
import { readContractQueryKey } from "wagmi/query";
const invalidateEscrow = () =>
  queryClient.invalidateQueries({
    queryKey: readContractQueryKey({ address: VAULT_ADDRESS, abi: VAULT_ABI,
      functionName: "escrowBalance", args: [address] }),
  });
```

### Sincronización WebSocket → Query Cache

El hook `useWebSocket` acepta un callback `onMessage` — la invalidación se hace
event-driven, NO con useEffect observando `lastMessage`.

```ts
// duels/hooks/use-ws-sync.ts
import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useWebSocket } from "@/ws/hooks/use-websocket";
import type { WsMessage } from "@/shared/types/ws";

export function useWsSyncQueries(address: string) {
  const queryClient = useQueryClient();

  // Event-driven: el callback se ejecuta cuando llega un mensaje WS
  // NO useEffect — el WebSocket hook invoca onMessage directamente
  const handleWsMessage = useCallback(
    (msg: WsMessage) => {
      switch (msg.type) {
        case "DUEL_RESOLVED":
          queryClient.invalidateQueries({ queryKey: queryKeys.duels.detail(msg.duelId) });
          queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
          queryClient.invalidateQueries({ queryKey: queryKeys.duels.history(address) });
          break;
        case "MATCH_FOUND":
          queryClient.invalidateQueries({ queryKey: queryKeys.duels.active(address) });
          break;
      }
    },
    [address, queryClient],
  );

  // useWebSocket registra el callback internamente via useMountEffect
  useWebSocket({ onMessage: handleWsMessage });
}
```

**Regla**: NUNCA `useEffect` + `lastMessage` para reaccionar a WS. Usar callback
`onMessage` pasado al hook de WebSocket. El hook gestiona la suscripción con
`useMountEffect` internamente.

---

## Pagination — useInfiniteQuery

```ts
// duels/hooks/use-duel-history.ts
import { useInfiniteQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { fetchDuelHistory } from "../api";

const PAGE_SIZE = 20;

export function useDuelHistory(address: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.duels.history(address),
    queryFn: ({ pageParam }) =>
      fetchDuelHistory(address, { cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 60_000,
    enabled: !!address,
  });
}

// Uso:
// const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useDuelHistory(address)
// data.pages.flatMap(p => p.duels)
```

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
```
