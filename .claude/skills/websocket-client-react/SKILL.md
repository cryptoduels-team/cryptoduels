---
name: websocket-client-react
description: React WebSocket client hook for CryptoDuels — useWebSocket with auto-reconnect (exponential backoff + jitter), SIWE authentication flow (post-connect first-message pattern), typed discriminated-union messages from packages/shared, connection state machine (connecting|authenticating|connected|reconnecting|disconnected), message queue for offline state, optimistic updates with correlation IDs, wallet-aware reconnect, WebSocketProvider context, SSR safety, and StrictMode double-mount handling.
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
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Load this skill when the task involves the React WebSocket client side (hook, provider, reconnect, SIWE from browser). For the server-side counterpart and SIWE verification, load `ws-protocol` instead. Do not load both unless working on both sides simultaneously.

# WebSocket Client React — CryptoDuels

Auto-reconnecting, SIWE-authenticated, typed WebSocket hook for Next.js 16 App Router.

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
                    └─────┬──────┘          if attempts < max
                    wallet disconnect        ┌────────┴──────┐
                          │                 │ RECONNECTING   │
                    ┌─────▼──────┐          └───────────────-┘
                    │DISCONNECTED│◄─── max attempts exceeded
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
  | { type: "auth_ok"; playerId: string }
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

```typescript
// apps/web/src/ws/hooks/useWebSocket.ts
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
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
  maxAttempts?: number;    // default: 10
  maxQueueSize?: number;   // default: 50
  messageTtlMs?: number;   // default: 30_000
  onMessage?: (msg: ServerMessage) => void;
}

export function useWebSocket({
  url,
  maxAttempts = 10,
  maxQueueSize = 50,
  messageTtlMs = 30_000,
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
        setState("connected");
        flushQueue(ws);
        onMessage?.(msg);
        return;
      }

      if (msg.type === "auth_error") {
        // Stop reconnecting on explicit auth rejection
        ws.close(4002, msg.reason);
        setState("disconnected");
        return;
      }

      onMessage?.(msg);
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      if (attemptsRef.current >= maxAttempts) {
        setState("disconnected");
        return;
      }
      attemptsRef.current += 1;
      const delay = backoffDelay(attemptsRef.current);
      setState("reconnecting");
      // Use ref to always call the latest connect — avoids stale closure
      timerRef.current = setTimeout(() => connectRef.current(), delay);
    };

    ws.onerror = () => ws.close();
  }, [url, isConnected, address, chainId, signMessageAsync, onMessage, flushQueue, maxAttempts]);

  // Keep ref in sync with latest connect callback
  connectRef.current = connect;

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
      wsRef.current?.close(1000, "unmount");
    };
  }, [isConnected, address, connect]);

  return { state, send };
}

// Exponential backoff with jitter: base * 2^attempt + random [0, base]
function backoffDelay(attempt: number): number {
  const base = 1_000;
  const max = 30_000;
  const exp = Math.min(base * 2 ** attempt, max);
  const jitter = Math.random() * base;
  return exp + jitter;
}
```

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
  // Add domain-specific state derived from messages:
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

## 7. Connection Status UI

```tsx
// apps/web/src/ws/ConnectionStatus.tsx
"use client";
import { useWsContext } from "./WebSocketProvider";
import type { WsConnectionState } from "./hooks/useWebSocket";

const STATUS_CONFIG: Record<WsConnectionState, { label: string; color: string }> = {
  connecting:     { label: "Conectando...",    color: "text-yellow-400" },
  authenticating: { label: "Autenticando...",  color: "text-yellow-400" },
  connected:      { label: "Conectado",        color: "text-green-400"  },
  reconnecting:   { label: "Reconectando...",  color: "text-orange-400" },
  disconnected:   { label: "Desconectado",     color: "text-red-400"    },
};

export function ConnectionStatus() {
  const { state } = useWsContext();
  const { label, color } = STATUS_CONFIG[state];
  return (
    <span className={`text-xs font-medium ${color}`} aria-live="polite">
      {label}
    </span>
  );
}
```

---

## 8. Common Pitfalls

| Pitfall | Correct Pattern |
|---------|----------------|
| Creating WS in render or directly in component body | Always inside `useEffect` with cleanup |
| Missing `mountedRef` guard on `onclose` | Guard prevents reconnect after unmount (StrictMode) |
| No jitter on backoff | Add `Math.random() * base` — prevents thundering herd on server restart |
| `signMessageAsync` called without wallet connected | Gate entire connection on `isConnected && address` |
| Unlimited message queue | Cap at `maxQueueSize`, drop oldest or reject new |
| Stale messages flushed after long offline | TTL filter in `flushQueue` — skip `expiresAt < Date.now()` |
| `JSON.stringify` on BigInt values | Use `bigIntReplacer` from shared — serialize before send |
| `onMessage` callback recreated each render | Wrap in `useCallback` — prevents `useWebSocket` re-running |
| Multiple WebSocket instances | Context singleton via `WebSocketProvider` — one WS per app session |
| Reconnecting when wallet is locked/disconnected | Check `isConnected` in `onclose` before scheduling reconnect |
| `useWebSocket` in SSR component | Mark file with `"use client"` — `WebSocket` is browser-only |
| Auth failure → infinite reconnect loop | On `auth_error`: `ws.close(4002)` → `setState("disconnected")` — stop reconnecting |

---

## 9. Layout in App Router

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

## 10. Reference Map

| Reference | When to load |
|-----------|-------------|
| `ws-protocol` skill | Server handler, message protocol, SIWE server verification |
| `frontend-web3` skill | Wagmi setup, wallet connection, Tanto Widget provider tree |
| `siwe-authentication` skill | Full SIWE nonce lifecycle, domain validation, replay protection |
| `data-validation-patterns` skill | Zod schemas for inbound message validation |
| `message-protocol-design` skill | Message envelope format, correlation ID conventions |
| `packages/shared/src/ws-messages.ts` | Authoritative message type definitions |
| `docs/SPEC.md §6` | Backend WS spec, auth protocol, message catalogue |
