'use client';
import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/types/message';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useAccount, useConnectorClient, useSignMessage } from 'wagmi';
import { evaluateAuthFailure, NO_RETRY_CLOSE_CODES } from '@/ws/lib/close-policy';
import { backoffDelay } from '@/ws/lib/ws-backoff';
import { wsLog } from '@/ws/lib/ws-log';
import {
  EMPTY_QUEUE,
  enqueue,
  evictExpired,
  prepareFlush,
  type WsMessageQueue,
} from '@/ws/lib/ws-message-queue';
import { clearResumeToken, performAuth, setResumeToken } from '@/ws/lib/ws-siwe-auth';
import { useConnectionState } from './connection-store';
import {
  type UseWebSocketOptions,
  WS_KEEPALIVE_INTERVAL_MS,
  type WsConnectionState,
} from './useWebSocket.types';

// Re-export for backward compatibility — other modules import these from useWebSocket
export { type UseWebSocketOptions, WS_KEEPALIVE_INTERVAL_MS, type WsConnectionState };

export const CLIENT_REQUEST_TIMEOUT_MS = 10_000;

/**
 * WebSocket client with SIWE auth + auto-reconnect.
 * Flow: connect → nonce → SIWE sign → auth:success/error → backoff reconnect.
 * @security Wallet address ONLY from useAccount(). Stops on auth rejection.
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
  const { data: connectorClient } = useConnectorClient();

  const [state, setState] = useConnectionState();
  const wsRef = useRef<WebSocket | null>(null);
  const attemptsRef = useRef(0);
  const authFailuresRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<WsMessageQueue>(EMPTY_QUEUE);
  const mountedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const circuitRef = useRef<'closed' | 'open' | 'half-open'>('closed');
  const circuitOpenAtRef = useRef(0);
  const pendingRequestsRef = useRef<Map<string, { ts: number; resolved: boolean }>>(new Map());
  const pendingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const MAX_AUTH_FAILURES = 3;
  const CIRCUIT_OPEN_MS = 30_000;

  const sendRef: { current: typeof send } = { current: () => {} };

  const send = (msg: ClientMessage): void => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      if (ws.bufferedAmount > 64 * 1024 && msg.type !== 'ack') {
        wsLog('ws:backpressure_drop', { msgType: msg.type, buffered: ws.bufferedAmount });
        return;
      }
      ws.send(JSON.stringify(msg));
      if (msg.type === 'ack') return;
      const corrId =
        'correlationId' in msg
          ? String((msg as { correlationId: unknown }).correlationId)
          : undefined;
      if (corrId) {
        pendingRequestsRef.current.set(corrId, { ts: Date.now(), resolved: false });
        // Clean up previous timer for same correlationId (client retry)
        const prevTimer = pendingTimersRef.current.get(corrId);
        if (prevTimer !== undefined) clearTimeout(prevTimer);
        const timerId = setTimeout(() => {
          pendingTimersRef.current.delete(corrId);
          const entry = pendingRequestsRef.current.get(corrId);
          if (entry && !entry.resolved) {
            wsLog('ws:request_timeout', {
              correlationId: corrId,
              age: Date.now() - entry.ts,
            });
            pendingRequestsRef.current.delete(corrId);
          }
        }, CLIENT_REQUEST_TIMEOUT_MS);
        pendingTimersRef.current.set(corrId, timerId);
      }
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
  };

  // Stabilize ref: sendRef must be assigned after send is defined (circular in type)
  sendRef.current = send;

  const flushQueue = (ws: WebSocket) => {
    const { fresh, expired } = prepareFlush(queueRef.current, Date.now());
    if (expired.length > 0) {
      wsLog('ws:flush_expired_dropped', {
        expiredCount: expired.length,
        freshCount: fresh.length,
        types: expired.map((e: import('@/ws/lib/ws-message-queue').QueuedMessage) => e.msg.type),
      });
    }
    queueRef.current = EMPTY_QUEUE;
    for (const entry of fresh) {
      try {
        ws.send(JSON.stringify(entry.msg));
      } catch (err) {
        wsLog('ws:flush_error', { error: err instanceof Error ? err.message : String(err) });
      }
    }
  };

  const onMessageEvent = useEffectEvent((msg: ServerMessage) => {
    try {
      onMessage?.(msg);
    } catch (err) {
      wsLog('ws:on_message_error', {
        msgType: msg.type,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  });

  const connectRef = useRef<() => void>(() => {});

  const connect = () => {
    if (!isConnected || !address || !connectorClient || !mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    if (circuitRef.current === 'open') {
      const elapsed = Date.now() - circuitOpenAtRef.current;
      if (elapsed < CIRCUIT_OPEN_MS) {
        setState('disconnected');
        return;
      }
      circuitRef.current = 'half-open';
      wsLog('ws:circuit_half_open', { elapsed });
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState(attemptsRef.current === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onmessage = async (event: MessageEvent<string>) => {
      if (controller.signal.aborted) return;

      let parsed: unknown;
      try {
        parsed = JSON.parse(event.data);
      } catch (err) {
        wsLog('ws:invalid_json', {
          payloadLength: typeof event.data === 'string' ? event.data.length : -1,
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        wsLog('ws:invalid_payload_shape', {
          payloadLength: typeof event.data === 'string' ? event.data.length : -1,
          actualType: Array.isArray(parsed) ? 'array' : typeof parsed,
        });
        return;
      }
      const msg = parsed as Record<string, unknown>;

      const nonceValue = msg.nonce;
      if (msg.type === 'nonce' || (typeof nonceValue === 'string' && !msg.type)) {
        setState('authenticating');
        const nonce = String(nonceValue);
        const result = await performAuth({ nonce, address, signMessageAsync, ws });
        if (!result.ok) {
          wsLog('ws:siwe_auth_failed', {
            error: result.error,
            attempt: authFailuresRef.current + 1,
          });
          if (!result.isUserRejected) {
            authFailuresRef.current += 1;
          }
          ws.close(4001, 'auth_failed');
        }
        return;
      }

      const serverMsg = parsed as ServerMessage;

      // Correlation resolution: match response correlationId to pending request
      // and mark it as resolved (clearing its timeout). Prevents spurious
      // ws:request_timeout when the response already arrived (F2 bug fix).
      if ('correlationId' in serverMsg && serverMsg.correlationId) {
        const corrId = serverMsg.correlationId;
        const pending = pendingRequestsRef.current.get(corrId);
        if (pending) {
          pending.resolved = true;
          const timer = pendingTimersRef.current.get(corrId);
          if (timer !== undefined) {
            clearTimeout(timer);
            pendingTimersRef.current.delete(corrId);
          }
        }
      }

      // @security Validate ServerMessage shape before dispatching.
      // Without this, an object missing 'type' (or with non-string 'type')
      // would silently pass through to onMessageEvent, potentially causing
      // downstream code to act on undefined fields.
      if (typeof serverMsg.type !== 'string') {
        wsLog('ws:invalid_server_message', {
          hasType: 'type' in msg,
          actualType: typeof msg.type,
        });
        return;
      }

      if (serverMsg.type === 'auth:success') {
        attemptsRef.current = 0;
        authFailuresRef.current = 0;
        circuitRef.current = 'closed';
        const rt = (serverMsg.payload as { resumeToken?: string })?.resumeToken;
        rt && setResumeToken(address, rt);
        setState('connected');
        flushQueue(ws);
        onMessageEvent(serverMsg);
        return;
      }

      if (serverMsg.type === 'auth:error') {
        authFailuresRef.current = MAX_AUTH_FAILURES;
        ws.close(4001, 'auth_rejected');
        setState('disconnected');
        return;
      }
      onMessageEvent(serverMsg);
    };

    const handleClose = (event: CloseEvent): void => {
      if (controller.signal.aborted || !mountedRef.current) return;

      // Terminal close codes — never reconnect.
      if (NO_RETRY_CLOSE_CODES.has(event.code)) {
        if (event.code === 4004) {
          wsLog('ws:closed_anticheat', {
            code: event.code,
            reason: event.reason,
            wasClean: event.wasClean,
          });
        }
        setState('disconnected');
        return;
      }

      if (event.code === 4001) {
        // A resume token is void after ANY auth failure — clear it before any
        // early return so the next attempt always falls back to full SIWE.
        clearResumeToken(address);

        const result = evaluateAuthFailure({
          code: event.code,
          circuit: circuitRef.current,
          circuitOpenAt: circuitOpenAtRef.current,
          authFailures: authFailuresRef.current,
          maxAuthFailures: MAX_AUTH_FAILURES,
          circuitOpenMs: CIRCUIT_OPEN_MS,
        });

        // halfOpen only present on the stop:false + open-cooldown-expired variant.
        if ('halfOpen' in result && result.halfOpen) {
          circuitRef.current = 'half-open';
          const elapsed = Date.now() - circuitOpenAtRef.current;
          wsLog('ws:circuit_half_open', { elapsed });
        } else if (result.stop) {
          const { action, fields } = result.log;
          wsLog(action, fields);
          setState('disconnected');
          if (action === 'ws:circuit_opened') {
            circuitRef.current = 'open';
            circuitOpenAtRef.current = Date.now();
          }
          return;
        } else {
          authFailuresRef.current = result.authFailures;
        }
      }

      if (attemptsRef.current >= maxAttempts) {
        wsLog('ws:max_attempts_reached', { attempts: attemptsRef.current });
        setState('disconnected');
        return;
      }

      // Normal reconnect after dropped transport (e.g. Railway edge proxy severs
      // idle connections with 1006). Goes to console.info instead of error.
      wsLog.info('ws:closed_reconnecting', {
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

    ws.onclose = handleClose;

    ws.onerror = () => {
      wsLog('ws:transport_error', { readyState: ws.readyState, url });
      ws.close();
    };
  };

  useEffect(() => {
    connectRef.current = connect;
  });

  // No cleanup that closes the WS: wagmi v2's `useConnectorClient` uses TanStack
  // Query and does NOT guarantee referential stability across re-renders. Closing
  // on deps change would tear down + re-handshake on every navigation, exceeding
  // the SIWE round-trip budget (5-10s). Engram #1696.
  useEffect(() => {
    mountedRef.current = true;

    if (isConnected && address && connectorClient) {
      attemptsRef.current = 0;
      connectRef.current();
    } else if (!isConnected || !address) {
      // Wallet disconnected — close WS cleanly
      wsRef.current?.close(1000, 'wallet_disconnected');
      setState('disconnected');
      clearResumeToken();
    }
  }, [isConnected, address, connectorClient, setState]);

  // Unmount-only: fires when WebSocketProvider tree tears down.
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      wsRef.current?.close(1000, 'unmount');
    };
  }, []);

  // Effect Event: reads sendRef.current fresh per ping without re-arming the interval.
  const sendPing = useEffectEvent(() => sendRef.current({ type: 'ping' }));

  useEffect(() => {
    if (state !== 'connected') return;
    const interval = setInterval(sendPing, WS_KEEPALIVE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [state]);

  useEffect(() => {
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
