# TanStack Query — Advanced Patterns

## Suspense + Wagmi v2 — useSuspenseQuery con helpers

Desde que Wagmi v2 eliminó el flag `suspense` de sus hooks, la vía correcta es `useSuspenseQuery` con helpers de `wagmi/query`:

```ts
// Suspense con balance nativo RON (Wagmi helper)
import { useSuspenseQuery } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getBalanceQueryOptions } from "wagmi/query";

export function useRonBalanceSuspense(address: string) {
  const config = useConfig();
  // getBalanceQueryOptions genera queryKey + queryFn compatibles con Wagmi
  return useSuspenseQuery(
    getBalanceQueryOptions(config, { address }),
  );
  // data siempre definida — Suspense boundary del padre gestiona loading
}
```

```tsx
// Uso en componente con Suspense boundary
import { Suspense } from "react";
import { Skeleton } from "@/ui/skeleton";

export function RonBalanceDisplay({ address }: { address: string }) {
  return (
    <Suspense fallback={<Skeleton className="h-4 w-20" />}>
      <RonBalanceInner address={address} />
    </Suspense>
  );
}

function RonBalanceInner({ address }: { address: string }) {
  const { data } = useRonBalanceSuspense(address);
  return <span>{data.formatted} RON</span>;
}
```

**Reglas:**
- `getBalanceQueryOptions` / `getReadContractQueryOptions` de `wagmi/query` — siempre usar helpers, no reimplementar queryKey de Wagmi
- `useSuspenseQuery` requiere `<Suspense>` boundary — sin él React 19 lanza warning en desarrollo
- NO mezclar: si usas Suspense para un dato, todos los datos del componente deben estar bajo el mismo boundary o boundaries separados
- Para USDC balance on-chain: `getReadContractQueryOptions(config, { address: USDC_ADDRESS, abi: ERC20_ABI, functionName: "balanceOf", args: [address] })`

---

Extended patterns for server-side prefetching, WebSocket sync, and pagination. Load when implementing these specific features.

## Server-Side Prefetching (HydrationBoundary)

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

**Rules:**
- Use `void queryClient.prefetchQuery()` (no await) for streaming — data arrives as ready
- Server Component creates fresh `getQueryClient()` per request (no shared state between users)
- `queryOptions()` factory shared between server prefetch and client `useQuery` — same key and fetcher

---

## WebSocket → Query Cache Sync

Event-driven invalidation — NEVER `useEffect` + `lastMessage`.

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

**Rules:**
- NEVER `useEffect` + `lastMessage` for WS sync — use `onMessage` callback on the WS hook
- WS hook manages the subscription with `useMountEffect` internally
- Always scope `invalidateQueries` to specific queryKeys — never invalidate everything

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

**Rules:**
- `initialPageParam: undefined` for cursor-based pagination (not page numbers)
- `getNextPageParam` returns `undefined` to signal end of list (not `null`)
- Use cursor-based pagination for duel history — stable across inserts
- Flatten pages: `data.pages.flatMap(p => p.items)` for flat list rendering
