'use client';

import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/src/types/message';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useAccount, useConnectorClient, useSignMessage } from 'wagmi';
import { createSiweMessage } from 'viem/siwe';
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

/**
 * Application-level keepalive interval. Railway's edge TCP proxy severs idle
 * WebSocket connections (close code 1006, no close frame) after ~15-30s — its
 * documented guidance is to send keepalive traffic every 10-30s. The server's
 * 30s protocol ping is too slow and browsers cannot emit protocol ping frames
 * from JS, so the client sends an app-level `{ type: 'ping' }` (server replies
 * `pong`). 10s sits safely below the proxy timeout. Without this, the idle
 * matchmaking connection drops, forcing a reconnect + SIWE re-sign loop that
 * also churns the queue and starves bot pairing.
 */
export const WS_KEEPALIVE_INTERVAL_MS = 10_000;

export type WsConnectionState =
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

interface UseWebSocketOptions {
  /** WebSocket server URL (wss://...) */
  url: string;
  /** Max reconnect attempts before giving up. Default: 10 */
  maxAttempts?: number;
  /** Max queued messages during disconnect. Default: 50 */
  maxQueueSize?: number;
  /** TTL for queued messages in ms. Default: 30000 */
  messageTtlMs?: number;
  /** Called for every server message after auth succeeds */
  onMessage?: (msg: ServerMessage) => void;
}

/**
 * WebSocket client with SIWE authentication and auto-reconnect.
 *
 * Connection flow:
 *   1. Client connects to WS server
 *   2. Server sends nonce (auth:nonce message parsed from raw nonce string)
 *   3. Client builds SIWE message, signs with wallet, sends auth:siwe
 *   4. Server verifies -> auth:success or auth:error
 *   5. On disconnect: exponential backoff reconnect (if attempts < max)
 *
 * @security
 * - Wallet address ONLY from useAccount() — never from server messages
 * - Re-authenticates on every reconnect (new nonce required)
 * - Stops reconnecting on explicit auth rejection (4001, 4002)
 */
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
  // Batch 2.2: AbortController bridge — one per connection, cancelled on close/unmount
  const abortRef = useRef<AbortController | null>(null);
  // Batch 2.5: Circuit breaker state — CLOSED (normal) | OPEN (failing) | HALF-OPEN (testing)
  const circuitRef = useRef<'closed' | 'open' | 'half-open'>('closed');
  const circuitOpenAtRef = useRef(0);

  /** Max consecutive auth failures before opening circuit breaker */
  const MAX_AUTH_FAILURES = 3;
  /** How long the circuit stays open before trying half-open (30s) */
  const CIRCUIT_OPEN_MS = 30_000;

  // Stable send — queues if not connected, respects backpressure.
  // Pure queue logic lives in `ws-message-queue.ts`; the side effect
  // (`ws.send`) stays here in the hook.
  //
  // Observability contract (P4.4 R1):
  //   - `bufferedAmount > 64KB` drops are LOGGED structured (H3 fix).
  //   - `enqueue` overflow (`accepted: false`) is LOGGED structured (H1 fix).
  //   - Stale (expired) entries are evicted BEFORE checking capacity, so a
  //     long disconnect cannot block fresh messages with dead ghosts (H2 fix).
  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- dep of the keepalive useEffect and returned to the provider; unstable identity restarts the keepalive interval every render
  const send = useCallback(
    (msg: ClientMessage) => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        // Backpressure check: skip non-critical messages if buffer is full.
        if (ws.bufferedAmount > 64 * 1024 && msg.type !== 'ack') {
          wsLog('ws:backpressure_drop', { msgType: msg.type, buffered: ws.bufferedAmount });
          return;
        }
        ws.send(JSON.stringify(msg));
        return;
      }
      // Evict expired entries first — otherwise a long disconnect's TTL'd
      // ghosts would permanently block fresh messages with `accepted: false`.
      // Single `now` snapshot guarantees monotonicity: `expiresAt = now + ttl`
      // is strictly > the eviction boundary, so the message we just enqueued
      // cannot be retroactively killed even under NTP backward correction.
      // Caught by Sonnet adversarial R2 (P4.4 R2, Finding R2-6).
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

  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- dep of connect(); destabilising it re-creates connect and risks reconnect
  const flushQueue = useCallback((ws: WebSocket) => {
    // `prepareFlush` partitions into (fresh, expired). The hook owns the
    // side effect (`ws.send`) plus the observability of dropped expired
    // messages — operators need visibility into how often TTL is too short
    // for the actual reconnect delay.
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

  // Batch 2.1: useEffectEvent — stable onMessage reference that always calls
  // the latest prop without being in connect's dep array. Prevents unnecessary
  // connect recreation (and potential reconnect triggers) when parent re-renders.
  const onMessageEvent = useEffectEvent((msg: ServerMessage) => {
    onMessage?.(msg);
  });

  // connectRef avoids stale closure in onclose's setTimeout
  const connectRef = useRef<() => void>(() => {});

  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- carried via connectRef through the onclose setTimeout closure; dep array deliberately narrow (exhaustive-deps suppressed); a different dep set changes reconnect timing
  const connect = useCallback(() => {
    if (!isBrowser || !isConnected || !address || !connectorClient || !mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    // Batch 2.2: Abort previous connection's controller before opening new one
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState(attemptsRef.current === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onmessage = async (event: MessageEvent<string>) => {
      // Batch 2.2: Abort guard — discard messages from a stale (aborted) connection
      if (controller.signal.aborted) return;

      let parsed: unknown;
      try {
        parsed = JSON.parse(event.data);
      } catch (err) {
        // C1 fix: empty catch is a project rule violation. Log structured
        // so server protocol drift / proxy injection / encoding mismatches
        // are visible in ops, then drop the malformed frame.
        // No payload preview — WS payloads may carry nonces / partial SIWE
        // signatures (project rule: "Never log WS payloads or auth tokens").
        wsLog('ws:invalid_json', {
          payloadLength: typeof event.data === 'string' ? event.data.length : -1,
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }

      // Type guard: server messages are always JSON objects with optional type field.
      if (typeof parsed !== 'object' || parsed === null) {
        wsLog('ws:invalid_payload_shape', {
          payloadLength: typeof event.data === 'string' ? event.data.length : -1,
          actualType: typeof parsed,
        });
        return;
      }
      const msg = parsed as Record<string, unknown>;

      // Server sends nonce as first message — format: { type: "nonce", nonce: "..." }
      // or the nonce field may be on the top-level object without a type field.
      const nonceValue = msg.nonce;
      if (msg.type === 'nonce' || (typeof nonceValue === 'string' && !msg.type)) {
        setState('authenticating');
        const nonce = String(nonceValue);
        try {
          const expirationTime = new Date(Date.now() + 5 * 60 * 1000); // 5 min
          const messageStr = createSiweMessage({
            domain: window.location.host,
            address,
            chainId: CHAIN_ID,
            uri: window.location.origin,
            version: '1',
            statement: 'Sign in to CryptoDuels',
            nonce,
            expirationTime,
          });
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
          // R1-H3: Distinguish user rejection (transient) from infra failure
          // User dismissing wallet popup should NOT count toward circuit breaker
          const isUserRejected = err instanceof Error && /reject/i.test(err.message);
          if (!isUserRejected) {
            authFailuresRef.current += 1;
          }
          ws.close(4001, 'auth_failed');
        }
        return;
      }

      // Discriminated union erasure — `parsed` was validated as a non-null object
      // above; the per-`type` branches that follow narrow it variant-by-variant,
      // so the cast carries no runtime risk the branches don't re-check.
      const serverMsg = parsed as ServerMessage;

      if (serverMsg.type === 'auth:success') {
        attemptsRef.current = 0;
        authFailuresRef.current = 0;
        circuitRef.current = 'closed';
        setState('connected');
        flushQueue(ws);
        onMessageEvent(serverMsg);
        return;
      }

      if (serverMsg.type === 'auth:error') {
        // Server explicitly rejected auth — count as failure to prevent
        // useless reconnect loop against a server that already said no
        authFailuresRef.current = MAX_AUTH_FAILURES;
        ws.close(4001, 'auth_rejected');
        setState('disconnected');
        return;
      }

      // Acking is the CONSUMER's responsibility: only the reducer knows whether
      // a critical message was applied/absorbed (ack) or deferred (let the
      // DeliveryManager retry). The previous unconditional on-receipt auto-ack
      // neutralised the retry for deferred messages (a too-early game_start was
      // acked then dropped → lost → frozen game). See ws/state/ack-disposition.ts.
      onMessageEvent(serverMsg);
    };

    ws.onclose = (event: CloseEvent) => {
      // R1-C2: Guard — discard close events from stale (aborted) connections
      // to prevent old onclose from triggering reconnect after a new connection is established.
      if (controller.signal.aborted || !mountedRef.current) return;

      // Do not reconnect on session-replaced, rate-limited, or policy violations
      const noRetryCodes = new Set([4002, 4003, 4008]);
      if (noRetryCodes.has(event.code)) {
        setState('disconnected');
        return;
      }

      // R1-C1 + Batch 2.5: Circuit breaker — CLOSED → OPEN → HALF-OPEN
      if (event.code === 4001) {
        if (circuitRef.current === 'open') {
          // R1-C1: Check if enough time has passed to try half-open
          const elapsed = Date.now() - circuitOpenAtRef.current;
          if (elapsed >= CIRCUIT_OPEN_MS) {
            circuitRef.current = 'half-open';
            wsLog('ws:circuit_half_open', { elapsed });
            // Fall through to reconnect — single probe attempt
          } else {
            wsLog('ws:circuit_open', { failures: authFailuresRef.current, remainingMs: CIRCUIT_OPEN_MS - elapsed });
            setState('disconnected');
            return;
          }
        }

        authFailuresRef.current += 1;
        if (authFailuresRef.current >= MAX_AUTH_FAILURES) {
          // Open circuit breaker — stop trying for CIRCUIT_OPEN_MS
          circuitRef.current = 'open';
          circuitOpenAtRef.current = Date.now();
          wsLog('ws:circuit_opened', { failures: authFailuresRef.current, openMs: CIRCUIT_OPEN_MS });
          setState('disconnected');
          return;
        }
        // Fall through to reconnect with backoff
      }

      if (attemptsRef.current >= maxAttempts) {
        setState('disconnected');
        return;
      }

      // Diagnostic: surface WHY the socket dropped before each reconnect. The
      // close code/reason are protocol metadata, not payload — safe to log
      // (project rule bans logging WS payloads / auth tokens, not close codes).
      // Needed to pinpoint the "Conectando al servidor…" + re-Sign-in loop:
      // 1006 = abnormal/proxy drop, 1000 = clean (e.g. wallet-state flicker).
      wsLog('ws:closed_reconnecting', {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
        attempt: attemptsRef.current + 1,
      });

      attemptsRef.current += 1;
      const delay = backoffDelay(attemptsRef.current);
      setState('reconnecting');
      timerRef.current = setTimeout(() => connectRef.current(), delay);
    };

    ws.onerror = () => {
      // H4 fix: `WebSocket.onerror` event is opaque per spec, but the
      // readyState + URL at the time of the error are diagnostic — without
      // them every TLS/DNS/proxy failure looks identical at the ops level.
      wsLog('ws:transport_error', { readyState: ws.readyState, url });
      ws.close();
    };
  }, [
    url,
    isConnected,
    address,
    connectorClient,
    signMessageAsync,
    flushQueue,
    maxAttempts,
  ]);

  // Keep ref in sync with latest connect callback. Wrapped in useEffect to
  // avoid mutation during render (Rules of React — same lesson as P4.3 R2
  // CRITICAL fix on `terminalRef`). React 19 + Next.js 16 StrictMode would
  // double-fire any side-effectful render-time write.
  useEffect(() => {
    connectRef.current = connect;
  });

  // Connect/disconnect reactively on wallet state change.
  // Must react to isConnected/address/connectorClient changes — useMountEffect
  // (empty deps) would miss wallet connections that happen after initial page load.
  //
  // IMPORTANT: this effect intentionally has NO cleanup that closes the WS.
  // Engram #1696 (tech-debt/integration-ws-not-connected-on-matchmaking):
  // wagmi v2's `useConnectorClient` uses TanStack Query and does NOT guarantee
  // referential stability of `data` across re-renders. During Next.js client
  // navigation, the connector client object identity can change while the
  // wallet/account is unchanged. A cleanup that closed the WS on deps change
  // would tear down + re-handshake on every navigation, exceeding the SIWE
  // round-trip budget (5-10s) and breaking integration timing.
  //
  // The follow-up effect below handles ACTUAL unmount (empty deps) — the
  // Provider tree teardown is the only time we want to drop the WS.
  useEffect(() => {
    mountedRef.current = true;

    if (isConnected && address && connectorClient) {
      attemptsRef.current = 0;
      connectRef.current();
    } else if (!isConnected || !address) {
      // Wallet disconnected — close WS cleanly
      wsRef.current?.close(1000, 'wallet_disconnected');
      // react-doctor-disable-next-line react-hooks-js/set-state-in-effect -- syncs external wallet-disconnect into derived local state; canonical effect-sync (exhaustive-deps already suppressed in this file)
      setState('disconnected');
    }
  }, [isConnected, address, connectorClient]);

  // Unmount-only cleanup. Fires solely when the WebSocketProvider tree itself
  // tears down (e.g., app shutdown, hot reload). Identity-change re-runs of
  // the effect above must NOT close the WS — see engram #1696.
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      wsRef.current?.close(1000, 'unmount');
    };
  }, []);

  // Keepalive: while connected, send an app-level ping on an interval so
  // Railway's edge proxy never sees the WS as idle and severs it (1006).
  // The server replies `pong`; the round-trip keeps both proxy halves warm.
  useEffect(() => {
    if (state !== 'connected') return;
    const interval = setInterval(() => {
      send({ type: 'ping' });
    }, WS_KEEPALIVE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [state, send]);

  // Batch 2.4: Page Visibility API — when tab becomes visible and we're in
  // reconnecting state with a pending timer, cancel the timer and reconnect
  // immediately. Prevents stale backoff delays when user returns to tab.
  useEffect(() => {
    if (!isBrowser) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && state === 'reconnecting' && timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
        connectRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [state]);

  // Batch 2.2: Abort cleanup on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const disconnect = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    wsRef.current?.close(1000, 'wallet_disconnected');
    setState('disconnected');
  };

  return { state, send, disconnect };
}
