/**
 * Request-scoped logging context (Node AsyncLocalStorage).
 *
 * Why: under thousands of concurrent WS sessions, a single log line is only
 * useful if it carries WHICH player/duel/command it belongs to. Threading a
 * context object through every function signature is noisy and easy to forget,
 * so the worker runs each inbound WebSocket message inside an AsyncLocalStorage
 * scope; the logger then enriches every line emitted within that scope.
 *
 * Contract:
 *   - `runWithContext(ctx, fn)` establishes the scope for the async chain of fn.
 *   - `enrichContext(partial)` mutates the CURRENT scope (the parse step adds
 *     correlationId/command after the message is decoded). It is a no-op
 *     outside a scope, so library code stays usable in tests and scripts.
 *   - `currentContextFields()` returns only defined keys, ready to merge into
 *     a pino child binding. Undefined keys are dropped so log lines stay clean.
 *
 * The store is intentionally a mutable object shared by reference for the
 * lifetime of one message; concurrent messages get independent stores.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  /** Client-supplied idempotency/correlation id, when present. */
  correlationId?: string;
  /** Wallet address of the authenticated player. */
  playerId?: string;
  /** Duel id, when the message is duel-scoped. */
  duelId?: string | number;
  /** Inbound WS command/message type, e.g. "queue:join". */
  command?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Run `fn` inside a new context scope. Nested calls inherit nothing new. */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run({ ...context }, fn);
}

/** The current scope's store, or undefined outside any scope. */
export function getContext(): RequestContext | undefined {
  return storage.getStore();
}

/**
 * Merge fields into the current scope. No-op outside a scope.
 * Used by the decode step to add correlationId/command once the message is
 * parsed, so later logs in the same handler carry the full context.
 */
export function enrichContext(partial: RequestContext): void {
  const store = storage.getStore();
  if (store === undefined) return;
  if (partial.correlationId !== undefined) store.correlationId = partial.correlationId;
  if (partial.playerId !== undefined) store.playerId = partial.playerId;
  if (partial.duelId !== undefined) store.duelId = partial.duelId;
  if (partial.command !== undefined) store.command = partial.command;
}

/** Defined context fields only — safe to spread into a log binding. */
export function currentContextFields(): RequestContext {
  const store = storage.getStore();
  if (store === undefined) return {};
  const out: RequestContext = {};
  if (store.correlationId !== undefined) out.correlationId = store.correlationId;
  if (store.playerId !== undefined) out.playerId = store.playerId;
  if (store.duelId !== undefined) out.duelId = store.duelId;
  if (store.command !== undefined) out.command = store.command;
  return out;
}
