/**
 * Pure WebSocket message queue — TTL + max-size + flush partitioning.
 *
 * Extracted from `useWebSocket.ts` to enable property-based testing without
 * coupling to a real WebSocket. The hook owns the side effect of calling
 * `ws.send(...)`; this module owns the data-structure transitions.
 *
 * Design (advisor R0): pure functions return the new queue; the hook reads
 * the result and performs the I/O. This avoids the P4.3 R1 trap of mixing
 * side effects with reducer-style transformations.
 *
 * @security
 *   - Drops messages silently when the queue is full (`accepted: false`).
 *     Callers SHOULD check the flag if they need a stronger contract — for
 *     transports already-tolerant to drops (matchmaking, ping), the silent
 *     drop is correct.
 *   - TTL eviction prevents replaying stale messages after a long
 *     disconnect — a fund-relevant `match:found` from minutes ago must not
 *     fire after reconnect.
 */

import type { ClientMessage } from '@cryptoduels/shared/src/types/message';

/**
 * One queued message with its absolute expiry timestamp.
 * `expiresAt` is wall-clock millis (e.g. `Date.now() + ttlMs`); kept absolute
 * (not relative) so eviction is a single comparison against `now`.
 */
export interface QueuedMessage {
  readonly msg: ClientMessage;
  readonly expiresAt: number;
}

/** Immutable queue snapshot — callers MUST replace the reference, not mutate. */
export type WsMessageQueue = ReadonlyArray<QueuedMessage>;

/** Empty queue — callers may use this as the initial value. */
export const EMPTY_QUEUE: WsMessageQueue = Object.freeze([]);

/**
 * Try to enqueue a message under a max-size cap.
 *
 * @returns `{ queue, accepted: true }` when the message fit, otherwise the
 *   original queue (same reference) with `accepted: false`. Callers can
 *   read the flag to log/instrument backpressure events.
 */
export function enqueue(
  queue: WsMessageQueue,
  msg: ClientMessage,
  expiresAt: number,
  maxSize: number,
): { queue: WsMessageQueue; accepted: boolean } {
  if (queue.length >= maxSize) {
    return { queue, accepted: false };
  }
  return { queue: [...queue, { msg, expiresAt }], accepted: true };
}

/**
 * Drop messages whose `expiresAt <= now`.
 *
 * Boundary is strict: a message with `expiresAt === now` is considered
 * expired and dropped. This matches `Date.now()`-based scheduling, where
 * the TTL boundary is reached the moment the timer fires.
 */
export function evictExpired(queue: WsMessageQueue, now: number): WsMessageQueue {
  if (queue.length === 0) return queue;
  const fresh = queue.filter((entry) => entry.expiresAt > now);
  return fresh.length === queue.length ? queue : fresh;
}

/**
 * Partition the queue into (fresh-to-flush, expired-to-drop) for `now`.
 *
 * Returns BOTH slices so callers can:
 *   - Iterate `fresh` and `ws.send(...)` each one (the side effect lives in
 *     the hook, not here).
 *   - Log/instrument the count of `expired` entries dropped on flush.
 *
 * The returned `fresh` and `expired` arrays partition the original queue:
 *   `fresh.length + expired.length === queue.length` and they preserve
 *   relative order (FIFO).
 */
export function prepareFlush(
  queue: WsMessageQueue,
  now: number,
): { fresh: ReadonlyArray<QueuedMessage>; expired: ReadonlyArray<QueuedMessage> } {
  const fresh: QueuedMessage[] = [];
  const expired: QueuedMessage[] = [];
  for (const entry of queue) {
    if (entry.expiresAt > now) fresh.push(entry);
    else expired.push(entry);
  }
  return { fresh, expired };
}
