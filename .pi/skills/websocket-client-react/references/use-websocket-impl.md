# useWebSocket — full implementation

> Loaded from `websocket-client-react`. This file holds a **reference implementation / teaching sketch** of the `useWebSocket` hook. SKILL.md describes the API surface, the rationale, and the surrounding patterns; this file is what you read when you are about to write or modify the hook itself.
>
> ⚠️ **La fuente de verdad es el código real: `apps/web/src/ws/hooks/useWebSocket.ts` (400 líneas).** Este sketch no está sincronizado con él: usa `useState` + `useCallback`, mientras el hook real consume `useSyncExternalStore` (`connection-store.ts`) y no memoiza handlers (React Compiler activo — `useCallback`/`useMemo` están prohibidos por `AGENTS.md`). Copiar este sketch tal cual viola React Compiler y `rules.yaml:no-memo-callback-ws`. Úsalo para entender la forma, no para pegar.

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
  enabled?: boolean;              // default: true — gate connection (e.g. multi-tab leader)
  onMessage?: (msg: ServerMessage) => void;
}

export function useWebSocket({
  url,
  maxAttempts = 10,
  maxQueueSize = 50,
  messageTtlMs = 30_000,
  circuitOpenMs = 60_000,
  visibilityDelayMs = 5_000,
  enabled = true,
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
  const abortRef = useRef<AbortController | null>(null);

  // useEffectEvent: stable handler; latest closure values, NOT in deps.
  // React 19.2 stable. https://react.dev/reference/react/useEffectEvent
  const handleServerMessage = useEffectEvent((msg: ServerMessage) => {
    onMessage?.(msg);
  });

  const send = useCallback((msg: ClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    } else if (queueRef.current.length < maxQueueSize) {
      queueRef.current.push({ msg, expiresAt: Date.now() + messageTtlMs });
    }
  }, [maxQueueSize, messageTtlMs]);

  const flushQueue = useCallback((ws: WebSocket) => {
    const now = Date.now();
    const fresh = queueRef.current.filter((e) => e.expiresAt > now);
    queueRef.current = [];
    fresh.forEach((e) => ws.send(JSON.stringify(e.msg)));
  }, []);

  // connectRef avoids stale closure in onclose's setTimeout without polluting
  // useEffect dep arrays (which would cause infinite loops on re-creation).
  const connectRef = useRef<() => void>(() => {});

  const connect = useCallback(() => {
    if (!enabled || !isConnected || !address || !mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    // Bridge AbortSignal to WebSocket — clean external cancellation
    // (logout flow, route guard, AbortSignal.any composition).
    // See SKILL.md §8 + references/sync-external-store.md §4 for details.
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    setState(attemptsRef.current === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(url);
    wsRef.current = ws;

    // Pre-aborted signals never fire abort events → close upfront.
    if (signal.aborted) {
      ws.close(1000, "aborted_pre_open");
      return;
    }
    signal.addEventListener("abort", () => {
      if (ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
        ws.close(1000, signal.reason ?? "aborted");
      }
    }, { once: true });

    ws.onopen = () => {
      // Auth starts on `nonce` message — state moves to "authenticating" there
    };

    ws.onmessage = async (event: MessageEvent<string>) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(event.data, bigIntReviver) as ServerMessage;
      } catch {
        return;
      }

      // Track seq for replay on reconnect (server-side replay logic in ws-protocol)
      if ("seq" in msg && typeof msg.seq === "number" && msg.seq > lastSeqRef.current) {
        lastSeqRef.current = msg.seq;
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
          // lastSeq enables server replay of missed events
          ws.send(JSON.stringify({
            type: "auth",
            message: messageStr,
            signature,
            lastSeq: lastSeqRef.current,
          }));
        } catch {
          ws.close(4001, "auth_failed");
        }
        return;
      }

      if (msg.type === "auth_ok") {
        attemptsRef.current = 0;
        if (msg.lastSeq) lastSeqRef.current = msg.lastSeq;
        setState("connected");
        flushQueue(ws);
        handleServerMessage(msg);
        return;
      }

      if (msg.type === "auth_error") {
        // auth_error = server rechazó el token en handshake → no reconectar (4002)
        // DISTINTO de close code 4001: ese lo emite el SERVER cuando el token expira
        // mid-sesión → el onclose handler debe detectarlo y re-firmar SIWE.
        ws.close(4002, msg.reason);
        setState("disconnected");
        return;
      }

      // Heartbeat: el worker envía ping cada 30s; responder pong para mantener conexión viva.
      // Sin esto el server detecta la conexión como muerta y la cierra.
      if (msg.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
        return;
      }

      handleServerMessage(msg);
    };

    ws.onclose = (event: CloseEvent) => {
      if (!mountedRef.current) return;

      // 4001: server cerró porque el token expiró mid-sesión → re-firmar SIWE + reconectar.
      // El reconnect normal iniciará un nuevo handshake nonce→auth con token renovado.
      // 4002: token inválido desde el inicio (auth rechazada en handshake) → no reconectar.
      if (event.code === 4002) {
        setState("disconnected");
        return;
      }
      // 4001 cae en el flujo normal de reconexión (backoff → nuevo handshake)

      if (attemptsRef.current >= maxAttempts) {
        // Circuit breaker OPEN — see references/visibility-circuit.md §2
        setState("disconnected");
        circuitTimerRef.current = setTimeout(() => {
          attemptsRef.current = 0;
          if (enabled && isConnected && address && mountedRef.current) {
            connectRef.current();
          }
        }, circuitOpenMs);
        return;
      }
      // Don't reconnect if tab hidden — visibility handler resumes on return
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
  }, [url, isConnected, address, chainId, signMessageAsync, handleServerMessage,
      flushQueue, maxAttempts, circuitOpenMs, enabled]);

  connectRef.current = connect;

  // Page Visibility — see references/visibility-circuit.md §1 for tuning
  useEffect(() => {
    if (typeof document === "undefined") return;

    function handleVisibility() {
      if (document.visibilityState === "hidden") {
        visibilityTimerRef.current = setTimeout(() => {
          if (
            document.visibilityState === "hidden" &&
            wsRef.current?.readyState === WebSocket.OPEN
          ) {
            wsRef.current.close(1000, "tab_hidden");
          }
        }, visibilityDelayMs);
      } else {
        if (visibilityTimerRef.current) {
          clearTimeout(visibilityTimerRef.current);
          visibilityTimerRef.current = null;
        }
        if (
          wsRef.current?.readyState !== WebSocket.OPEN &&
          wsRef.current?.readyState !== WebSocket.CONNECTING &&
          enabled && isConnected && address && mountedRef.current
        ) {
          attemptsRef.current = 0;
          connectRef.current();
        }
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (visibilityTimerRef.current) clearTimeout(visibilityTimerRef.current);
    };
  }, [isConnected, address, visibilityDelayMs, enabled]);

  // Connect / disconnect reactively on wallet + enabled state
  useEffect(() => {
    mountedRef.current = true;
    if (enabled && isConnected && address) {
      attemptsRef.current = 0;
      connect();
    } else {
      abortRef.current?.abort("disabled_or_disconnected");
      wsRef.current?.close(1000, "wallet_disconnected");
      setState("disconnected");
    }
    return () => {
      mountedRef.current = false;
      timerRef.current && clearTimeout(timerRef.current);
      circuitTimerRef.current && clearTimeout(circuitTimerRef.current);
      abortRef.current?.abort("unmount");
    };
  }, [isConnected, address, connect, enabled]);

  return { state, send, lastSeq: lastSeqRef.current };
}

// Decorrelated jitter — formula details in `resilience-patterns` skill
function backoffDelay(attempt: number): number {
  const base = 1_000;
  const cap = 30_000;
  const expBase = Math.min(base * 2 ** attempt, cap);
  return base + Math.random() * (expBase - base);
}
```

## Implementation notes (read alongside SKILL.md callouts)

1. **`useEffectEvent` rationale** — see SKILL.md §3 callout. Stable handler, latest closure, excluded from deps by linter rule.
2. **`abortRef` lifecycle** — one controller per `connect()` call. Aborted on (a) unmount, (b) wallet/enabled change, (c) start of new connect (cancels any in-flight). The `{ once: true }` listener avoids leaks across reconnect cycles.
3. **`mountedRef` guard** — defends against StrictMode double-mount and async callbacks (auth flow, setTimeout) firing after unmount.
4. **`connectRef` indirection** — `connect` is `useCallback`'d with deps; `setTimeout` callbacks must call the latest version without putting `connect` into the visibility effect's dep array (which would create a cycle).
5. **Seq tracking** — every inbound message with a `seq` field bumps `lastSeqRef`. Sent back on auth so the server can replay buffered messages (`seq > lastSeq`). Server-side replay logic lives in `ws-protocol`.

## Tests to write for this hook

When you implement, add tests covering at minimum:
- Wallet disconnect mid-connection → WS closes with code 1000, no reconnect
- Auth error → state = "disconnected", `attemptsRef` does NOT increment, no further reconnect
- Tab hidden during reconnect → no setTimeout fires; tab visible → immediate connect with `attemptsRef = 0`
- maxAttempts breached → state = "disconnected", circuit opens, after `circuitOpenMs` one more attempt fires
- Pre-aborted AbortSignal passed → WS opens then immediately closes with `aborted_pre_open`
- Message queue flush on reconnect — TTL-expired entries are dropped
- StrictMode double-mount → cleanup correctly closes both, no orphan WebSocket
- Server sends close code 4001 (auth expired) → hook enters reconnect cycle, initiates new SIWE handshake, does NOT stay in disconnected
- Server sends close code 4002 (auth rejected) → `state === "disconnected"`, no reconnect attempt
- Server sends `{ type: "ping" }` → client immediately sends `{ type: "pong" }` back
- `handleMessage` dispatches to reducer AND triggers TanStack Query invalidation for `duel_resolved`

Use the patterns from `react-component-testing` (Vitest + RTL) for the test harness; mock WebSocket via a controllable test double rather than relying on real connections.
