'use client';

import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/src/types/message';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SiweMessage } from 'siwe';
import { useAccount, useConnectorClient, useSignMessage } from 'wagmi';
import { CHAIN_ID } from '@/contracts/addresses';

const isBrowser = typeof window !== 'undefined';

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
  const queueRef = useRef<Array<{ msg: ClientMessage; expiresAt: number }>>([]);
  const mountedRef = useRef(false);

  /** Max consecutive auth failures before giving up (wallet likely broken) */
  const MAX_AUTH_FAILURES = 3;

  // Stable send — queues if not connected, respects backpressure
  const send = useCallback(
    (msg: ClientMessage) => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        // Backpressure check: skip non-critical messages if buffer is full
        if (ws.bufferedAmount > 64 * 1024 && msg.type !== 'ack') {
          return;
        }
        ws.send(JSON.stringify(msg));
      } else if (queueRef.current.length < maxQueueSize) {
        queueRef.current.push({ msg, expiresAt: Date.now() + messageTtlMs });
      }
    },
    [maxQueueSize, messageTtlMs],
  );

  const flushQueue = useCallback((ws: WebSocket) => {
    const now = Date.now();
    const fresh = queueRef.current.filter((e) => e.expiresAt > now);
    queueRef.current = [];
    for (const entry of fresh) {
      ws.send(JSON.stringify(entry.msg));
    }
  }, []);

  // connectRef avoids stale closure in onclose's setTimeout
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
      } catch {
        return;
      }

      // Type guard: server messages are always JSON objects with optional type field
      if (typeof parsed !== 'object' || parsed === null) return;
      const msg = parsed as Record<string, unknown>;

      // Server sends nonce as first message — format: { type: "nonce", nonce: "..." }
      // or the nonce field may be on the top-level object without a type field.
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
          console.error(
            JSON.stringify({
              action: 'ws:siwe_auth_failed',
              error: err instanceof Error ? err.message : String(err),
              attempt: authFailuresRef.current + 1,
            }),
          );
          authFailuresRef.current += 1;
          ws.close(4001, 'auth_failed');
        }
        return;
      }

      // Discriminated union check — route by type field
      const serverMsg = parsed as ServerMessage; // safe: validated by type checks below

      if (serverMsg.type === 'auth:success') {
        attemptsRef.current = 0;
        authFailuresRef.current = 0;
        setState('connected');
        flushQueue(ws);
        onMessage?.(serverMsg);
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

      // Auto-ACK: if message has a correlationId, send ack back immediately
      // so the server's DeliveryManager stops retrying.
      const cid = (serverMsg as Record<string, unknown>).correlationId;
      if (typeof cid === 'string' && cid.length > 0) {
        ws.send(JSON.stringify({ type: 'ack', correlationId: cid }));
      }

      onMessage?.(serverMsg);
    };

    ws.onclose = (event: CloseEvent) => {
      if (!mountedRef.current) return;

      // Do not reconnect on session-replaced, rate-limited, or policy violations
      const noRetryCodes = new Set([4002, 4003, 4008]);
      if (noRetryCodes.has(event.code)) {
        setState('disconnected');
        return;
      }

      // Auth failures (4001): retry up to MAX_AUTH_FAILURES, then stop
      if (event.code === 4001) {
        if (authFailuresRef.current >= MAX_AUTH_FAILURES) {
          console.error(
            JSON.stringify({ action: 'ws:auth_exhausted', failures: authFailuresRef.current }),
          );
          setState('disconnected');
          return;
        }
        // Fall through to reconnect with backoff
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

    ws.onerror = () => ws.close();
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

  // Keep ref in sync with latest connect callback
  connectRef.current = connect;

  // Connect/disconnect reactively on wallet state change.
  // Must react to isConnected/address changes — useMountEffect (empty deps)
  // would miss wallet connections that happen after initial page load.
  useEffect(() => {
    mountedRef.current = true;

    if (isConnected && address && connectorClient) {
      attemptsRef.current = 0;
      connectRef.current();
    } else if (!isConnected || !address) {
      // Wallet disconnected — close WS cleanly
      wsRef.current?.close(1000, 'wallet_disconnected');
      setState('disconnected');
    }

    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      wsRef.current?.close(1000, 'unmount');
    };
  }, [isConnected, address, connectorClient]);

  const disconnect = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    wsRef.current?.close(1000, 'wallet_disconnected');
    setState('disconnected');
  }, []);

  return { state, send, disconnect };
}

/**
 * Exponential backoff with jitter: base * 2^attempt + random [0, base]
 * Capped at 30 seconds to avoid excessive wait times.
 */
function backoffDelay(attempt: number): number {
  const base = 1_000;
  const max = 30_000;
  const exp = Math.min(base * 2 ** attempt, max);
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  // biome-ignore lint/style/noNonNullAssertion: Uint32Array(1) always has index 0 populated
  const jitter = (arr[0]! / 0x100000000) * base;
  return exp + jitter;
}
