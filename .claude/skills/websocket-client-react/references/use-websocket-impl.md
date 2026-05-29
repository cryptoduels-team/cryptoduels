# useWebSocket — full implementation

> Loaded from `websocket-client-react`. This file holds the **production hook** as shipped in `apps/web/src/ws/hooks/useWebSocket.ts`. SKILL.md describes the API surface and design decisions; this file is what you read when implementing or modifying the hook itself.
>
> **Note:** earlier versions of this file contained an aspirational implementation that included `useEffectEvent`, `AbortSignal` bridge, `lastSeqRef`/replay, Page Visibility, and circuit breaker. Those patterns are valid future enhancements (see §Future Enhancements below), but the **production hook does not use them**. This file now mirrors the actual source of truth.

```typescript
// apps/web/src/ws/hooks/useWebSocket.ts
'use client';

import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/src/types/message';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SiweMessage } from 'siwe';
import { useAccount, useConnectorClient, useSignMessage } from 'wagmi';
import { CHAIN_ID } from '@/contracts/addresses';
import { backoffDelay } from '@/ws/lib/ws-backoff';
import { wsLog } from '@/ws/lib/ws-log';
import {
  EMPTY_QUEUE,
  enqueue,
  evictExpired,
  prepareFlush,
  type WsMessageQueue,
} from '@/ws/lib/ws-message-queue';

const isBrowser = typeof window !== 'undefined';

export type WsConnectionState =
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

interface UseWebSocketOptions {
  url: string;
  maxAttempts?: number;     // default: 10
  maxQueueSize?: number;    // default: 50
  messageTtlMs?: number;    // default: 30_000
  onMessage?: (msg: ServerMessage) => void;
}

export function useWebSocket({
  url,
  maxAttempts = 10,
  maxQueueSize = 50,
  messageTtlMs = 30_000,
  onMessage,
}: UseWebSocketOptions) {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  // Wait for connector client to be ready — wagmi reports isConnected: true
  // before the injected provider is fully initialized. Without this guard,
  // signMessageAsync throws immediately and the wallet popup never appears.
  const { data: connectorClient } = useConnectorClient();

  const [state, setState] = useState<WsConnectionState>('disconnected');
  const wsRef = useRef<WebSocket | null>(null);
  const attemptsRef = useRef(0);
  const authFailuresRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<WsMessageQueue>(EMPTY_QUEUE);
  const mountedRef = useRef(false);

  const MAX_AUTH_FAILURES = 3;

  // send() — queues if not OPEN, respects backpressure.
  // Pure queue logic lives in ws-message-queue.ts; side effect (ws.send) stays here.
  //
  // Observability:
  //   - bufferedAmount > 64KB drops are logged structured.
  //   - enqueue overflow (accepted: false) is logged structured.
  //   - Evict expired entries BEFORE checking capacity (prevents TTL'd ghosts
  //     blocking fresh messages during long disconnects).
  const send = useCallback(
    (msg: ClientMessage) => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        if (ws.bufferedAmount > 64 * 1024 && msg.type !== 'ack') {
          wsLog('ws:backpressure_drop', { msgType: msg.type, buffered: ws.bufferedAmount });
          return;
        }
        ws.send(JSON.stringify(msg));
        return;
      }
      const now = Date.now();
      const evicted = evictExpired(queueRef.current, now);
      const result = enqueue(evicted, msg, now + messageTtlMs, maxQueueSize);
      if (!result.accepted) {
        wsLog('ws:queue_overflow', {
          msgType: msg.type,
          maxSize: maxQueueSize,
          currentSize: evicted.length,
        });
      }
      queueRef.current = result.queue;
    },
    [maxQueueSize, messageTtlMs],
  );

  const flushQueue = useCallback((ws: WebSocket) => {
    const { fresh, expired } = prepareFlush(queueRef.current, Date.now());
    if (expired.length > 0) {
      wsLog('ws:flush_expired_dropped', {
        expiredCount: expired.length,
        freshCount: fresh.length,
        types: expired.map((e) => e.msg.type),
      });
    }
    queueRef.current = EMPTY_QUEUE;
    for (const entry of fresh) {
      ws.send(JSON.stringify(entry.msg));
    }
  }, []);

  // connectRef — avoids stale closure in onclose's setTimeout without polluting
  // useEffect dep arrays (which would cause infinite loops on re-creation).
  // Write is wrapped in useEffect to comply with Rules of React (no mutation in
  // render under StrictMode double-fire).
  const connectRef = useRef<() => void>(() => {});

  const connect = useCallback(() => {
    if (!isBrowser || !isConnected || !address || !connectorClient || !mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    setState(attemptsRef.current === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onmessage = async (event: MessageEvent<string>) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(event.data);
      } catch (err) {
        // Log structured — WS payloads may carry nonces/partial SIWE signatures;
        // NEVER log payload content.
        wsLog('ws:invalid_json', {
          payloadLength: typeof event.data === 'string' ? event.data.length : -1,
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }

      if (typeof parsed !== 'object' || parsed === null) {
        wsLog('ws:invalid_payload_shape', {
          payloadLength: typeof event.data === 'string' ? event.data.length : -1,
          actualType: typeof parsed,
        });
        return;
      }
      const msg = parsed as Record<string, unknown>;

      // Server sends nonce as first message — format: { type: "nonce", nonce: "..." }
      // or top-level `nonce` field without a type (legacy compatibility).
      const nonceValue = msg.nonce;
      if (msg.type === 'nonce' || (typeof nonceValue === 'string' && !msg.type)) {
        setState('authenticating');
        const nonce = String(nonceValue);
        try {
          const expirationTime = new Date(Date.now() + 5 * 60 * 1000); // 5 min
          const siwe = new SiweMessage({
            domain: window.location.host,
            address,
            chainId: CHAIN_ID,
            uri: window.location.origin,
            version: '1',
            statement: 'Sign in to CryptoDuels',
            nonce,
            expirationTime: expirationTime.toISOString(),
          });
          const messageStr = siwe.prepareMessage();
          const signature = await signMessageAsync({ message: messageStr });
          ws.send(
            JSON.stringify({
              type: 'auth:siwe',
              payload: { message: messageStr, signature },
            }),
          );
        } catch (err) {
          wsLog('ws:siwe_auth_failed', {
            error: err instanceof Error ? err.message : String(err),
            attempt: authFailuresRef.current + 1,
          });
          authFailuresRef.current += 1;
          ws.close(4001, 'auth_failed');
        }
        return;
      }

      // FOLLOW-UP (P5+): replace with Zod wire-boundary validation via
      // @cryptoduels/shared/src/types/message schemas.
      // biome-ignore lint/suspicious/noExplicitAny: erased at WS boundary; Zod migration pending
      const serverMsg = parsed as ServerMessage;

      if (serverMsg.type === 'auth:success') {
        attemptsRef.current = 0;
        authFailuresRef.current = 0;
        setState('connected');
        flushQueue(ws);
        onMessage?.(serverMsg);
        return;
      }

      if (serverMsg.type === 'auth:error') {
        // Server explicitly rejected auth — max out failures to prevent
        // a useless reconnect loop against a server that already said no.
        authFailuresRef.current = MAX_AUTH_FAILURES;
        ws.close(4001, 'auth_rejected');
        setState('disconnected');
        return;
      }

      // Auto-ACK: if message has correlationId, ACK immediately so the
      // server's DeliveryManager stops retrying.
      const cid = (serverMsg as Record<string, unknown>).correlationId;
      if (typeof cid === 'string' && cid.length > 0) {
        ws.send(JSON.stringify({ type: 'ack', correlationId: cid }));
      }

      onMessage?.(serverMsg);
    };

    ws.onclose = (event: CloseEvent) => {
      if (!mountedRef.current) return;

      // No-retry codes: session replaced (4002), rate-limited (4003), policy violation (4008)
      const noRetryCodes = new Set([4002, 4003, 4008]);
      if (noRetryCodes.has(event.code)) {
        setState('disconnected');
        return;
      }

      // 4001 (SIWE failed or user rejected signing) — retry up to MAX_AUTH_FAILURES
      if (event.code === 4001) {
        if (authFailuresRef.current >= MAX_AUTH_FAILURES) {
          wsLog('ws:auth_exhausted', { failures: authFailuresRef.current });
          setState('disconnected');
          return;
        }
        // Fall through to reconnect with backoff — fresh handshake will re-attempt SIWE
      }

      if (attemptsRef.current >= maxAttempts) {
        setState('disconnected');
        return;
      }

      attemptsRef.current += 1;
      const delay = backoffDelay(attemptsRef.current);
      setState('reconnecting');
      timerRef.current = setTimeout(() => connectRef.current(), delay);
    };

    ws.onerror = () => {
      wsLog('ws:transport_error', { readyState: ws.readyState, url });
      ws.close();
    };
  }, [
    url,
    isConnected,
    address,
    connectorClient,
    signMessageAsync,
    onMessage,
    flushQueue,
    maxAttempts,
  ]);

  // Keep connectRef in sync — wrapped in useEffect per Rules of React
  // (mutation in render can fire twice under StrictMode double-mount).
  useEffect(() => {
    connectRef.current = connect;
  });

  // ─── CRITICAL: Two useEffects, not one ───────────────────────────────────
  // Engram #1696 (tech-debt/integration-ws-not-connected-on-matchmaking):
  // wagmi v2's useConnectorClient uses TanStack Query and does NOT guarantee
  // referential stability of `data` across re-renders. During Next.js client
  // navigation, the connector client identity changes while wallet/account stays
  // the same. A single effect with cleanup that closed the WS on deps change
  // would tear down + re-handshake on every navigation (5-10s SIWE overhead),
  // exceeding the spec 03 15s timeout.
  //
  // Solution:
  //   Effect 1 (below): reactive — runs on wallet change, NO WS-close cleanup.
  //   Effect 2 (after): unmount-only (empty deps) — closes WS on Provider teardown.
  //
  // Do NOT collapse into a single effect. The regression test in
  // useWebSocket.test.ts ("survives connectorClient identity change") guards this.
  useEffect(() => {
    mountedRef.current = true;

    if (isConnected && address && connectorClient) {
      attemptsRef.current = 0;
      connectRef.current();
    } else if (!isConnected || !address) {
      wsRef.current?.close(1000, 'wallet_disconnected');
      setState('disconnected');
    }
  }, [isConnected, address, connectorClient]);

  // Unmount-only cleanup — fires solely when the WebSocketProvider tree tears down.
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      wsRef.current?.close(1000, 'unmount');
    };
  }, []);

  const disconnect = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    wsRef.current?.close(1000, 'wallet_disconnected');
    setState('disconnected');
  }, []);

  return { state, send, disconnect };
}
```

---

## Implementation notes

1. **`onMessage` in `connect` deps** — Unlike the aspirational pattern with `useEffectEvent`, the production hook keeps `onMessage` in `useCallback` deps. React Compiler handles this in CryptoDuels — it memoizes `handleMessage` in `WebSocketProvider` so reconnects from parent re-renders do not occur in practice. If the Compiler is disabled or `handleMessage` is unstable, migrate to `useEffectEvent` (React 19.2+ stable, see SKILL.md §3 Future callout).

2. **`connectRef` write in `useEffect`** — Not a render-time mutation. Rules of React require side effects to live in effects. Under StrictMode double-mount, a render-time write fires twice and can leave the ref in the wrong state.

3. **`mountedRef` guard** — Defends against async callbacks (SIWE signing, setTimeout) completing after unmount.

4. **Backoff** — Delegates to `ws-backoff.ts`. Formula: `exp = min(1000 * 2^attempt, 30000)`, `delay = exp + jitter` where `jitter ∈ [0, 1000)` via `crypto.getRandomValues`. This is **exponential + additive jitter**, NOT decorrelated jitter. The distinction matters: decorrelated jitter (`random(base, prev_sleep * 3)`) avoids herding better, but is acceptable future work.

5. **Queue module** — `ws-message-queue.ts` is a pure module (no I/O). The hook delegates structural operations (`enqueue`, `evictExpired`, `prepareFlush`) there and owns the `ws.send(...)` side effect here.

6. **Zod validation pending** — The `onmessage` handler does a structural narrowing (`parsed as ServerMessage`) without full Zod parse. A follow-up task (P5+) will add Zod discriminated-union parse at the boundary using schemas from `@cryptoduels/shared/src/types/message`.

---

## Tests to write / keep

When modifying this hook, the following test scenarios MUST pass:

- Wallet not connected → state `disconnected`, no WS created
- Wallet connects → `state === 'connecting'`, one WS instance
- `nonce` message → state `authenticating`, signs SIWE, sends `auth:siwe`
- `auth:success` → state `connected`, queue flushed, `onMessage` called
- `auth:error` → state `disconnected`, `authFailuresRef === MAX_AUTH_FAILURES`, no retry
- Non-fatal close (1006) → state `reconnecting`, new WS after backoff
- `noRetryCodes` (4002, 4003, 4008) → state `disconnected`, no retry after timers advance
- `maxAttempts` exhausted → state `disconnected`, no new WS
- MAX_AUTH_FAILURES exhausted via `auth:error` → state `disconnected`, no new WS
- Auto-ACK: message with `correlationId` → hook sends `{type:'ack', correlationId}`
- `disconnect()` → closes WS with code 1000, state `disconnected`
- **connectorClient identity change (engram #1696)** → WS survives, state stays `connected`, NO new WS instance
- Unmount → WS closes with code 1000 `unmount`, no orphan
- Queue overflow → log `ws:queue_overflow`, drop message, no throw
- `send()` while disconnected → queues without crash

Use `react-component-testing` patterns (Vitest + RTL); mock WebSocket with a controllable double. See `useWebSocket.test.ts` for the full test harness.

---

## Future enhancements (not in production yet)

These patterns are described in SKILL.md but not yet implemented. Implement in this order when needed:

1. **Zod wire-boundary validation** — replace `parsed as ServerMessage` with full discriminated-union parse. Low risk, high safety gain.
2. **`useEffectEvent` for `onMessage` (RECOMENDADO — React 19.2 estable)** — removes `onMessage` from `connect` deps, prevents reconnect on parent re-renders. React 19.2 is in use; the Compiler currently masks this issue but `useEffectEvent` is the explicit, compiler-independent solution. See SKILL.md §3 for the snippet.
3. **`AbortSignal` bridge** — enables logout-signal composition (`AbortSignal.any`). See `references/sync-external-store.md §4`.
4. **`lastSeqRef` + server replay** — track `seq` on inbound messages, send back on `auth`. Requires matching server-side buffer (see `ws-protocol`). Valuable after multi-duel sessions go live.
5. **Page Visibility + circuit breaker** — `visibilitychange` handler + `maxAttempts`-triggered open circuit. Low complexity, meaningful battery/bandwidth saving. See `references/visibility-circuit.md`.
