# TanStack Query + WebSocket Integration — CryptoDuels

> Loaded from `websocket-client-react`. Read this file when implementing or tuning the bridge
> between WebSocket server-push messages and TanStack Query cache.
>
> Prerequisite: `tanstack-query` skill (v5 API, optimistic updates, mutation semantics).

---

## 1. Division of State

Two orthogonal state categories live in WebSocketProvider:

| Category | Store | Examples | Why |
|----------|-------|----------|-----|
| **Ephemeral UI** | `useReducer` (gameReducer) | `queuePosition`, `activeDuelId`, `connectionState` | Transient; no need to cache; lost on reconnect is fine |
| **Server-side** | TanStack Query cache | `balance`, `duelHistory`, `playerProfile` | Canonical source is the server; WS is a freshness signal, not the source of truth |

The rule: if losing the value on page refresh is acceptable and it has no REST endpoint, use `useReducer`. Otherwise, use TanStack Query and let WS messages invalidate or update the cache.

---

## 2. Full Message → Strategy Table

| `msg.type` | Strategy | Query key |
|------------|----------|-----------|
| `auth_ok` | `invalidateQueries` | `['player', address]` |
| `duel_matched` | `setQueryData` (inject immediately, no network) | `['duel', msg.duelId]` |
| `duel_resolved` | `invalidateQueries` (both duel and balance) | `['duel', duelId]`, `['balance', address]` |
| `balance.update` (if added to protocol) | `invalidateQueries` | `['balance', address]` |
| `error` with `code: 'INSUFFICIENT_BALANCE'` | `invalidateQueries` | `['balance', address]` |
| `queued` | `useReducer` (queuePosition) | — |
| `pong` | No-op | — |
| `nonce` | Hook internal (SIWE flow) | — |

**General rule:** use `setQueryData` when the WS payload IS the full server response (avoiding a redundant refetch). Use `invalidateQueries` when the WS message means "something changed — go check". Default to `invalidateQueries` when unsure.

---

## 3. Implementation Pattern

```typescript
// apps/web/src/ws/WebSocketProvider.tsx (extended version)
"use client";
import { createContext, useCallback, useContext, useReducer } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { useWebSocket } from "./hooks/useWebSocket";
import type { ClientMessage, ServerMessage } from "@cryptoduels/shared";

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const { address } = useAccount();
  const queryClient = useQueryClient();
  const [gameState, dispatch] = useReducer(gameReducer, initialGameState);

  const handleMessage = useCallback((msg: ServerMessage) => {
    // Step 1 — ephemeral UI state
    dispatch({ type: "WS_MESSAGE", payload: msg });

    // Step 2 — server-side cache signals
    switch (msg.type) {
      case "auth_ok":
        queryClient.invalidateQueries({ queryKey: ["player", address] });
        break;

      case "duel_matched":
        // Inject immediately — avoid waiting for refetch on critical UX path
        queryClient.setQueryData(["duel", msg.duelId], {
          id: msg.duelId,
          opponent: msg.opponent,
          status: "active",
        });
        break;

      case "duel_resolved":
        queryClient.invalidateQueries({ queryKey: ["duel", msg.duelId] });
        queryClient.invalidateQueries({ queryKey: ["balance", address] });
        break;

      case "error":
        if (msg.code === "INSUFFICIENT_BALANCE") {
          queryClient.invalidateQueries({ queryKey: ["balance", address] });
        }
        break;
    }
  }, [queryClient, address]);

  const { state, send } = useWebSocket({
    url: process.env.NEXT_PUBLIC_WS_URL!,
    onMessage: handleMessage,
  });

  return (
    <WsContext.Provider value={{ state, send, ...gameState }}>
      {children}
    </WsContext.Provider>
  );
}
```

---

## 4. setQueryData vs invalidateQueries — Decision Flowchart

```
WS message arrives
       │
       ▼
Does the payload contain the complete updated entity?
  YES → setQueryData(queryKey, payload)   // No network call
  NO  → invalidateQueries(queryKey)       // Marks stale, refetches
              │
              ▼
         Is the component currently mounted and subscribed?
           YES → background refetch fires immediately
           NO  → refetch fires next time component mounts (lazy)
```

**Caveat with `setQueryData`:** the shape injected must match exactly what the REST endpoint returns. If they diverge (e.g. the REST endpoint returns extra fields), the cache will have a partial entry and the next refetch may cause a visual flicker. Prefer `invalidateQueries` when the WS payload is a subset of the full entity.

---

## 5. Backpressure — Throttling Rapid Invalidations

When the server emits multiple messages in a burst (e.g. a multi-duel settlement resolving sequentially), calling `invalidateQueries` for each message fires N parallel refetches.

TanStack Query v5 handles this gracefully by default (`cancelRefetch: true`) — each `invalidateQueries` call cancels the in-flight refetch and starts a new one. However, for bursts >10/s you can add a debounce in userland:

```typescript
const invalidateBalanceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

function debounceInvalidateBalance() {
  if (invalidateBalanceRef.current) clearTimeout(invalidateBalanceRef.current);
  invalidateBalanceRef.current = setTimeout(() => {
    queryClient.invalidateQueries({ queryKey: ["balance", address] });
  }, 100); // 100ms debounce — coalesce burst into single refetch
}
```

Use `refetchType: 'none'` + `refetchInterval` for cases where you want to mark-stale without triggering an immediate refetch (e.g. metrics that refresh on a schedule regardless):

```typescript
queryClient.invalidateQueries({
  queryKey: ["leaderboard"],
  refetchType: "none", // mark stale but do not refetch now
});
```

---

## 6. Optimistic Updates via WS Correlation

For actions with a correlationId round-trip (join_queue → queued), TanStack Query's `useMutation` handles the optimistic update lifecycle better than the WS handler:

```typescript
const joinQueueMutation = useMutation({
  mutationFn: () => {
    const id = crypto.randomUUID();
    send({ type: "join_queue", gameType: 1, tierId: 0, correlationId: id });
    return waitForCorrelatedResponse(id, 5_000); // resolve on `queued` msg
  },
  onMutate: () => {
    // optimistic: set queuePosition = "pending"
    dispatch({ type: "OPTIMISTIC_QUEUE" });
  },
  onError: () => {
    dispatch({ type: "QUEUE_ROLLBACK" });
  },
});
```

This pattern bridges WS fire-and-forget with TanStack Query's mutation lifecycle. `waitForCorrelatedResponse` is a Promise that resolves when the `queued` message with the matching `correlationId` arrives in the WS handler.

---

## 7. Known Tradeoffs

| Tradeoff | Notes |
|----------|-------|
| `setQueryData` shape drift | If REST and WS payloads diverge, prefer `invalidateQueries` |
| `invalidateQueries` adds a REST round-trip | Acceptable for `balance` — adds ~200ms but ensures consistency |
| `useQueryClient()` in WebSocketProvider | Requires `<QueryClientProvider>` to wrap `<WebSocketProvider>` in app layout |
| WS messages as single source of truth | Don't bypass REST entirely — WS connection can be lost; REST is the fallback |

---

## References

- TanStack Query v5.100.10 `invalidateQueries` API: https://tanstack.com/query/v5/docs/reference/QueryClient
- "Using WebSockets with React Query" by Dominik Dorfmeister (tkdodo): https://tkdodo.eu/blog/using-web-sockets-with-react-query
- `tanstack-query` skill (project) — full v5 patterns, optimistic updates, prefetching
- `idempotency-patterns` skill — correlationId scope, retry-safe operations
- `ws-protocol` skill — server-side message buffering, seq replay
