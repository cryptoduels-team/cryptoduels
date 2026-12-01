# TanStack Query — Advanced Patterns

Extended patterns for server-side prefetching, WebSocket sync, and pagination. Load when implementing these specific features.

## Server-Side Prefetching (HydrationBoundary)

```tsx
// app/dashboard/page.tsx  (Server Component)
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import getQueryClient from "@/shared/lib/get-query-client";
import { usdcBalanceOptions } from "@/wallet/queries";
import { DashboardClient } from "./dashboard-client";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = await params;
  const queryClient = getQueryClient();

  // Sin await = streaming (Next.js 16 + TanStack Query v5.102+)
  // El cliente recibe datos en cuanto están listos
  // OJO: query() rechaza, prefetchQuery nunca lo hacía → .catch(noop) obligatorio
  void queryClient.query(usdcBalanceOptions(address)).catch(noop);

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
- Use `void queryClient.query(...).catch(noop)` (no await) for streaming — data arrives as ready. `prefetchQuery` está deprecado y su reemplazo **sí** rechaza.
- Server Component creates fresh `getQueryClient()` per request (no shared state between users)
- `queryOptions()` factory shared between server prefetch and client `useQuery` — same key and fetcher

---

## WebSocket → Query Cache Sync

Event-driven invalidation — NEVER `useEffect` + `lastMessage`.

```ts
// duels/hooks/use-ws-sync.ts
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/shared/lib/query-keys";
import { useWebSocket } from "@/ws/hooks/use-websocket";
import type { WsMessage } from "@/shared/types/ws";

export function useWsSyncQueries(address: string) {
  const queryClient = useQueryClient();

  // Event-driven: el callback se ejecuta cuando llega un mensaje WS
  // NO useEffect — el WebSocket hook invoca onMessage directamente.
  // Sin useCallback: React Compiler activo en apps/web lo prohíbe y memoiza el closure.
  const handleWsMessage = (msg: WsMessage) => {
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
  };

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
import { queryKeys } from "@/shared/lib/query-keys";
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

---

## Streaming SSR — getQueryClient con dehydrate options (v5.101+)

Para usar `ReactQueryStreamedHydration` con `@tanstack/react-query-next-experimental`:

```ts
// apps/web/src/shared/lib/get-query-client.ts — cache() de React, uno por request
import {
  QueryClient,
  environmentManager,
  defaultShouldDehydrateQuery,
} from "@tanstack/react-query";

let browserQueryClient: QueryClient | undefined;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 60 * 1000 },
      dehydrate: {
        // Incluir queries pending en dehydration para streaming
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
        // No redactar errores — Next.js los usa para detectar dynamic pages
        shouldRedactErrors: () => false,
      },
    },
  });
}

export function getQueryClient() {
  if (environmentManager.isServer()) return makeQueryClient();
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}
```

**Providers:**

```tsx
// app/providers.tsx
"use client";
import {
  QueryClientProvider,
  environmentManager,
} from "@tanstack/react-query";
import { ReactQueryStreamedHydration } from "@tanstack/react-query-next-experimental";
import getQueryClient from "@/shared/lib/get-query-client";

export function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  return (
    <QueryClientProvider client={queryClient}>
      <ReactQueryStreamedHydration>{children}</ReactQueryStreamedHydration>
    </QueryClientProvider>
  );
}
```

> **Nota:** `environmentManager.isServer()` reemplaza `typeof window === 'undefined'` (v5.101, reemplaza deprecated `isServer` export).

---

## RSC prefetch — WalletPage (snippet original de SKILL.md)

```ts
// Server Component (Next.js 16 RSC)
import { dehydrate, HydrationBoundary, noop } from "@tanstack/react-query";
import { usdcBalanceOptions } from "@/shared/lib/query-options";

export default async function WalletPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const queryClient = getQueryClient(); // cache() de React — uno por request
  void queryClient.query(usdcBalanceOptions(address)).catch(noop); // no await = streaming
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletContent address={address} />
    </HydrationBoundary>
  );
}
