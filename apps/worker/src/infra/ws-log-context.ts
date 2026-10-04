/**
 * AsyncLocalStorage-based correlation context for WebSocket connections.
 *
 * Connection-scoped (not message-scoped): the store lives for the duration
 * of a WS connection. playerId resolves once at SIWE auth — not per message.
 * Inherits through await automatically — zero parameter threading.
 *
 * Overhead: <2% on Node.js 22+ (V8 async context slot, O(1) lookup).
 */

import { AsyncLocalStorage } from 'node:async_hooks';

export interface WsLogContext {
  /** Generated at WS upgrade — identifies the connection. */
  connectionId: string;
  /** Available after SIWE authentication. */
  playerId?: string;
  /** W3C traceparent from headers, if present. */
  traceId?: string;
}

const storage = new AsyncLocalStorage<WsLogContext>();

/**
 * Run a function within a WS log context. All `getWsContext()` calls
 * inside (including async) will return the provided context.
 */
export function withWsContext<T>(ctx: WsLogContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/**
 * Get the current WS connection context. Returns undefined if called
 * outside a `withWsContext` scope.
 */
export function getWsContext(): WsLogContext | undefined {
  return storage.getStore();
}
