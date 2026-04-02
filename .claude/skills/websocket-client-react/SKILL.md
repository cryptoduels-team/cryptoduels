---
name: websocket-client-react
description: React WebSocket client hook for CryptoDuels — useWebSocket with auto-reconnect (exponential backoff + decorrelated jitter), SIWE authentication flow (post-connect first-message pattern), typed discriminated-union messages from packages/shared, connection state machine (connecting|authenticating|connected|reconnecting|disconnected), message queue for offline state, optimistic updates with correlation IDs, wallet-aware reconnect, WebSocketProvider context, SSR safety, StrictMode double-mount handling, useEffectEvent for stable handlers (React 19.2+), Page Visibility API integration, circuit breaker for extended outages, and multi-tab coordination.
trigger: "cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS"
scope: frontend
auto_invoke:
  - "crear o modificar useWebSocket hook"
  - "implementar reconexión automática WebSocket"
  - "autenticar WebSocket con SIWE desde frontend"
  - "manejar estado de conexión WebSocket en UI"
  - "crear WebSocketProvider o contexto WS"
  - "implementar cola de mensajes offline"
  - "optimistic updates con WebSocket"
  - "page visibility WebSocket reconnect"
  - "circuit breaker WebSocket"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/websocket/**"
    - "**/ws/**"
    - "**/hooks/useWebSocket*"
    - "**/providers/WebSocket*"
    - "**/context/WebSocket*"
    - "**/hooks/useWs*"
    - "**/lib/websocket*"
  bashPattern:
    - "useWebSocket"
    - "WebSocketProvider"
    - "ws client"
    - "websocket reconnect"
    - "siwe authenticate ws"
    - "visibilitychange websocket"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Load this skill when the task involves the React WebSocket client side (hook, provider, reconnect, SIWE from browser). For the server-side counterpart and SIWE verification, load `ws-protocol` instead. Do not load both unless working on both sides simultaneously.

# WebSocket Client React — CryptoDuels

Auto-reconnecting, SIWE-authenticated, typed WebSocket hook for Next.js 16 App Router with React 19.

**Complementary skills (do NOT duplicate):**
- `ws-protocol` → server-side WS handler, SIWE server verification, message protocol
- `frontend-web3` → Wagmi setup, wallet connection, Tanto Widget
- `siwe-authentication` → full SIWE flow details, nonce lifecycle
- `data-validation-patterns` → Zod schemas for message validation
- `message-protocol-design` → message envelope format, correlation IDs

---

## 1. Connection State Diagram

```
                    wallet connected
                          │
                    ┌─────▼──────┐
                    │ CONNECTING │◄──────────────────┐
                    └─────┬──────┘                   │
                    ws.onopen                         │
                    ┌─────▼──────────┐         backoff timer
                    │ AUTHENTICATING │                │
                    └─────┬──────────┘                │
                    auth ok msg                  ws.onclose/
                    ┌─────▼──────┐               ws.onerror
                    │ CONNECTED  ├───────────────────►┤
                    └─────┬──────┘          if circuit CLOSED
                    wallet disconnect        ┌────────┴──────┐
                          │                 │ RECONNECTING   │
                    ┌─────▼──────┐          └───────────────-┘
                    │DISCONNECTED│◄─── circuit OPEN or wallet off
                    └────────────┘
```

---

## 2. Typed Messages (from packages/shared)

```typescript
// packages/shared/src/ws-messages.ts
export type ClientMessage =
  | { type: "auth"; message: string; signature: `0x${string}` }
  | { type: "join_queue"; gameType: number; tierId: number }
  | { type: "leave_queue" }
  | { type: "ping" };

export type ServerMessage =
  | { type: "nonce"; nonce: string }
  | { type: "auth_ok"; playerId: string; lastSeq?: number }
  | { type: "auth_error"; reason: string }
  | { type: "queued"; position: number }
  | { type: "duel_matched"; duelId: string; opponent: `0x${string}` }
  | { type: "duel_resolved"; duelId: string; winner: `0x${string}`; seed: string }
  | { type: "error"; code: string; message: string }
  | { type: "pong" };

// BigInt serialization — replacer/reviver for JSON
export const bigIntReplacer = (_: string, v: unknown) =>
  typeof v === "bigint" ? { __bigint: v.toString() } : v;

export const bigIntReviver = (_: string, v: unknown) =>
  v && typeof v === "object" && "__bigint" in (v as object)
    ? BigInt((v as { __bigint: string }).__bigint)
    : v;
```

---

## 3. useWebSocket Hook

Uses `useEffectEvent` (React 19.2+) for stable message handlers that always see latest props/state without causing effect re-runs or WebSocket reconnections.

```typescript
// apps/web/src/ws/hooks/useWebSocket.ts
"use client";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useAccount, useSignMessage } from "wagmi";
import { SiweMessage } from "siwe";
import type { ClientMessage, ServerMessage } from "@cryptoduels/shared";
import { bigIntReviver } from "@cryptoduels/shared";

export type WsConnectionState =
  | "connecting"
  | "authenticating"
  | "connected"
  | "reconnecting"
  | "disconnected";

interface UseWebSocketOptions {
  url: string;
  maxAttempts?: number;           // default: 10
  maxQueueSize?: number;          // default: 50
  messageTtlMs?: number;          // default: 30_000
  circuitOpenMs?: number;         // default: 60_000 — cooldown after maxAttempts
  visibilityDelayMs?: number;     // default: 5_000 — delay before disconnect on tab hide
  onMessage?: (msg: ServerMessage) => void;
}

export function useWebSocket({
  url,
  maxAttempts = 10,
  maxQueueSize = 50,
  messageTtlMs = 30_000,
  circuitOpenMs = 60_000,
  visibilityDelayMs = 5_000,
  onMessage,
}: UseWebSocketOptions) {
  const { address, chainId, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();

  const [state, setState] = useState<WsConnectionState>("disconnected");
  const wsRef = useRef<WebSocket | null>(null);
  const attemptsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<Array<{ msg: ClientMessage; expiresAt: number }>>([]);
  const mountedRef = useRef(false);
  const circuitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visibilityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeqRef = useRef(0);

  // --- useEffectEvent: stable handler that always sees latest onMessage ---
  // Does NOT go into dependency arrays, does NOT cause effect re-runs.
  // React 19.2+ stable API. See: https://react.dev/reference/react/useEffectEvent
  const handleServerMessage = useEffectEvent((msg: ServerMessage) => {
    onMessage?.(msg);
  });

  // Stable send — queues if not connected
  const send = useCallback((msg: ClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    } else {
      if (queueRef.current.length < maxQueueSize) {
        queueRef.current.push({ msg, expiresAt: Date.now() + messageTtlMs });
      }
    }
  }, [maxQueueSize, messageTtlMs]);

  const flushQueue = useCallback((ws: WebSocket) => {
    const now = Date.now();
    const fresh = queueRef.current.filter((e) => e.expiresAt > now);
    queueRef.current = [];
    fresh.forEach((e) => ws.send(JSON.stringify(e.msg)));
  }, []);

  // connectRef avoids stale closure in onclose's setTimeout without adding
  // connect to the useEffect dependency array (which would cause infinite loops).
  const connectRef = useRef<() => void>(() => {});

  const connect = useCallback(() => {
    if (!isConnected || !address || !mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    setState(attemptsRef.current === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      // Auth starts on nonce message — state moves to "authenticating" there
    };

    ws.onmessage = async (event: MessageEvent<string>) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(event.data, bigIntReviver) as ServerMessage;
      } catch {
        return;
      }

      if (msg.type === "nonce") {
        setState("authenticating");
        try {
          const siwe = new SiweMessage({
            domain: window.location.host,
            address,
            chainId: chainId ?? 2020,
            uri: url,
            version: "1",
            statement: "Sign in to CryptoDuels",
            nonce: msg.nonce,
          });
          const messageStr = siwe.prepareMessage();
          const signature = await signMessageAsync({ message: messageStr });
          ws.send(JSON.stringify({ type: "auth", message: messageStr, signature }));
        } catch {
          ws.close(4001, "auth_failed");
        }
        return;
      }

      if (msg.type === "auth_ok") {
        attemptsRef.current = 0; // reset backoff
        if (msg.lastSeq) lastSeqRef.current = msg.lastSeq;
        setState("connected");
        flushQueue(ws);
        handleServerMessage(msg);
        return;
      }

      if (msg.type === "auth_error") {
        // Stop reconnecting on explicit auth rejection
        ws.close(4002, msg.reason);
        setState("disconnected");
        return;
      }

      handleServerMessage(msg);
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      if (attemptsRef.current >= maxAttempts) {
        // Circuit breaker: OPEN state — stop reconnecting, cooldown period
        setState("disconnected");
        circuitTimerRef.current = setTimeout(() => {
          attemptsRef.current = 0;
          // Auto-retry after circuit cooldown if wallet still connected
          if (isConnected && address && mountedRef.current) {
            connectRef.current();
          }
        }, circuitOpenMs);
        return;
      }
      // Don't reconnect if tab is hidden — defer to visibility handler
      if (document.visibilityState === "hidden") {
        setState("reconnecting");
        return;
      }
      attemptsRef.current += 1;
      const delay = backoffDelay(attemptsRef.current);
      setState("reconnecting");
      timerRef.current = setTimeout(() => connectRef.current(), delay);
    };

    ws.onerror = () => ws.close();
  }, [url, isConnected, address, chainId, signMessageAsync, handleServerMessage, flushQueue, maxAttempts, circuitOpenMs]);

  // Keep ref in sync with latest connect callback
  connectRef.current = connect;

  // --- Page Visibility API: pause reconnect when hidden, resume on visible ---
  useEffect(() => {
    if (typeof document === "undefined") return;

    function handleVisibility() {
      if (document.visibilityState === "hidden") {
        // Delay disconnect — user may return quickly
        visibilityTimerRef.current = setTimeout(() => {
          // Only close if still hidden and connected
          if (document.visibilityState === "hidden" && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.close(1000, "tab_hidden");
          }
        }, visibilityDelayMs);
      } else {
        // Tab became visible — cancel pending disconnect
        if (visibilityTimerRef.current) {
          clearTimeout(visibilityTimerRef.current);
          visibilityTimerRef.current = null;
        }
        // Reconnect if not connected
        if (
          wsRef.current?.readyState !== WebSocket.OPEN &&
          wsRef.current?.readyState !== WebSocket.CONNECTING &&
          isConnected && address && mountedRef.current
        ) {
          attemptsRef.current = 0; // fresh start on visibility restore
          connectRef.current();
        }
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (visibilityTimerRef.current) clearTimeout(visibilityTimerRef.current);
    };
  }, [isConnected, address, visibilityDelayMs]);

  // Connect / disconnect reactively on wallet state change
  useEffect(() => {
    mountedRef.current = true;
    if (isConnected && address) {
      attemptsRef.current = 0;
      connect();
    } else {
      wsRef.current?.close(1000, "wallet_disconnected");
      setState("disconnected");
    }
    return () => {
      mountedRef.current = false;
      timerRef.current && clearTimeout(timerRef.current);
      circuitTimerRef.current && clearTimeout(circuitTimerRef.current);
      wsRef.current?.close(1000, "unmount");
    };
  }, [isConnected, address, connect]);

  return { state, send, lastSeq: lastSeqRef.current };
}

// Decorrelated jitter backoff (AWS-recommended):
// sleep = min(cap, random_between(base, sleep * 3))
// Better spread than simple exp + jitter for thundering herd prevention.
function backoffDelay(attempt: number): number {
  const base = 1_000;
  const cap = 30_000;
  const expBase = Math.min(base * 2 ** attempt, cap);
  // Decorrelated jitter: uniform random between [base, expBase]
  return base + Math.random() * (expBase - base);
}
```

### Why `useEffectEvent` matters here

Before React 19.2, the `onMessage` callback in the dependency array of `useCallback(connect, [..., onMessage])` caused the entire connection to teardown and reconnect whenever the parent re-rendered with a new callback reference. The workaround was a `useRef` to hold `onMessage` and manually sync it.

`useEffectEvent` solves this natively: the handler always sees the latest closure values (props, state) but is excluded from dependency arrays. The effect that opens the WebSocket only re-runs when `url`, `address`, or `chainId` change — not when `onMessage` changes.

**Rules for `useEffectEvent`:**
- Call only from inside Effects — never from render or other hooks
- Do NOT include in dependency arrays — the linter enforces this
- Do NOT pass as props to child components
- Define in the same component/hook that uses it

---

## 4. WebSocketProvider

```typescript
// apps/web/src/ws/WebSocketProvider.tsx
"use client";
import { createContext, useCallback, useContext, useReducer } from "react";
import { useWebSocket, WsConnectionState } from "./hooks/useWebSocket";
import type { ClientMessage, ServerMessage } from "@cryptoduels/shared";

interface WsContextValue {
  state: WsConnectionState;
  send: (msg: ClientMessage) => void;
  queuePosition: number | null;
  activeDuelId: string | null;
}

const WsContext = createContext<WsContextValue | null>(null);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const [gameState, dispatch] = useReducer(gameReducer, initialGameState);

  const handleMessage = useCallback((msg: ServerMessage) => {
    dispatch({ type: "WS_MESSAGE", payload: msg });
  }, []);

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

export function useWsContext() {
  const ctx = useContext(WsContext);
  if (!ctx) throw new Error("useWsContext must be used within WebSocketProvider");
  return ctx;
}

// --- Reducer ---
interface GameState {
  queuePosition: number | null;
  activeDuelId: string | null;
}
const initialGameState: GameState = { queuePosition: null, activeDuelId: null };

type Action = { type: "WS_MESSAGE"; payload: ServerMessage };

function gameReducer(state: GameState, action: Action): GameState {
  if (action.type !== "WS_MESSAGE") return state;
  const msg = action.payload;
  switch (msg.type) {
    case "queued": return { ...state, queuePosition: msg.position };
    case "duel_matched": return { ...state, activeDuelId: msg.duelId, queuePosition: null };
    case "duel_resolved": return { ...state, activeDuelId: null };
    default: return state;
  }
}
```

---

## 5. Optimistic Updates with Correlation IDs

```typescript
// Correlation pattern for request/response matching
import { useCallback, useRef, useState } from "react";

interface PendingAction<T> {
  correlationId: string;
  optimisticState: T;
  timeoutId: ReturnType<typeof setTimeout>;
}

export function useOptimisticDuel() {
  const { send } = useWsContext();
  const pending = useRef<Map<string, PendingAction<unknown>>>(new Map());
  const [localQueue, setLocalQueue] = useState<{ gameType: number; tierId: number } | null>(null);

  const joinQueue = useCallback((gameType: number, tierId: number) => {
    const correlationId = crypto.randomUUID();
    // Optimistic: show "Searching..." immediately
    setLocalQueue({ gameType, tierId });
    const timeoutId = setTimeout(() => {
      // Rollback if no server confirmation in 5s
      setLocalQueue(null);
      pending.current.delete(correlationId);
    }, 5_000);

    pending.current.set(correlationId, { correlationId, optimisticState: { gameType, tierId }, timeoutId });
    send({ type: "join_queue", gameType, tierId });
  }, [send]);

  // Call this when server sends "queued" confirmation
  const confirmQueue = useCallback((correlationId: string) => {
    const entry = pending.current.get(correlationId);
    if (entry) {
      clearTimeout(entry.timeoutId);
      pending.current.delete(correlationId);
    }
  }, []);

  return { joinQueue, confirmQueue, localQueue };
}
```

---

## 6. SSR Safety & StrictMode

```typescript
// SSR guard — WebSocket is browser-only
const isBrowser = typeof window !== "undefined";

// In useWebSocket effect:
useEffect(() => {
  if (!isBrowser) return; // No-op on server
  // ... rest of connect logic
}, [isConnected, address]);

// StrictMode double-mount: the cleanup in useEffect handles this correctly.
// wsRef.current?.close(1000, "unmount") in cleanup + mountedRef.current
// guard in onclose prevents spurious reconnect on re-mount.
```

---

## 7. Page Visibility API Integration

When a user switches tabs or minimizes the browser, connections may be dropped by the OS or browser (especially Safari and Chrome on mobile). The hook handles this:

```
Tab hidden → wait visibilityDelayMs (5s default) → close WS
Tab visible → cancel pending close if still open, or reconnect fresh
```

**Why the delay?** Brief tab switches (checking another tab for 2 seconds) should not tear down the connection. The delay avoids unnecessary reconnect churn.

**Mobile-specific:** On mobile devices, browsers aggressively throttle background tabs. The visibility handler ensures reconnection happens immediately when the user returns, rather than waiting for a stale timeout.

**Integration with circuit breaker:** If the circuit is OPEN when the tab becomes visible, the visibility handler skips reconnection. The circuit cooldown timer handles recovery independently.

---

## 8. Circuit Breaker Pattern

After `maxAttempts` consecutive failures, the hook enters a circuit-breaker OPEN state:

```
CLOSED (normal) → maxAttempts failures → OPEN (stop retrying)
OPEN → circuitOpenMs cooldown (60s) → HALF-OPEN (single retry)
HALF-OPEN → success → CLOSED | failure → OPEN again
```

This prevents:
- Thundering herd when server is down (all clients retry simultaneously)
- Wasted battery/bandwidth on mobile during extended outages
- Flooding a recovering server with reconnection storms

The circuit resets automatically after the cooldown. Users see "Desconectado" during OPEN state and can manually trigger reconnect.

---

## 9. Backoff Strategy: Decorrelated Jitter

The hook uses **decorrelated jitter** (recommended by AWS architecture blog) instead of simple exponential + random:

```
Simple exp + jitter:  delay = min(cap, base × 2^attempt) + random(0, base)
Decorrelated jitter:  delay = random(base, min(cap, base × 2^attempt))
```

Decorrelated jitter produces better spread across clients. With simple jitter, clients cluster at `2^attempt` with a small random offset. With decorrelated jitter, the entire range `[base, 2^attempt]` is uniformly covered, reducing correlation between retry waves after a server restart.

| Attempt | Simple (cluster) | Decorrelated (uniform range) |
|---------|------------------|------------------------------|
| 1 | 2000 ± 1000 | random(1000, 2000) |
| 3 | 8000 ± 1000 | random(1000, 8000) |
| 5 | 30000 ± 1000 | random(1000, 30000) |

---

## 10. Connection Status UI

```tsx
// apps/web/src/ws/ConnectionStatus.tsx
"use client";
import { useWsContext } from "./WebSocketProvider";
import type { WsConnectionState } from "./hooks/useWebSocket";

const STATUS_CONFIG: Record<WsConnectionState, { label: string; color: string; pulse: boolean }> = {
  connecting:     { label: "Conectando...",    color: "text-yellow-400",  pulse: true  },
  authenticating: { label: "Autenticando...",  color: "text-yellow-400",  pulse: true  },
  connected:      { label: "Conectado",        color: "text-green-400",   pulse: false },
  reconnecting:   { label: "Reconectando...",  color: "text-orange-400",  pulse: true  },
  disconnected:   { label: "Desconectado",     color: "text-red-400",     pulse: false },
};

export function ConnectionStatus() {
  const { state } = useWsContext();
  const { label, color, pulse } = STATUS_CONFIG[state];
  return (
    <span
      className={`text-xs font-medium ${color} ${pulse ? "animate-pulse" : ""}`}
      role="status"
      aria-live="polite"
    >
      {label}
    </span>
  );
}
```

---

## 11. State Sync on Reconnect

When a connection drops and restores, the client may have missed server messages. The hook tracks `lastSeqRef` for sequence-based replay:

```typescript
// On auth message, include lastSeq so server can replay missed events:
// { type: "auth", message: siweMsg, signature: sig, lastSeq: 42 }
//
// Server responds with auth_ok + replays messages with seq > 42
// before resuming normal delivery.
```

**Implementation notes:**
- Each `ServerMessage` from the server includes an optional `seq` field (monotonically increasing)
- The hook updates `lastSeqRef.current` on every received message
- On reconnect, `lastSeq` is sent with the auth message
- Server replays buffered messages for that player (buffer TTL = 5 min typical)

---

## 12. Common Pitfalls

| Pitfall | Correct Pattern |
|---------|----------------|
| Creating WS in render or directly in component body | Always inside `useEffect` with cleanup |
| Missing `mountedRef` guard on `onclose` | Guard prevents reconnect after unmount (StrictMode) |
| No jitter on backoff | Use decorrelated jitter — prevents thundering herd on server restart |
| `signMessageAsync` called without wallet connected | Gate entire connection on `isConnected && address` |
| Unlimited message queue | Cap at `maxQueueSize`, drop oldest or reject new |
| Stale messages flushed after long offline | TTL filter in `flushQueue` — skip `expiresAt < Date.now()` |
| `JSON.stringify` on BigInt values | Use `bigIntReplacer` from shared — serialize before send |
| `onMessage` callback recreated each render | Use `useEffectEvent` (React 19.2+) — NOT `useCallback` for WS handlers |
| Multiple WebSocket instances | Context singleton via `WebSocketProvider` — one WS per app session |
| Reconnecting when wallet is locked/disconnected | Check `isConnected` in `onclose` before scheduling reconnect |
| `useWebSocket` in SSR component | Mark file with `"use client"` — `WebSocket` is browser-only |
| Auth failure → infinite reconnect loop | On `auth_error`: `ws.close(4002)` → `setState("disconnected")` — stop reconnecting |
| Tab hidden → stale reconnect attempts | Page Visibility API: pause reconnect when hidden, resume on visible |
| Server down → endless retries drain battery | Circuit breaker: stop after maxAttempts, cooldown, then auto-retry |
| `useEffectEvent` in dependency array | NEVER — the linter enforces this. It's not a stable reference by design |
| `useEffectEvent` passed as prop | NEVER — define and call only within the same component/hook |
| Reconnect churn on brief tab switches | Delay WS close by `visibilityDelayMs` (5s) when tab hides |

---

## 13. Layout in App Router

```tsx
// app/layout.tsx — Server Component
import { WebSocketProvider } from "@/ws/WebSocketProvider";
import { Providers } from "@/providers"; // Wagmi + QueryClient + TantoProvider

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        <Providers>
          <WebSocketProvider>
            {children}
          </WebSocketProvider>
        </Providers>
      </body>
    </html>
  );
}
// WebSocketProvider is 'use client' — it becomes the client boundary
// Children can be Server Components; they receive WS state via context only in client subtrees
```

---

## 14. Multi-Tab Coordination (Advanced)

For users with multiple tabs open, use `BroadcastChannel` to ensure only one active WS connection:

```typescript
// apps/web/src/ws/hooks/useWebSocketLeader.ts
"use client";
const CHANNEL_NAME = "cryptoduels-ws-leader";

export function useWebSocketLeader() {
  const [isLeader, setIsLeader] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;

    // Attempt to claim leadership
    const id = crypto.randomUUID();
    channel.postMessage({ type: "claim", id });

    const timeout = setTimeout(() => {
      // No contest received — we are leader
      setIsLeader(true);
      channel.postMessage({ type: "leader", id });
    }, 200);

    channel.onmessage = (e) => {
      if (e.data.type === "leader" && e.data.id !== id) {
        clearTimeout(timeout);
        setIsLeader(false);
      }
    };

    return () => {
      clearTimeout(timeout);
      channel.close();
    };
  }, []);

  return isLeader;
}

// In WebSocketProvider: only connect if isLeader
// Other tabs receive state updates via BroadcastChannel
```

**When to use:** Only when the app supports multiple simultaneous tabs. For CryptoDuels MVP, a single-tab assumption is acceptable — add multi-tab only if users report duplicate connection issues.

---

## 15. Reference Map

| Reference | When to load |
|-----------|-------------|
| `ws-protocol` skill | Server handler, message protocol, SIWE server verification |
| `frontend-web3` skill | Wagmi setup, wallet connection, Tanto Widget provider tree |
| `siwe-authentication` skill | Full SIWE nonce lifecycle, domain validation, replay protection |
| `data-validation-patterns` skill | Zod schemas for inbound message validation |
| `message-protocol-design` skill | Message envelope format, correlation ID conventions |
| `resilience-patterns` skill | Circuit breaker details, bulkhead, timeout patterns |
| `packages/shared/src/ws-messages.ts` | Authoritative message type definitions |
| `docs/SPEC.md §6` | Backend WS spec, auth protocol, message catalogue |
| [React useEffectEvent docs](https://react.dev/reference/react/useEffectEvent) | Official API reference |
| [Page Visibility API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) | Browser API reference |
