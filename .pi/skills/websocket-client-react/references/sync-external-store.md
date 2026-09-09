# useSyncExternalStore + AbortSignal — Concurrent-safe WebSocket subscription

> Loaded from `websocket-client-react`. This file documents the React 19 canonical pattern for subscribing to a WebSocket WITHOUT tearing in concurrent rendering, plus the AbortSignal bridge for clean lifecycle. Read this when:
>
> - You see stale messages or inconsistent state across components in the same render
> - You want per-component subscriptions (some components want all messages, others only `duel_*`)
> - You're integrating with `<Suspense>` and need to understand boundaries
> - You're cleaning up a WebSocket from a non-React owner (worker, route guard, AbortSignal-aware library)

---

## 1. The tearing problem with useEffect + useState

The `useWebSocket` hook in this skill stores the connection in a `ref` and tracks state with `useState`. That works for single-component cases, but in concurrent rendering React may pause mid-render. If the WebSocket fires `onmessage` between the pause and resume, two things happen:

1. The batched re-render reads the old value (snapshot during pause).
2. After commit, React sees stale data and may re-render again.

Result: **tearing** — different components in the same commit see different snapshots.

For CryptoDuels MVP, this is mostly invisible (low message rate, simple consumers). It becomes a bug when:

- Multiple components subscribe to the same WS state (e.g. `<DuelView>` and `<ConnectionBadge>` both read `activeDuelId`)
- Server messages arrive faster than 1-per-frame (rare with our protocol, but possible for `pong`/`heartbeat` storms)
- A `<Suspense>` boundary suspends — when it resumes, the snapshot may have moved

`useSyncExternalStore` is the React-blessed fix: it guarantees React reads a consistent snapshot per render pass, even in Concurrent Mode.

---

## 2. The pattern: WebSocket store + useSyncExternalStore

This is an OPTIONAL upgrade over the default hook. Use it when the conditions in §1 apply.

```typescript
// apps/web/src/ws/store/wsStore.ts
import type { ServerMessage } from "@cryptoduels/shared";

type Listener = () => void;

interface WsStoreState {
  connectionState: "connecting" | "authenticating" | "connected" | "reconnecting" | "disconnected";
  lastMessage: ServerMessage | null;
  messageCount: number;
}

const state: WsStoreState = {
  connectionState: "disconnected",
  lastMessage: null,
  messageCount: 0,
};
const listeners = new Set<Listener>();

export const wsStore = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot() {
    return state;
  },
  getServerSnapshot() {
    // SSR snapshot — always disconnected on server
    return { connectionState: "disconnected" as const, lastMessage: null, messageCount: 0 };
  },
  // Mutators — called from useWebSocket internals
  setConnectionState(s: WsStoreState["connectionState"]) {
    state.connectionState = s;
    listeners.forEach((l) => l());
  },
  receiveMessage(msg: ServerMessage) {
    state.lastMessage = msg;
    state.messageCount += 1;
    listeners.forEach((l) => l());
  },
};
```

```typescript
// apps/web/src/ws/hooks/useWsState.ts
"use client";
import { useSyncExternalStore } from "react";
import { wsStore } from "../store/wsStore";

export function useWsConnectionState() {
  return useSyncExternalStore(
    wsStore.subscribe,
    () => wsStore.getSnapshot().connectionState,
    () => "disconnected" as const,
  );
}

export function useLastWsMessage() {
  return useSyncExternalStore(
    wsStore.subscribe,
    () => wsStore.getSnapshot().lastMessage,
    () => null,
  );
}
```

### Per-component selectors

The win is **per-selector subscriptions**: a component using `useWsConnectionState` only re-renders on connection-state changes, not on every incoming message. That matters because the alternative (`useContext` with the full state object) re-renders all consumers on every change.

### Stable subscribe + getSnapshot

`subscribe` and `getSnapshot` MUST be stable references. Define them at module scope (as above) — NOT inline inside the hook. Inline definitions create a new function each render and React will resubscribe every time, defeating the point.

If you need parameterized selectors (e.g. `useDuelState(duelId)`), wrap with `useCallback` and pass the SAME deps:

```typescript
const subscribe = useCallback((listener: () => void) => wsStore.subscribe(listener), []);
const getSnapshot = useCallback(() => wsStore.getSnapshot().duels[duelId], [duelId]);
return useSyncExternalStore(subscribe, getSnapshot);
```

---

## 3. Performance tiers by message rate

The chosen pattern depends on message frequency. Profile before deciding.

| Message rate | Pattern | Why |
|--------------|---------|-----|
| **< 1 msg/sec** | `useState` in the hook (current default) | React handles it fine, no tearing risk in practice |
| **1–50 msg/sec** | `useSyncExternalStore` + module-scope store | Per-selector subscriptions, no tearing |
| **> 50 msg/sec** | `useSyncExternalStore` + ref buffer + flush every 100ms | Avoid render thrashing; batch into one update per frame |
| **> 200 msg/sec** | Bypass React entirely, write to DOM via refs | React render cost dominates; use imperative updates for hot paths |

CryptoDuels expected rate: **< 5 msg/sec per player** (`pong` every 30s, queue updates, duel events). Stick with `useState` until profiling shows otherwise.

---

## 4. AbortSignal bridge for WebSocket cleanup

`WebSocket` predates `AbortSignal` and does NOT accept a signal in its constructor. The standard 2026 pattern is to bridge them manually:

```typescript
function abortableWebSocket(url: string, signal: AbortSignal): WebSocket {
  // Edge case: signal already aborted before WS creation
  if (signal.aborted) {
    const ws = new WebSocket(url);
    ws.close(1000, "aborted");
    return ws;
  }

  const ws = new WebSocket(url);

  // Bridge: when signal fires, close the socket
  signal.addEventListener("abort", () => {
    if (ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
      ws.close(1000, signal.reason ?? "aborted");
    }
  }, { once: true });

  return ws;
}
```

### Why useful for `useWebSocket`

The hook's current cleanup uses `wsRef.current?.close(1000, "unmount")` in the effect's return. That works, but couples cleanup to React's lifecycle.

With AbortSignal, you can:

1. **Cancel from outside React** — a route guard, a SIWE re-auth flow, a global "log out" handler can all `controller.abort()` and the WS closes cleanly without touching React state.
2. **Compose multiple cancel sources** — `AbortSignal.any([userLogoutSignal, navigationSignal, unmountSignal])` closes the WS on whichever fires first.
3. **Time-bounded connections** — `AbortSignal.timeout(60_000)` for transient connections (e.g. spectator mode that should auto-disconnect after a minute).

### Integration with the hook

```typescript
// In useWebSocket connect():
const controllerRef = useRef<AbortController | null>(null);

const connect = useCallback(() => {
  controllerRef.current?.abort(); // cancel previous attempt if any
  controllerRef.current = new AbortController();
  const ws = abortableWebSocket(url, controllerRef.current.signal);
  wsRef.current = ws;
  // ... rest of connect logic
}, [url]);

// In cleanup:
return () => {
  controllerRef.current?.abort("unmount");
};
```

### Combining with logout flow

```typescript
// Some upper-level provider exposes a global logout signal:
const { logoutSignal } = useAuthContext();

// In useWebSocket:
const combined = AbortSignal.any([
  controllerRef.current.signal,
  logoutSignal,
]);
const ws = abortableWebSocket(url, combined);
```

When the user clicks "Cerrar sesión", `logoutSignal.abort()` fires — both the auth state cleanup AND the WebSocket close happen from a single source of truth. No need for the WS hook to know about auth lifecycles directly.

---

## 5. Suspense compatibility

**Question:** Can you `use(wsPromise)` to suspend a component until the WebSocket connects?

**Answer:** No. `use()` is for resources (one-shot promises, contexts) — NOT for ongoing subscriptions. WebSocket is a subscription pattern; the React idiom for subscriptions is `useSyncExternalStore`, not `use()`.

What you CAN do with Suspense:

- Render a `<Suspense fallback={<Skeleton />}>` boundary around the WS-dependent UI.
- When `useWsConnectionState()` returns `"connecting"` or `"authenticating"`, render a "loading" UI (no Suspense needed — just conditional render).
- For first-message-required UI (e.g. "show queue position only after first server confirmation"), gate render on `messageCount > 0` — again no Suspense.

`<Suspense>` is for code splitting and async resources. Not for connection states.

### What about Server Components?

A WebSocket can NEVER be created in a Server Component. The hook is `"use client"`. Server Components can render the layout shell, the SSR snapshot of the store will be `"disconnected"`, and the client takes over on hydration. This is by design — see `useSyncExternalStore`'s `getServerSnapshot` argument above.

---

## 6. Migration path from useState → useSyncExternalStore

If the current hook is working and you have no symptoms, do NOT migrate. Tearing is invisible in low-frequency, single-consumer apps.

If you see symptoms (stale state in two components, render flicker, Suspense weirdness), migrate piecewise:

1. Create the module-scope store (§2).
2. Have `useWebSocket` call `wsStore.setConnectionState` and `wsStore.receiveMessage` instead of (or in addition to) its internal `useState`.
3. Build new components to consume `useWsConnectionState` / `useLastWsMessage` / custom selectors.
4. Migrate existing consumers one at a time. Old `useState`-based code keeps working in parallel.
5. Once all consumers are migrated, remove the internal `useState` from the hook.

This is a refactor, not a rewrite. The hook's external API (`{ state, send, lastSeq }`) stays identical.

---

## 7. References

- [React `useSyncExternalStore` reference](https://react.dev/reference/react/useSyncExternalStore)
- [WebSocket.org: WebSockets in React — Hooks, Lifecycle, and Pitfalls](https://websocket.org/guides/frameworks/react/)
- [MDN: AbortSignal](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal)
- [MDN: AbortSignal.any()](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static)
- [Sam Thor: AbortController is your friend](https://samthor.au/2022/abortcontroller-is-your-friend/) — original WebSocket+AbortSignal bridge pattern
