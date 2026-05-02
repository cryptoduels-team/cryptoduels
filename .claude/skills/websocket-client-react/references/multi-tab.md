# Multi-Tab Coordination — BroadcastChannel leader election

> Loaded from `websocket-client-react`. **Post-MVP.** Only implement when users report duplicate-connection issues (e.g. duplicate matchmaking tickets, double-counted heartbeats, stale UI on a non-leader tab). For CryptoDuels MVP, single-tab assumption is acceptable.

---

## 1. The problem

A user with multiple tabs open creates one WebSocket per tab. From the server's perspective:

- Each tab counts as a separate session against connection limits.
- Matchmaking sees the player twice → potential to be paired with themselves or skip them entirely depending on dedup logic.
- Heartbeats triple, quadruple — wasting bandwidth and operator-side resources.
- The user sees stale state on tabs they're not actively using (state updates on tab A don't reach tab B unless both are connected and both receive the same broadcast).

The fix is **leader election**: one tab holds the connection, others piggyback on its state via `BroadcastChannel`.

---

## 2. BroadcastChannel API basics

`BroadcastChannel` is a same-origin pub/sub bus across browser contexts (tabs, iframes, workers).

```typescript
const channel = new BroadcastChannel("cryptoduels-ws-leader");
channel.postMessage({ type: "claim", id: crypto.randomUUID() });
channel.onmessage = (e) => { /* react to other tabs */ };
channel.close(); // when tab closes
```

Browser support: Chrome 54+, Firefox 38+, Safari 15.4+ (all current). No polyfill required for CryptoDuels.

---

## 3. Leader election protocol (claim-on-mount)

```typescript
// apps/web/src/ws/hooks/useWebSocketLeader.ts
"use client";
import { useEffect, useRef, useState } from "react";

const CHANNEL_NAME = "cryptoduels-ws-leader";
const CLAIM_TIMEOUT_MS = 200;

export function useWebSocketLeader() {
  const [isLeader, setIsLeader] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") {
      // Fallback: assume leader (no other-tab coordination available)
      setIsLeader(true);
      return;
    }

    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;
    const id = crypto.randomUUID();

    // Step 1: announce intent to lead
    channel.postMessage({ type: "claim", id });

    // Step 2: wait briefly — if no one contests, we win
    const timeout = setTimeout(() => {
      setIsLeader(true);
      channel.postMessage({ type: "leader", id });
    }, CLAIM_TIMEOUT_MS);

    channel.onmessage = (e) => {
      // Existing leader announces itself → we yield
      if (e.data.type === "leader" && e.data.id !== id) {
        clearTimeout(timeout);
        setIsLeader(false);
      }
      // Another tab claims while we are leader → defend
      if (e.data.type === "claim" && e.data.id !== id) {
        // We're already leader (or about to be) — re-announce
        if (isLeader) channel.postMessage({ type: "leader", id });
      }
    };

    return () => {
      clearTimeout(timeout);
      channel.close();
    };
  }, [isLeader]);

  return isLeader;
}
```

### Edge cases handled

- **No BroadcastChannel support** (rare, very old browsers) → fallback to "assume leader". Each tab opens its own connection. Acceptable degradation.
- **Race on simultaneous open** → claim+timeout pattern resolves it. The first tab to settle wins; others see the leader announcement and yield within ~200ms.
- **Leader tab closes** → other tabs' `claim` messages eventually win. There's a gap of `CLAIM_TIMEOUT_MS` where no one is leader — the user sees a brief reconnect.

### Edge cases NOT handled (and why)

- **Leader tab freezes** (background throttling): no detection. Add a periodic heartbeat (`{ type: "alive", id }` every 5s) and election if missed for 15s if you need this.
- **Cross-window for different users on same browser**: BroadcastChannel is same-origin AND same-profile; private windows are isolated. No action needed.

---

## 4. Wiring into WebSocketProvider

```typescript
// apps/web/src/ws/WebSocketProvider.tsx
import { useWebSocketLeader } from "./hooks/useWebSocketLeader";

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const isLeader = useWebSocketLeader();
  const [gameState, dispatch] = useReducer(gameReducer, initialGameState);
  const followerChannelRef = useRef<BroadcastChannel | null>(null);

  // Only the leader opens a WebSocket connection
  const { state, send } = useWebSocket({
    url: process.env.NEXT_PUBLIC_WS_URL!,
    onMessage: (msg) => {
      dispatch({ type: "WS_MESSAGE", payload: msg });
      // Broadcast to follower tabs
      followerChannelRef.current?.postMessage({ type: "msg", payload: msg });
    },
    enabled: isLeader, // Add an enabled flag to useWebSocket to gate connection
  });

  // Followers listen for leader broadcasts
  useEffect(() => {
    if (isLeader) return;
    const channel = new BroadcastChannel("cryptoduels-ws-state");
    followerChannelRef.current = channel;
    channel.onmessage = (e) => {
      if (e.data.type === "msg") dispatch({ type: "WS_MESSAGE", payload: e.data.payload });
    };
    return () => channel.close();
  }, [isLeader]);

  // Followers send via leader (different channel)
  const sendViaLeader = (msg: ClientMessage) => {
    followerChannelRef.current?.postMessage({ type: "send", payload: msg });
  };

  return (
    <WsContext.Provider value={{ state, send: isLeader ? send : sendViaLeader, ...gameState }}>
      {children}
    </WsContext.Provider>
  );
}
```

> Note: `useWebSocket` needs an `enabled` option to gate the connection on leader status. Add it as `enabled?: boolean` (default `true`); when `false`, skip `connect()` and stay in `disconnected`.

---

## 5. When NOT to use this

- MVP and early users — single-tab is the common case, and the complexity isn't worth it.
- Apps with isolated per-tab sessions (e.g. opening two tabs to play two duels in parallel) — leader election BREAKS this UX.
- Apps where the server can dedupe by player ID server-side cheaply — let the server handle it instead of building client-side coordination.

For CryptoDuels: hold off until at least one of these triggers:

- Server-side dedup logic gets ugly because it has to handle multiple connections per player
- Users report seeing duplicate "you've been matched" prompts
- Heartbeat metrics show 2x+ expected per-player WS load

Then implement this. Not before.
